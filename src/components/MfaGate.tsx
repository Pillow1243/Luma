import { useCallback, useEffect, useState } from "react";
import { KeyRound, Loader2, LogOut, ShieldCheck } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";
import { useI18n } from "../lib/i18n";
import { useToast } from "../context/ToastContext";

type Level = { current: string | null; next: string | null } | null;

/**
 * Two-factor gate.
 *
 * Supabase raises the session to `aal1` after a password sign-in and expects a
 * TOTP challenge before `aal2`. Without a client-side check the app would show
 * the whole messenger at `aal1`, which silently turned 2FA into a decoration.
 *
 * Deliberately fail-open: if the AAL query itself errors (offline, backend
 * without MFA enabled), the user is let through instead of being locked out of
 * their own account by a network blip.
 */
export default function MfaGate({ children }: { children: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const { t } = useI18n();
  const toast = useToast();
  const [level, setLevel] = useState<Level>(null);
  const [checking, setChecking] = useState(true);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { data, error: err } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (err) throw err;
      setLevel({ current: data?.currentLevel ?? null, next: data?.nextLevel ?? null });
    } catch {
      setLevel(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setLevel(null);
      setChecking(false);
      return;
    }
    setChecking(true);
    void refresh();
  }, [user, refresh]);

  const needsSecondFactor =
    Boolean(user) && level?.next === "aal2" && level?.current !== "aal2";

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    const token = code.replace(/\D/g, "");
    if (token.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { data: factors, error: listErr } = await supabase.auth.mfa.listFactors();
      if (listErr) throw listErr;
      const factor = factors?.totp?.find((f) => f.status === "verified");
      if (!factor) throw new Error(t("twoFactorUnavailable"));
      const { data: challenge, error: challengeErr } = await supabase.auth.mfa.challenge({
        factorId: factor.id,
      });
      if (challengeErr) throw challengeErr;
      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: factor.id,
        challengeId: challenge.id,
        code: token,
      });
      if (verifyErr) throw verifyErr;
      setCode("");
      await refresh();
      toast.push(t("twoFactorEnabled"), "success");
    } catch (err) {
      setError((err as Error).message || t("twoFactorInvalid"));
    } finally {
      setBusy(false);
    }
  }

  if (checking || !needsSecondFactor) return <>{children}</>;

  return (
    <div className="grid min-h-full place-items-center px-4 py-10">
      <form
        onSubmit={verify}
        className="w-full max-w-sm space-y-4 rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-xl"
      >
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-2xl bg-luma-500/20 text-luma-200">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-[15px] font-semibold text-white">{t("twoFactorRequired")}</h1>
            <p className="text-[11.5px] leading-snug text-slate-400">{t("twoFactorRequiredHint")}</p>
          </div>
        </div>

        <label className="block space-y-1.5">
          <span className="text-[11.5px] font-medium text-slate-300">{t("twoFactorCode")}</span>
          <div className="relative">
            <KeyRound
              className="pointer-events-none absolute inset-y-0 start-3 my-auto h-4 w-4 text-slate-500"
              aria-hidden="true"
            />
            <input
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              aria-invalid={Boolean(error)}
              className="input w-full ps-9 text-center font-mono text-lg tracking-[0.4em]"
              placeholder="000000"
            />
          </div>
        </label>

        {error && (
          <p role="alert" className="text-[11.5px] text-rose-300">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy || code.length !== 6} className="btn btn-primary w-full py-2.5 text-[13px]">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
          {t("twoFactorVerify")}
        </button>

        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center justify-center gap-2 text-[11.5px] text-slate-400 transition-colors hover:text-slate-200"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          {t("signOut")}
        </button>
      </form>
    </div>
  );
}
