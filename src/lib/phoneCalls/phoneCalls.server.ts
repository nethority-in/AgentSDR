import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { api, credentials, type Credentials } from "@/lib/calls/elevenlabs/agent.server";
import { organizationPhoneCountry } from "@/lib/calls/phone.server";
import { normalizePhone } from "@/lib/calls/phone";
import { loadRehearsalContext } from "@/lib/calls/agentContext";
import { agentKnowledge } from "@/lib/calls/liveAgent";
import { DEFAULT_CALLING_INSTRUCTIONS, fillCallingPlaceholders } from "@/lib/calls/callingInstructions";
import { DEFAULT_AGENT_NAME } from "@/lib/calls/contract";
import { DEFAULT_ELEVENLABS_VOICE } from "@/lib/calls/elevenlabs/contract";
import { CallApiError } from "@/lib/calls/sessions";
import { renderAiInstructions } from "@/lib/crm/ai/instructions";
import { getPromptTemplate } from "@/lib/observability/langfuse";
import { fillPrompt } from "@/lib/prompts/template";
import { currentOrganizationId, inOrg } from "@/lib/tenancy/scope";
import { CALLBACK_DEFAULTS, callbackSettingsError } from "./callbackRules";
import { queueCallbackForCall } from "./callbacks.server";
import { isPhoneCallOpen, phoneCallStatus, transcriptFromConversation, transferFromConversation } from "./rules";
import { phoneCallSettings, phoneCalls, type PhoneCallRow, type PhoneCallSettingsRow } from "./schema";

/**
 * AI phone calls to ordinary phone numbers, through ElevenLabs Agents and a
 * number imported there (Twilio or a SIP trunk — the telephony keys live in
 * ElevenLabs, never here). AgentSDR keeps one phone agent per organization in
 * the connected ElevenLabs account, tells it who it is calling and what to
 * say per call, asks ElevenLabs to dial, and reads the transcript and summary
 * back when the call ends (no webhook: an open call is refreshed whenever the
 * list is read).
 */

const PLACEHOLDER_PROMPT = "You are an AI calling agent. Your instructions for each call arrive when the call starts.";
const SYNC_TTL_MS = 10 * 60 * 1000;

export type ElevenLabsPhoneNumber = { id: string; number: string; label: string; provider: string };

export async function listElevenLabsPhoneNumbers(): Promise<ElevenLabsPhoneNumber[]> {
  const key = await credentials();
  const body = await api<unknown>(key, "GET", "/v1/convai/phone-numbers");
  const list = Array.isArray(body) ? body : [];
  return (list as Array<Record<string, unknown>>)
    .filter((item) => typeof item.phone_number_id === "string")
    .map((item) => ({
      id: String(item.phone_number_id),
      number: typeof item.phone_number === "string" ? item.phone_number : "",
      label: typeof item.label === "string" ? item.label : "",
      provider: typeof item.provider === "string" ? item.provider : "",
    }));
}

export type ElevenLabsVoice = { id: string; name: string; gender: string; accent: string; description: string };

/** The voices the connected ElevenLabs account can use (its own library), for the voice picker. */
export async function listElevenLabsVoices(): Promise<ElevenLabsVoice[]> {
  const body = await api<{ voices?: Array<Record<string, unknown>> }>(await credentials(), "GET", "/v1/voices");
  return (body.voices ?? [])
    .filter((item) => typeof item.voice_id === "string")
    .map((item) => {
      const labels = (item.labels ?? {}) as Record<string, unknown>;
      const text = (value: unknown) => (typeof value === "string" ? value : "");
      return { id: String(item.voice_id), name: text(item.name), gender: text(labels.gender), accent: text(labels.accent), description: text(labels.description) || text(labels.descriptive) };
    });
}

export async function getPhoneCallSettings(): Promise<PhoneCallSettingsRow | null> {
  const [row] = await db.select().from(phoneCallSettings).where(inOrg(phoneCallSettings)).limit(1);
  return row ?? null;
}

export type PhoneCallSettingsInput = {
  phoneNumberId: string | null;
  agentName: string | null;
  openingLine: string | null;
  instructions: string | null;
  voiceId?: string | null;
  transferNumber?: string | null;
  callbackDelayMinutes?: number;
  callbackMaxAttempts?: number;
  callbackHoursStart?: string;
  callbackHoursEnd?: string;
  callbackWeekdays?: number[];
};

export async function savePhoneCallSettings(input: PhoneCallSettingsInput): Promise<PhoneCallSettingsRow> {
  let phoneNumber: string | null = null;
  if (input.phoneNumberId) {
    const numbers = await listElevenLabsPhoneNumbers();
    const chosen = numbers.find((number) => number.id === input.phoneNumberId);
    if (!chosen) throw new CallApiError(400, "That number is not in your ElevenLabs account");
    phoneNumber = chosen.number || null;
  }
  const clean = (value: string | null, max: number) => value?.trim().slice(0, max) || null;
  let transferNumber: string | null = null;
  if (input.transferNumber?.trim()) {
    transferNumber = normalizePhone(input.transferNumber, await organizationPhoneCountry());
    if (!transferNumber) throw new CallApiError(400, "The sales team number is not a valid phone number. Include the country code, like +91 98765 43210");
  }
  const callback = {
    delayMinutes: input.callbackDelayMinutes ?? CALLBACK_DEFAULTS.delayMinutes,
    maxAttempts: input.callbackMaxAttempts ?? CALLBACK_DEFAULTS.maxAttempts,
    hoursStart: input.callbackHoursStart ?? CALLBACK_DEFAULTS.hoursStart,
    hoursEnd: input.callbackHoursEnd ?? CALLBACK_DEFAULTS.hoursEnd,
    weekdays: [...new Set(input.callbackWeekdays ?? CALLBACK_DEFAULTS.weekdays)].sort(),
  };
  const callbackError = callbackSettingsError(callback);
  if (callbackError) throw new CallApiError(400, callbackError);
  const voiceId = clean(input.voiceId ?? null, 80);
  if (voiceId && !(await listElevenLabsVoices()).some((voice) => voice.id === voiceId)) throw new CallApiError(400, "That voice is not in your ElevenLabs account");
  const values = {
    phoneNumberId: input.phoneNumberId || null,
    phoneNumber,
    agentName: clean(input.agentName, 60),
    openingLine: clean(input.openingLine, 300),
    instructions: clean(input.instructions, 8000),
    voiceId,
    transferNumber,
    callbackDelayMinutes: callback.delayMinutes,
    callbackMaxAttempts: callback.maxAttempts,
    callbackHoursStart: callback.hoursStart,
    callbackHoursEnd: callback.hoursEnd,
    callbackWeekdays: callback.weekdays,
    updatedAt: new Date(),
  };
  const [row] = await db
    .insert(phoneCallSettings)
    .values({ organizationId: currentOrganizationId(), ...values })
    .onConflictDoUpdate({ target: phoneCallSettings.organizationId, set: values })
    .returning();
  // The agent's voice and hand-off number are part of its saved setup: bring it up to date on the next call.
  synced.delete(currentOrganizationId());
  for (const cacheKey of [...voices.keys()]) if (cacheKey.startsWith(`${currentOrganizationId()}|`)) voices.delete(cacheKey);
  return row;
}

function agentName(): string {
  return `AgentSDR · Phone · ${currentOrganizationId().slice(0, 8)}`;
}

/** Telephony wants 8 kHz μ-law both ways; the prompt, first line and voice come per call as overrides. */
function phoneAgentConfig(voice: string, transferNumber: string | null) {
  return {
    name: agentName(),
    tags: ["agentsdr", "phone"],
    conversation_config: {
      agent: {
        first_message: "Hello.",
        language: "en",
        hinglish_mode: true,
        prompt: {
          prompt: PLACEHOLDER_PROMPT,
          llm: "gemini-3.5-flash-lite",
          temperature: 0.6,
          built_in_tools: {
            end_call: { type: "system", name: "end_call", description: "", params: { system_tool_type: "end_call" } },
            language_detection: { type: "system", name: "language_detection", description: "", params: { system_tool_type: "language_detection" } },
            // Hand the call to the sales team once the person has said yes (the prompt says when).
            ...(transferNumber
              ? {
                  transfer_to_number: {
                    type: "system",
                    name: "transfer_to_number",
                    description: "Connect the caller to the sales team. Use only after the person clearly agreed to be connected.",
                    params: {
                      system_tool_type: "transfer_to_number",
                      transfers: [
                        {
                          transfer_destination: { type: "phone", phone_number: transferNumber },
                          condition: "The person clearly agreed to be connected to the sales team.",
                          transfer_type: "conference",
                        },
                      ],
                    },
                  },
                }
              : {}),
          },
        },
      },
      language_presets: { hi: { overrides: { agent: { language: "hi" }, tts: { model_id: "eleven_flash_v2_5" } } } },
      tts: { model_id: "eleven_flash_v2", voice_id: voice, agent_output_audio_format: "ulaw_8000" },
      asr: { provider: "scribe_realtime", user_input_audio_format: "ulaw_8000" },
      turn: { turn_eagerness: "normal" },
      conversation: { max_duration_seconds: 900 },
    },
    platform_settings: {
      overrides: {
        conversation_config_override: {
          agent: { language: true, prompt: { prompt: true } },
          tts: { voice_id: true },
        },
      },
    },
  };
}

const synced = new Map<string, { agentId: string; at: number; signature: string }>();
const openingLines = new Map<string, string>();
/** ElevenLabs applies an agent change a moment after it answers; a call placed in that gap can connect to silence and drop. */
const AGENT_SETTLE_MS = 4000;
const settle = () => new Promise((resolve) => setTimeout(resolve, AGENT_SETTLE_MS));
const voices = new Map<string, { voice: string; at: number }>();

/**
 * The voice the phone agent speaks with. The default (a library voice) is
 * only usable once it is in the account's own voices; an account without it
 * made ElevenLabs refuse every call ("A voice for the voice_id … was not
 * found"). So the account's voices are read: the default when it is there,
 * else the first voice the account has.
 */
export async function phoneVoice(key: Credentials, preferred: string | null = null): Promise<string> {
  const cacheKey = `${currentOrganizationId()}|${preferred ?? ""}`;
  const cached = voices.get(cacheKey);
  if (cached && Date.now() - cached.at < SYNC_TTL_MS) return cached.voice;
  let voice = DEFAULT_ELEVENLABS_VOICE;
  try {
    const body = await api<{ voices?: { voice_id?: unknown }[] }>(key, "GET", "/v1/voices");
    const ids = (body.voices ?? []).map((item) => item.voice_id).filter((id): id is string => typeof id === "string");
    if (preferred && ids.includes(preferred)) voice = preferred;
    else if (ids.length && !ids.includes(DEFAULT_ELEVENLABS_VOICE)) voice = ids[0]!;
  } catch (error) {
    console.warn("[phone-calls] could not read the account's voices:", error instanceof Error ? error.message : error);
  }
  voices.set(cacheKey, { voice, at: Date.now() });
  return voice;
}

/** The organization's phone agent in ElevenLabs: created when missing, brought up to date at most every 10 minutes per process. */
export async function ensurePhoneAgent(key: Credentials, voice: string, transferNumber: string | null = null): Promise<string> {
  const cacheKey = currentOrganizationId();
  const signature = `${voice}|${transferNumber ?? ""}`;
  const cached = synced.get(cacheKey);
  if (cached && cached.signature === signature && Date.now() - cached.at < SYNC_TTL_MS) return cached.agentId;
  const name = agentName();
  const config = phoneAgentConfig(voice, transferNumber);
  const found = await api<{ agents?: { agent_id: string; name: string }[] }>(key, "GET", `/v1/convai/agents?search=${encodeURIComponent(name)}&page_size=20`);
  const existing = found.agents?.find((agent) => agent.name === name);
  let agentId: string;
  if (existing) {
    await api(key, "PATCH", `/v1/convai/agents/${existing.agent_id}`, config);
    agentId = existing.agent_id;
  } else {
    agentId = (await api<{ agent_id: string }>(key, "POST", "/v1/convai/agents/create", config)).agent_id;
  }
  synced.set(cacheKey, { agentId, at: Date.now(), signature });
  openingLines.delete(cacheKey);
  await settle();
  return agentId;
}

/** The call's system prompt and first line, from the registry prompts and the organization's own instructions. */
export async function buildPhonePrompt(
  settings: PhoneCallSettingsRow | null,
  lead: { name: string | null },
  callback: { summary: string | null } | null = null,
): Promise<{ system: string; firstMessage: string }> {
  const name = settings?.agentName || DEFAULT_AGENT_NAME;
  const firstName = lead.name?.trim().split(/\s+/)[0] ?? "";
  const [context, system, first, knowledge] = await Promise.all([
    loadRehearsalContext(null),
    getPromptTemplate("calls/phone-agent-system"),
    getPromptTemplate("calls/phone-first-message"),
    // The organization's "always include" Knowledge documents, whole, like the WhatsApp calling agent.
    agentKnowledge(null).catch(() => []),
  ]);
  const calling =
    renderAiInstructions(context.callingInstructions?.length ? context.callingInstructions : DEFAULT_CALLING_INSTRUCTIONS)
      ?.split("\n")
      .map((line) => fillCallingPlaceholders(line, { agentName: name, firstName: firstName || null }))
      .join("\n") ?? "";
  return {
    system: fillPrompt(system.text, {
      agent_name: name,
      who: lead.name?.trim() || null,
      now: context.now ?? null,
      transfer: settings?.transferNumber ? "yes" : null,
      callback: callback ? callback.summary?.trim() || "They agreed to speak with the sales team, but nobody was free." : null,
      knowledge: knowledge.length ? knowledge.map((document) => `## ${document.title}\n${document.content}`).join("\n") : null,
      phone_instructions: settings?.instructions?.trim() || null,
      calling_instructions: calling || null,
    }),
    firstMessage: callback
      ? fillPrompt((await getPromptTemplate("calls/phone-callback-first-message")).text, { first_name: firstName || null, agent_name: name })
      : settings?.openingLine?.trim() ? fillCallingPlaceholders(settings.openingLine, { agentName: name, firstName: firstName || null }) : fillPrompt(first.text, { first_name: firstName || null, agent_name: name }),
  };
}

export async function placePhoneCall(input: { to: string; contactName?: string | null; createdBy: string | null; campaign?: { id: string; leadId: string }; callback?: { id: string; summary: string | null } }): Promise<PhoneCallRow> {
  const to = normalizePhone(input.to, await organizationPhoneCountry());
  if (!to) throw new CallApiError(400, "That is not a valid phone number. Include the country code, like +91 98765 43210");
  const settings = await getPhoneCallSettings();
  if (!settings?.phoneNumberId) throw new CallApiError(409, "Choose the number to call from in Settings → Phone calling first");
  const key = await credentials();
  const voice = await phoneVoice(key, settings.voiceId);
  const agentId = await ensurePhoneAgent(key, voice, settings.transferNumber);
  const contactName = input.contactName?.trim() || null;
  const { system, firstMessage } = await buildPhonePrompt(settings, { name: contactName }, input.callback ?? null);
  // The first-message override is a paid ElevenLabs feature, so the opening line
  // is set on the agent itself just before the call (one call at a time per organization).
  const opening = firstMessage?.trim() || "Hello.";
  if (openingLines.get(currentOrganizationId()) !== opening) {
    await api(key, "PATCH", `/v1/convai/agents/${agentId}`, { conversation_config: { agent: { first_message: opening } } });
    openingLines.set(currentOrganizationId(), opening);
    await settle();
  }

  const [row] = await db
    .insert(phoneCalls)
    .values({
      organizationId: currentOrganizationId(),
      toNumber: to,
      contactName,
      fromPhoneNumberId: settings.phoneNumberId,
      fromNumber: settings.phoneNumber,
      campaignId: input.campaign?.id ?? null,
      campaignLeadId: input.campaign?.leadId ?? null,
      callbackId: input.callback?.id ?? null,
      createdBy: input.createdBy,
    })
    .returning();
  try {
    // Twilio numbers have their own outbound endpoint; every other provider (Plivo, Exotel, Knowlarity… ) is a SIP trunk.
    const provider = (await listElevenLabsPhoneNumbers()).find((number) => number.id === settings.phoneNumberId)?.provider ?? "twilio";
    const started = await api<{ success?: boolean; message?: string; conversation_id?: string | null; callSid?: string | null; sip_call_id?: string | null }>(
      key,
      "POST",
      provider.toLowerCase().includes("sip") ? "/v1/convai/sip-trunk/outbound-call" : "/v1/convai/twilio/outbound-call",
      {
        agent_id: agentId,
        agent_phone_number_id: settings.phoneNumberId,
        to_number: to,
        conversation_initiation_client_data: {
          conversation_config_override: {
            agent: { prompt: { prompt: system }, language: "en" },
            tts: { voice_id: voice },
          },
        },
      },
    );
    if (started.success === false) throw new CallApiError(424, started.message || "ElevenLabs could not place the call");
    const [updated] = await db
      .update(phoneCalls)
      .set({ conversationId: started.conversation_id ?? null, callSid: started.callSid ?? started.sip_call_id ?? null, updatedAt: new Date() })
      .where(and(inOrg(phoneCalls), eq(phoneCalls.id, row.id)))
      .returning();
    return updated;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db
      .update(phoneCalls)
      .set({ status: "failed", error: message.slice(0, 500), updatedAt: new Date() })
      .where(and(inOrg(phoneCalls), eq(phoneCalls.id, row.id)));
    throw error;
  }
}

type ConversationDetails = {
  status?: unknown;
  transcript?: unknown;
  metadata?: { call_duration_secs?: unknown } | null;
  analysis?: { transcript_summary?: unknown } | null;
};

/** Reads an open call's conversation from ElevenLabs and stores what changed. */
async function refreshPhoneCall(key: Credentials, row: PhoneCallRow): Promise<PhoneCallRow> {
  if (!row.conversationId) return row;
  const details = await api<ConversationDetails>(key, "GET", `/v1/convai/conversations/${encodeURIComponent(row.conversationId)}`);
  const status = phoneCallStatus(details.status);
  const duration = details.metadata?.call_duration_secs;
  const summary = details.analysis?.transcript_summary;
  const transcript = transcriptFromConversation(details.transcript);
  const [updated] = await db
    .update(phoneCalls)
    .set({
      status,
      durationSecs: typeof duration === "number" ? Math.round(duration) : row.durationSecs,
      summary: typeof summary === "string" && summary.trim() ? summary.trim() : row.summary,
      transcript: transcript.length ? transcript : row.transcript,
      transferStatus: transferFromConversation(details.transcript) ?? row.transferStatus,
      updatedAt: new Date(),
    })
    .where(and(inOrg(phoneCalls), eq(phoneCalls.id, row.id)))
    .returning();
  // A hand-off that did not go through becomes a follow-up for a person to approve.
  if (updated.transferStatus === "failed" && row.transferStatus !== "failed") {
    await queueCallbackForCall(updated).catch((error) => console.warn("[phone-calls] could not queue the follow-up:", error instanceof Error ? error.message : error));
  }
  return updated;
}

/** The organization's calls, newest first. Open ones are refreshed from ElevenLabs first (a failure leaves them as they were). */
export async function listPhoneCalls(limit = 50): Promise<PhoneCallRow[]> {
  const rows = await db.select().from(phoneCalls).where(inOrg(phoneCalls)).orderBy(desc(phoneCalls.createdAt)).limit(limit);
  const open = rows.filter((row) => isPhoneCallOpen(row.status) && row.conversationId);
  if (!open.length) return rows;
  let key: Credentials;
  try {
    key = await credentials();
  } catch {
    return rows;
  }
  const refreshed = new Map<string, PhoneCallRow>();
  await Promise.all(
    open.slice(0, 10).map(async (row) => {
      try {
        refreshed.set(row.id, await refreshPhoneCall(key, row));
      } catch (error) {
        console.warn("[phone-calls] could not refresh", row.id, error instanceof Error ? error.message : error);
      }
    }),
  );
  return rows.map((row) => refreshed.get(row.id) ?? row);
}

export async function getPhoneCall(id: string): Promise<PhoneCallRow | null> {
  const [row] = await db.select().from(phoneCalls).where(and(inOrg(phoneCalls), eq(phoneCalls.id, id))).limit(1);
  if (!row || !isPhoneCallOpen(row.status) || !row.conversationId) return row ?? null;
  try {
    return await refreshPhoneCall(await credentials(), row);
  } catch {
    return row;
  }
}


