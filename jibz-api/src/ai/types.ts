/** Provider-neutral chat types. Add a provider (OpenAI, OpenRouter, Ollama, Qwen…) by implementing AIProvider. */
export type ChatPart =
  | { type: "text"; text: string }
  | { type: "tool_call"; id?: string; name: string; args: Record<string, unknown> }
  | { type: "tool_result"; id?: string; name: string; result: unknown };

export interface ChatMessage {
  role: "user" | "assistant" | "tool";
  parts: ChatPart[];
  /** Provider-native content to send back verbatim (e.g. Gemini thought signatures within a tool-calling turn). */
  providerRaw?: unknown;
}

export interface ToolDefinition { name: string; description: string; parameters: Record<string, unknown> }

export interface GenerateRequest { system: string; messages: ChatMessage[]; tools: ToolDefinition[]; temperature?: number }

export interface GenerateResult {
  parts: ChatPart[];
  /** The model that actually answered (may be a fallback). */
  model?: string;
  providerRaw?: unknown;
  usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number };
}

export class AIUnavailableError extends Error {
  constructor(message: string, readonly kind: "quota" | "unavailable" | "config" | "blocked") { super(message); }
}

export interface AIProvider {
  readonly name: string;
  readonly model: string;
  generate(req: GenerateRequest): Promise<GenerateResult>;
}
