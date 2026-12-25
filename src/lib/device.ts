/**
 * Device sessions.
 *
 * `register_session` used to be called only when the "active sessions" panel was
 * opened, which meant a stolen account never produced a sign-in record for the
 * owner to notice. Registration now happens once per browser session, right
 * after authentication, and the `user_sessions_new_device` trigger turns a
 * genuinely new device into a `system` notification in the bell.
 */
import { supabase } from "./supabase";

/** Short, human-readable device label built from the UA and platform hints. */
export function deviceLabel(): string {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent;
  const platform = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "iOS"
      : /Windows/i.test(ua)
        ? "Windows"
        : /Macintosh|Mac OS X/i.test(ua)
          ? "macOS"
          : /CrOS/i.test(ua)
            ? "ChromeOS"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Web";
  const browser = /Edg\//i.test(ua)
    ? "Edge"
    : /OPR\/|Opera/i.test(ua)
      ? "Opera"
      : /Firefox\//i.test(ua)
        ? "Firefox"
        : /Chrome\//i.test(ua)
          ? "Chrome"
          : /Safari\//i.test(ua)
            ? "Safari"
            : "browser";
  const standalone =
    typeof window !== "undefined" &&
    window.matchMedia?.("(display-mode: standalone)")?.matches === true;
  return `${browser} on ${platform}${standalone ? " (app)" : ""}`.slice(0, 80);
}

/**
 * Registers this device once per browser session. Failures are silent on
 * purpose: session bookkeeping must never block sign-in (offline, expired
 * token, or a backend that has not applied the migration yet).
 */
export async function registerDeviceSession(userId: string): Promise<void> {
  if (!userId || typeof sessionStorage === "undefined") return;
  const key = `luma:session-registered:${userId}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    // Private mode with storage disabled: fall through and register anyway.
  }
  try {
    await supabase.rpc("register_session", {
      p_device_name: deviceLabel(),
      p_user_agent: (typeof navigator === "undefined" ? "" : navigator.userAgent).slice(0, 240),
    });
  } catch {
    try {
      sessionStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  }
}
