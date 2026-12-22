import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { config, type Region } from "../config.js";
import { getDb } from "../db/client.js";
import * as t from "../db/schema.js";
import { getProvider } from "../ai/index.js";
import { AIUnavailableError, type ChatMessage } from "../ai/types.js";
import { DraftSchema, type Draft } from "../enquiry/draft.js";
import type { SubmitResult } from "../enquiry/submit.js";
import { extractOptions, guardReply } from "./guards.js";
import { systemPrompt } from "./system-prompt.js";
import { runTool, toolDefinitions, type ToolContext } from "./tools.js";

const MAX_STEPS = 6;
const HISTORY_LIMIT = 40;

export interface ChatInput {
  conversationId?: string;
  message: string;
  region: Region;
  pageUrl?: string;
  ipHash: string;
  userAgent?: string;
  /** Used only when the database is unavailable, so the conversation can continue. */
  clientHistory?: { role: "user" | "assistant"; content: string }[];
}

export interface ChatOutput {
  conversationId: string;
  reply: string;
  options: string[];
  enquiry?: { reference: string };
  status: string;
  fallback?: boolean;
  limitReached?: boolean;
}

const isUuid = (s?: string) => !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export async function handleChat(input: ChatInput): Promise<ChatOutput> {
  const today = new Date().toISOString().slice(0, 10);
  let db: Awaited<ReturnType<typeof getDb>> | undefined;
  try { db = await getDb(); } catch (e) { console.error("[chat] database unavailable", e); }

  // ── Load or create the conversation ──
  let conversationId = isUuid(input.conversationId) ? input.conversationId! : randomUUID();
  let draft: Draft = {};
  let status = "ai_handling";
  let userCount = 0;
  let history: { role: "user" | "assistant"; content: string }[] = [];
  let persisted = false;

  if (db) {
    try {
      const [conv] = await db.select().from(t.conversations).where(eq(t.conversations.id, conversationId)).limit(1);
      if (conv && conv.region === input.region) {
        const parsed = DraftSchema.safeParse(conv.draft);
        draft = parsed.success ? parsed.data : {};
        status = conv.status;
        userCount = conv.userMessageCount;
        const rows = await db.select({ role: t.conversationMessages.role, content: t.conversationMessages.content })
          .from(t.conversationMessages)
          .where(and(eq(t.conversationMessages.conversationId, conversationId), sql`${t.conversationMessages.role} in ('user','assistant')`))
          .orderBy(desc(t.conversationMessages.createdAt)).limit(HISTORY_LIMIT);
        history = rows.reverse().map((r) => ({ role: r.role as "user" | "assistant", content: r.content }));
      } else {
        if (conv) conversationId = randomUUID();
        await db.insert(t.conversations).values({ id: conversationId, region: input.region, ipHash: input.ipHash, userAgent: input.userAgent?.slice(0, 300), pageUrl: input.pageUrl?.slice(0, 500) });
      }
      persisted = true;
    } catch (e) {
      console.error("[chat] could not load conversation", e);
    }
  }
  if (!persisted) {
    history = (input.clientHistory ?? []).slice(-20).map((m) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content).slice(0, config.maxMessageChars) }));
  }

  // ── Limits ──
  if (userCount >= config.maxMessagesPerConversation) {
    return { conversationId, reply: "We've reached the message limit for this conversation. Please start a new conversation, or leave your details and our team will contact you.", options: [], status, limitReached: true, fallback: true };
  }
  if (db && persisted) {
    try {
      const [{ n } = { n: 0 }] = await db.select({ n: sql<number>`count(*)::int` }).from(t.aiUsage).where(gte(t.aiUsage.createdAt, new Date(`${today}T00:00:00Z`)));
      if (n >= config.dailyAiLimit) return { conversationId, reply: config.fallbackMessage, options: [], status, fallback: true };
    } catch { /* if usage can't be counted, carry on */ }
  }

  // ── Persist the user message first so it is never lost ──
  const log: { role: "user" | "assistant" | "tool"; content: string; toolName?: string; toolPayload?: unknown }[] = [{ role: "user", content: input.message }];
  const saveLog = async (finalStatus: string) => {
    if (!db || !persisted) return;
    try {
      const base = Date.now();
      await db.insert(t.conversationMessages).values(log.map((m, i) => ({ conversationId, role: m.role, content: m.content, toolName: m.toolName, toolPayload: m.toolPayload ?? null, createdAt: new Date(base + i) })));
      await db.update(t.conversations).set({
        draft: ctx.draft, userMessageCount: userCount + 1, updatedAt: new Date(),
        status: finalStatus as (typeof t.conversationStatus.enumValues)[number],
      }).where(eq(t.conversations.id, conversationId));
    } catch (e) { console.error("[chat] could not save messages", e); }
  };

  const submissions: SubmitResult[] = [];
  const ctx: ToolContext = {
    region: input.region, conversationId: persisted ? conversationId : undefined, draft, today, submissions,
    transcript: async () => [...history, ...log.filter((m) => m.role !== "tool").map((m) => ({ role: m.role, content: m.content }))],
    setStatus: (s) => { status = s; },
  };

  const messages: ChatMessage[] = [
    ...history.map((m): ChatMessage => ({ role: m.role, parts: [{ type: "text", text: m.content }] })),
    { role: "user", parts: [{ type: "text", text: input.message }] },
  ];

  const recordUsage = async (provider: string, model: string, ms: number, ok: boolean, usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number }, error?: string) => {
    if (!db) return;
    try {
      await db.insert(t.aiUsage).values({ conversationId: persisted ? conversationId : null, provider, model, inputTokens: usage?.inputTokens, outputTokens: usage?.outputTokens, totalTokens: usage?.totalTokens, latencyMs: ms, ok, error: error?.slice(0, 500) });
    } catch { /* non-critical */ }
  };

  let replyText = "";
  try {
    const provider = getProvider();
    const tools = toolDefinitions();
    const prior = await (async () => {
      if (!db || !persisted) return [];
      try {
        const rows = await db.select({ reference: t.enquiries.reference }).from(t.enquiries).where(eq(t.enquiries.conversationId, conversationId)).orderBy(asc(t.enquiries.createdAt));
        return rows.map((r) => r.reference);
      } catch { return []; }
    })();

    for (let step = 0; step < MAX_STEPS; step++) {
      const started = Date.now();
      let res;
      try {
        res = await provider.generate({ system: systemPrompt(input.region, ctx.draft, today, [...prior, ...submissions.filter((s) => s.reference).map((s) => s.reference!)]), messages, tools });
        await recordUsage(provider.name, res.model ?? provider.model, Date.now() - started, true, res.usage);
      } catch (e) {
        await recordUsage(provider.name, provider.model, Date.now() - started, false, undefined, (e as Error).message);
        throw e;
      }
      const calls = res.parts.filter((p) => p.type === "tool_call");
      const text = res.parts.filter((p) => p.type === "text").map((p) => (p as { text: string }).text).join("\n").trim();
      messages.push({ role: "assistant", parts: res.parts, providerRaw: res.providerRaw });
      if (!calls.length) { replyText = text; break; }

      const results: ChatMessage["parts"] = [];
      for (const call of calls) {
        if (call.type !== "tool_call") continue;
        const result = await runTool(call.name, call.args, ctx);
        log.push({ role: "tool", content: "", toolName: call.name, toolPayload: { args: call.args, result } });
        results.push({ type: "tool_result", id: call.id, name: call.name, result });
      }
      messages.push({ role: "tool", parts: results });
      if (step === MAX_STEPS - 1) replyText = text || "Sorry — I couldn't complete that. Would you like me to pass your enquiry to our team?";
    }
  } catch (e) {
    const kind = e instanceof AIUnavailableError ? e.kind : "unavailable";
    console.error(`[chat] AI ${kind}`, e);
    log.push({ role: "assistant", content: `[fallback: AI ${kind}]` });
    await saveLog(status);
    return { conversationId, reply: config.fallbackMessage, options: [], status, fallback: true };
  }

  const customerText = [...history.filter((m) => m.role === "user").map((m) => m.content), input.message].join("\n");
  const { text: withoutOptions, options } = extractOptions(replyText || "Sorry, I didn't catch that — could you rephrase?");
  const guarded = guardReply(withoutOptions, customerText);
  log.push({ role: "assistant", content: guarded.text, ...(guarded.flags.length ? { toolName: "guard", toolPayload: { flags: guarded.flags } } : {}) });
  await saveLog(status);

  const ref = [...submissions].reverse().find((s) => s.submitted)?.reference;
  return { conversationId, reply: guarded.text, options, status, ...(ref ? { enquiry: { reference: ref } } : {}) };
}
