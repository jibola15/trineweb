import { ProviderError } from "./types.js";

/** POSTs JSON to a provider, turning transport problems into ProviderErrors. Error text never includes the API key. */
export async function postJson(provider: string, url: string, headers: Record<string, string>, body: unknown): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST", headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body), signal: AbortSignal.timeout(12_000),
    });
  } catch (e) {
    throw new ProviderError(`${provider} request failed: ${(e as Error).name === "TimeoutError" ? "timed out" : (e as Error).message}`, true);
  }
  if (res.status === 429 || res.status >= 500) throw new ProviderError(`${provider} returned HTTP ${res.status}`, true);
  if (res.status === 401 || res.status === 403) throw new ProviderError(`${provider} rejected the API key (HTTP ${res.status})`, false);
  return { status: res.status, body: await res.json().catch(() => null) };
}

export async function withRetry<T>(fn: () => Promise<T>, delays = [500, 1500]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (e) {
      if (!(e instanceof ProviderError && e.retryable) || attempt >= delays.length) throw e;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
}
