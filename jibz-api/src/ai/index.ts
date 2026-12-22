import { config } from "../config.js";
import { GeminiProvider } from "./gemini.js";
import { MockProvider } from "./mock.js";
import type { AIProvider } from "./types.js";

let cached: AIProvider | undefined;
export function getProvider(): AIProvider {
  if (cached) return cached;
  switch (config.aiProvider) {
    case "mock":
      if (process.env.VERCEL_ENV === "production") throw new Error("AI_PROVIDER=mock is not allowed in production");
      return (cached = new MockProvider());
    case "gemini":
    default:
      return (cached = new GeminiProvider(config.geminiApiKey, config.geminiModel, config.aiTimeoutMs, config.geminiFallbackModels));
  }
}
export function resetProviderForTests() { cached = undefined; }
