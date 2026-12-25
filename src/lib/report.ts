/**
 * Minimal, dependency-free error reporting.
 *
 * Production crashes used to be invisible: `console.error` in a browser nobody
 * is watching. Set `VITE_ERROR_ENDPOINT` (any URL that accepts a JSON POST —
 * Sentry tunnel, GlitchTip, a Supabase Edge Function) and client errors are
 * forwarded there, de-duplicated and rate limited so a render loop cannot flood
 * the endpoint. With no endpoint configured this is a no-op beyond the console,
 * which keeps local development silent.
 */

const ENDPOINT = (import.meta.env?.VITE_ERROR_ENDPOINT as string | undefined) ?? "";
const recent = new Map<string, number>();
const MAX_PER_MINUTE = 5;
let sentThisMinute = 0;
let minuteStart = Date.now();

function allow(key: string): boolean {
  const now = Date.now();
  if (now - minuteStart > 60_000) {
    minuteStart = now;
    sentThisMinute = 0;
  }
  const last = recent.get(key) ?? 0;
  if (now - last < 30_000) return false;
  if (sentThisMinute >= MAX_PER_MINUTE) return false;
  recent.set(key, now);
  sentThisMinute += 1;
  return true;
}

export function reportError(error: unknown, context: Record<string, unknown> = {}): void {
  const err = error instanceof Error ? error : new Error(String(error));
  // Always keep the local breadcrumb.
  console.error("[Luma]", err.message, context);
  if (!ENDPOINT) return;

  const key = `${err.name}:${err.message}`;
  if (!allow(key)) return;

  try {
    void fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        message: err.message.slice(0, 500),
        name: err.name,
        stack: (err.stack ?? "").slice(0, 4000),
        url: typeof location !== "undefined" ? location.href.slice(0, 500) : "",
        userAgent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 300) : "",
        at: new Date().toISOString(),
        ...context,
      }),
    }).catch(() => {
      /* telemetry must never be the reason something else fails */
    });
  } catch {
    /* ignore */
  }
}
