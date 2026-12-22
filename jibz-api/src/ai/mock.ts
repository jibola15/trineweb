import type { AIProvider, GenerateRequest, GenerateResult } from "./types.js";

/**
 * Deterministic provider for local development and automated tests (AI_PROVIDER=mock). Not for production.
 *  - "/tool <name> <json>" calls that tool directly, then summarises the result.
 *  - "/fail" simulates the AI being unavailable.
 *  - anything else: searches the knowledge base and replies with the top result title.
 */
export class MockProvider implements AIProvider {
  readonly name = "mock";
  readonly model = "mock-1";
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const last = req.messages.at(-1)!;
    if (last.role === "tool") {
      const res = last.parts.find((p) => p.type === "tool_result");
      const body = res && res.type === "tool_result" ? JSON.stringify(res.result) : "";
      return { parts: [{ type: "text", text: `Tool ${res?.type === "tool_result" ? res.name : "?"} returned: ${body.slice(0, 1500)}\n[[options: Get a quote | Speak to the team]]` }], usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 } };
    }
    const text = last.parts.map((p) => (p.type === "text" ? p.text : "")).join(" ").trim();
    if (text === "/fail") { const { AIUnavailableError } = await import("./types.js"); throw new AIUnavailableError("mock failure", "unavailable"); }
    const m = text.match(/^\/tool\s+(\w+)\s*([\s\S]*)$/);
    if (m) return { parts: [{ type: "tool_call", id: "mock-1", name: m[1]!, args: m[2] ? JSON.parse(m[2]) : {} }], usage: { totalTokens: 5 } };
    return { parts: [{ type: "tool_call", id: "mock-kb", name: "search_knowledge_base", args: { query: text } }], usage: { totalTokens: 5 } };
  }
}
