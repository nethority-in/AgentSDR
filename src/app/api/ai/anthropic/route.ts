import { NextRequest, NextResponse } from "next/server";
import { getByokSettings, saveByokSettings } from "@/lib/ai/byok";
import { createAiConnection, deleteAiConnection, getAiConnection, listAiConnections } from "@/lib/ai/connections";
import { normalizeByokSettings } from "@/lib/ai/openrouter-types";
import { listAnthropicModels, pickDefaultAnthropicModel } from "@/lib/ai/server/anthropicChat";
import { authContextErrorResponse, requirePermission, withOrgContext } from "@/lib/auth/context";

/**
 * Direct Anthropic: one `sk-ant-` key per organization, used by every AI
 * feature that goes through the structured-completion runtime. It replaces
 * the OpenRouter connection in the organization's AI settings.
 */

async function anthropicStatus() {
  const settings = await getByokSettings();
  const connection = settings.connectionId ? await getAiConnection(settings.connectionId) : null;
  if (connection?.providerKey !== "anthropic") return { connected: false as const };
  return {
    connected: true as const,
    verified: connection.verified,
    models: settings.modelsByProvider.anthropic ?? [],
    defaultModel: settings.defaultModel?.modelId ?? null,
  };
}

export async function GET(request: NextRequest) {
  try {
    return await withOrgContext(request, async () => NextResponse.json(await anthropicStatus()));
  } catch (error) {
    const response = authContextErrorResponse(error);
    if (response) return response;
    throw error;
  }
}

/** Connect: verify the key, list its models, make the first Sonnet the default. */
export async function POST(request: NextRequest) {
  try {
    return await withOrgContext(request, async (ctx) => {
      requirePermission(ctx, { integrations: ["manage"] });
      const body = await request.json().catch(() => null) as { apiKey?: unknown } | null;
      const apiKey = typeof body?.apiKey === "string" ? body.apiKey.trim() : "";
      if (!apiKey) return NextResponse.json({ error: "Enter your Anthropic API key" }, { status: 400 });
      try {
        const ids = (await listAnthropicModels(apiKey)).map((model) => model.id).filter((id) => id.startsWith("claude"));
        const defaultId = pickDefaultAnthropicModel(ids);
        if (!defaultId) return NextResponse.json({ error: "This Anthropic key can use no Claude models" }, { status: 400 });

        for (const old of await listAiConnections("anthropic")) await deleteAiConnection(old.id);
        const connection = await createAiConnection({ providerKey: "anthropic", name: "Anthropic", credentials: { apiKey } });
        await saveByokSettings(normalizeByokSettings({
          connectionId: connection.id,
          providers: ["anthropic"],
          modelsByProvider: { anthropic: ids },
          defaultModel: { provider: "anthropic", modelId: defaultId },
          transcriptionModel: null,
          // Nothing routes through OpenRouter, so there is no shared capacity to confirm.
          byokOnlyConfirmed: true,
        }));
        return NextResponse.json(await anthropicStatus());
      } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : "Could not connect Anthropic" }, { status: 400 });
      }
    });
  } catch (error) {
    const response = authContextErrorResponse(error);
    if (response) return response;
    throw error;
  }
}

/** Change the default model. */
export async function PATCH(request: NextRequest) {
  try {
    return await withOrgContext(request, async (ctx) => {
      requirePermission(ctx, { integrations: ["manage"] });
      const body = await request.json().catch(() => null) as { defaultModel?: unknown } | null;
      const settings = await getByokSettings();
      const status = await anthropicStatus();
      if (!status.connected) return NextResponse.json({ error: "Connect Anthropic first" }, { status: 409 });
      const modelId = typeof body?.defaultModel === "string" ? body.defaultModel : "";
      if (!settings.modelsByProvider.anthropic?.includes(modelId)) {
        return NextResponse.json({ error: "Choose one of the listed models" }, { status: 400 });
      }
      await saveByokSettings({ ...settings, defaultModel: { provider: "anthropic", modelId } });
      return NextResponse.json(await anthropicStatus());
    });
  } catch (error) {
    const response = authContextErrorResponse(error);
    if (response) return response;
    throw error;
  }
}

/** Disconnect: forget the key and clear the AI settings, so nothing runs until one is connected again. */
export async function DELETE(request: NextRequest) {
  try {
    return await withOrgContext(request, async (ctx) => {
      requirePermission(ctx, { integrations: ["manage"] });
      const status = await anthropicStatus();
      if (!status.connected) return NextResponse.json({ connected: false });
      for (const connection of await listAiConnections("anthropic")) await deleteAiConnection(connection.id);
      await saveByokSettings(normalizeByokSettings({}));
      return NextResponse.json({ connected: false });
    });
  } catch (error) {
    const response = authContextErrorResponse(error);
    if (response) return response;
    throw error;
  }
}
