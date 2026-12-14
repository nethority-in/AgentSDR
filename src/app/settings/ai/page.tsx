import { AnthropicDirectCard } from "@/components/ai/AnthropicDirectCard";
import ByokSettingsClient from "@/components/ai/ByokSettingsClient";
import { PlatformConnection } from "@/components/settings/PlatformConnection";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { requirePageOrgContext } from "@/lib/auth/context";
import { getByokSettings } from "@/lib/ai/byok";
import { getAiConnection } from "@/lib/ai/connections";
import { listPlatformStatus } from "@/lib/platform/credentials";
import { runInOrganization } from "@/lib/tenancy/scope";

export const metadata = { title: "AI provider" };
export const dynamic = "force-dynamic";

export default async function AiSettingsPage() {
  const ctx = await requirePageOrgContext();
  const { statuses, anthropic } = await runInOrganization(ctx.organizationId, async () => {
    const settings = await getByokSettings();
    const connection = settings.connectionId ? await getAiConnection(settings.connectionId) : null;
    return {
      statuses: await listPlatformStatus(),
      anthropic: connection?.providerKey === "anthropic"
        ? { connected: true as const, verified: connection.verified, models: settings.modelsByProvider.anthropic ?? [], defaultModel: settings.defaultModel?.modelId ?? null }
        : { connected: false as const },
    };
  });
  const optional = (
    <>
      <section className="flex flex-col gap-3 pt-4">
        <div>
          <h3 className="text-label-md text-text-strong-950">Prompts and tracing (Langfuse)</h3>
          <p className="mt-1 max-w-2xl text-paragraph-sm text-text-sub-600">
            Optional, and saved on its own. Connect a Langfuse project to edit the AI&apos;s prompts there and see every AI call it makes. Without it, AI features use the prompts built into AgentSDR and nothing is traced.
          </p>
        </div>
        <PlatformConnection platformKey="langfuse" status={statuses.find((status) => status.key === "langfuse") ?? null} />
      </section>
      <section className="flex flex-col gap-3 pt-4">
        <div>
          <h3 className="text-label-md text-text-strong-950">Voice agent (ElevenLabs)</h3>
          <p className="mt-1 max-w-2xl text-paragraph-sm text-text-sub-600">
            Optional. Connect ElevenLabs to try its phone agent beside Gemini on an AI campaign (Compare voices). AgentSDR sets up the agent in your ElevenLabs account itself.
          </p>
        </div>
        <PlatformConnection platformKey="elevenlabs" status={statuses.find((status) => status.key === "elevenlabs") ?? null} />
      </section>
    </>
  );
  if (anthropic.connected) {
    return (
      <SettingsPage title="AI provider" description="The Anthropic key and model every AI feature uses, and where its prompts and traces live.">
        <AnthropicDirectCard initial={anthropic} />
        {optional}
      </SettingsPage>
    );
  }
  return (
    <SettingsPage title="AI provider" description="The OpenRouter connection and models every AI feature uses, and where its prompts and traces live.">
      <AnthropicDirectCard initial={anthropic} />
      <ByokSettingsClient>
        {optional}
      </ByokSettingsClient>
    </SettingsPage>
  );
}
