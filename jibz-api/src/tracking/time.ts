export interface LocalTime { date: string; time: string | null; offset: string | null; at: Date }

/**
 * Splits an airline timestamp such as "2026-03-14T19:25:00+08:00" into the local date and time customers expect,
 * plus an absolute time for ordering. Without an offset the time is treated as UTC for ordering only.
 */
export function parseLocal(iso: string | null | undefined): LocalTime | undefined {
  const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2})(?::\d{2})?(?:\.\d+)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(iso?.trim() ?? "");
  if (!m) return undefined;
  const offset = m[3] ? (m[3] === "Z" ? "+00:00" : m[3].replace(/^([+-]\d{2}):?(\d{2})$/, "$1:$2")) : null;
  const at = new Date(`${m[1]}T${m[2] ?? "00:00"}:00${offset ?? "Z"}`);
  return Number.isNaN(at.getTime()) ? undefined : { date: m[1]!, time: m[2] ?? null, offset, at };
}
