import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { fromAnthropicResponse, pickDefaultAnthropicModel, toAnthropicRequest } from "./anthropicChat";

describe("toAnthropicRequest", () => {
  const base = {
    model: "claude-sonnet-5-5",
    messages: [
      { role: "system", content: "Classify." },
      { role: "user", content: "Hello" },
    ],
    max_tokens: 800,
    provider: { only: ["x"] },
    tools: [{ type: "function", function: { name: "submit", description: "d", parameters: { type: "object", properties: {} } } }],
    tool_choice: "auto",
  };

  test("moves the system message out and turns functions into tools", () => {
    const request = toAnthropicRequest(base);
    assert.equal(request.system, "Classify.");
    assert.deepEqual(request.messages, [{ role: "user", content: "Hello" }]);
    assert.equal(request.max_tokens, 800);
    assert.deepEqual(request.tool_choice, { type: "auto" });
    assert.equal((request.tools?.[0] as { name: string }).name, "submit");
    assert.equal("provider" in request, false);
  });

  test("the OpenRouter web plugin becomes Anthropic's web search tool", () => {
    const request = toAnthropicRequest({ ...base, plugins: [{ id: "web", max_results: 3 }] });
    const search = request.tools?.find((tool) => (tool as { name: string }).name === "web_search") as { type: string; max_uses: number };
    assert.equal(search.type, "web_search_20250305");
    assert.equal(search.max_uses, 3);
  });

  test("reads max_completion_tokens when that is what the caller sent", () => {
    assert.equal(toAnthropicRequest({ ...base, max_tokens: undefined, max_completion_tokens: 50 }).max_tokens, 50);
  });
});

describe("fromAnthropicResponse", () => {
  const usage = { input_tokens: 10, output_tokens: 5 };

  test("a tool_use block becomes a tool call with JSON arguments", () => {
    const result = fromAnthropicResponse({
      content: [{ type: "tool_use", id: "t1", name: "submit", input: { category: "a" } }],
      stop_reason: "tool_use",
      usage,
    } as never);
    const call = result.choices[0].message.tool_calls[0];
    assert.equal(call.function.name, "submit");
    assert.equal(call.function.arguments, '{"category":"a"}');
    assert.deepEqual(result.usage, { prompt_tokens: 10, completion_tokens: 5 });
  });

  test("max_tokens maps to finish_reason length, so the output budget doubles", () => {
    const result = fromAnthropicResponse({ content: [], stop_reason: "max_tokens", usage } as never);
    assert.equal(result.choices[0].finish_reason, "length");
  });

  test("prose without a call is reported as content", () => {
    const result = fromAnthropicResponse({ content: [{ type: "text", text: " hi " }], stop_reason: "end_turn", usage } as never);
    assert.equal(result.choices[0].message.content, "hi");
    assert.equal(result.choices[0].message.tool_calls.length, 0);
  });
});

describe("pickDefaultAnthropicModel", () => {
  test("prefers a Sonnet, else the first", () => {
    assert.equal(pickDefaultAnthropicModel(["claude-opus-5-5", "claude-sonnet-5-5"]), "claude-sonnet-5-5");
    assert.equal(pickDefaultAnthropicModel(["claude-opus-5-5"]), "claude-opus-5-5");
    assert.equal(pickDefaultAnthropicModel([]), null);
  });
});
