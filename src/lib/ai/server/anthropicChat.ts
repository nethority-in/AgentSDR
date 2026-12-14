import Anthropic from "@anthropic-ai/sdk";

/**
 * Direct Anthropic, behind the Chat Completions shape the rest of the AI code
 * already speaks.
 *
 * `structuredCompletion.ts` (CRM classification and drafts, meeting notes,
 * referrals, the formula generator, qualification) asks for every answer as
 * one function call and reads `choices[0].message.tool_calls`. Rather than
 * fork that code, this client accepts the same request and answers in the
 * same shape, calling Anthropic's Messages API with the organization's own
 * `sk-ant-` key. OpenRouter-only fields (`provider` routing) are dropped;
 * the OpenRouter `web` plugin becomes Anthropic's own web search tool.
 */

export const ANTHROPIC_API_BASE = "https://api.anthropic.com";
export const ANTHROPIC_VERSION = "2023-06-01";

type ChatMessage = { role: string; content?: unknown };
type ChatTool = { type?: string; function?: { name: string; description?: string; parameters?: Record<string, unknown> } };

export type ChatCompletionsRequest = {
  model: string;
  messages: ChatMessage[];
  max_tokens?: number;
  max_completion_tokens?: number;
  tools?: ChatTool[];
  tool_choice?: unknown;
  plugins?: Array<{ id?: string; max_results?: number }>;
};

export type ChatCompletionsResponse = {
  choices: Array<{
    finish_reason: string | null;
    message: {
      content: string | null;
      tool_calls: Array<{ id: string; type: "function"; function: { name: string; arguments: string } }>;
    };
  }>;
  usage: { prompt_tokens: number; completion_tokens: number };
};

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => (part && typeof part === "object" && "text" in part ? String((part as { text: unknown }).text) : ""))
    .join("");
}

/** The Messages API request for a Chat Completions one. Pure, so it is tested without a network. */
export function toAnthropicRequest(request: ChatCompletionsRequest): Anthropic.MessageCreateParamsNonStreaming {
  const system = request.messages
    .filter((message) => message.role === "system")
    .map((message) => textOf(message.content))
    .join("\n\n");
  const messages: Anthropic.MessageParam[] = request.messages
    .filter((message) => message.role === "user" || message.role === "assistant")
    .map((message) => ({ role: message.role as "user" | "assistant", content: textOf(message.content) }));

  const functionTools: Anthropic.Tool[] = (request.tools ?? [])
    .filter((tool) => tool.type === "function" && tool.function)
    .map((tool) => ({
      name: tool.function!.name,
      description: tool.function!.description || undefined,
      input_schema: (tool.function!.parameters ?? { type: "object" }) as Anthropic.Tool.InputSchema,
    }));
  const web = request.plugins?.find((plugin) => plugin.id === "web");
  const tools: Anthropic.ToolUnion[] = [
    ...functionTools,
    ...(web
      ? [{ type: "web_search_20250305", name: "web_search", max_uses: web.max_results ?? 5 } as Anthropic.ToolUnion]
      : []),
  ];

  return {
    model: request.model,
    max_tokens: request.max_tokens ?? request.max_completion_tokens ?? 4096,
    ...(system ? { system } : {}),
    messages,
    ...(tools.length ? { tools, tool_choice: { type: "auto" as const } } : {}),
  };
}

/** The Chat Completions answer for a Messages API one. */
export function fromAnthropicResponse(response: Anthropic.Message): ChatCompletionsResponse {
  const toolCalls = response.content
    .filter((block): block is Anthropic.ToolUseBlock => block.type === "tool_use")
    .map((block) => ({
      id: block.id,
      type: "function" as const,
      function: { name: block.name, arguments: JSON.stringify(block.input ?? {}) },
    }));
  const text = response.content
    .filter((block): block is Anthropic.TextBlock => block.type === "text")
    .map((block) => block.text)
    .join("")
    .trim();
  return {
    choices: [{
      finish_reason: response.stop_reason === "max_tokens" ? "length" : toolCalls.length ? "tool_calls" : "stop",
      message: { content: text || null, tool_calls: toolCalls },
    }],
    usage: { prompt_tokens: response.usage.input_tokens, completion_tokens: response.usage.output_tokens },
  };
}

/** A client with the one method the callers use: `chat.completions.create`. */
export function createAnthropicChatClient(apiKey: string, timeout = 30_000) {
  if (!apiKey.trim()) throw new Error("Anthropic API key is not configured");
  const anthropic = new Anthropic({ apiKey: apiKey.trim(), timeout, maxRetries: 0 });
  return {
    chat: {
      completions: {
        async create(request: ChatCompletionsRequest, options: { signal?: AbortSignal } = {}): Promise<ChatCompletionsResponse> {
          const response = await anthropic.messages.create(toAnthropicRequest(request), { signal: options.signal });
          return fromAnthropicResponse(response);
        },
      },
    },
  };
}

export type AnthropicModel = { id: string; display_name?: string };

/** The models this key can use; also proves the key is live without billing a generation. */
export async function listAnthropicModels(apiKey: string): Promise<AnthropicModel[]> {
  const models: AnthropicModel[] = [];
  let afterId: string | undefined;
  for (let page = 0; page < 10; page += 1) {
    const url = new URL(`${ANTHROPIC_API_BASE}/v1/models`);
    url.searchParams.set("limit", "100");
    if (afterId) url.searchParams.set("after_id", afterId);
    const response = await fetch(url, {
      headers: { "x-api-key": apiKey.trim(), "anthropic-version": ANTHROPIC_VERSION },
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    });
    const body = await response.json().catch(() => null) as
      | { data?: AnthropicModel[]; has_more?: boolean; last_id?: string; error?: { message?: string } }
      | null;
    if (!response.ok) {
      if (response.status === 401) throw new Error("Anthropic rejected this API key");
      throw new Error(body?.error?.message ?? `Anthropic request failed (${response.status})`);
    }
    models.push(...(body?.data ?? []));
    if (!body?.has_more || !body.last_id) break;
    afterId = body.last_id;
  }
  return models;
}

/** The model a new connection starts with: the newest Sonnet, else the first listed. */
export function pickDefaultAnthropicModel(ids: string[]): string | null {
  return ids.find((id) => id.includes("sonnet")) ?? ids[0] ?? null;
}
