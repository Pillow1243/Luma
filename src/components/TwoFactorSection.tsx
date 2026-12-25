import { useCallback, useEffect, useState } from "react";
import { Loader2, ShieldCheck, ShieldOff } from "lucide-react";
import { supabase } from "../lib/supabase";
import { useI18n } from "../lib/i18n";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import QrCode from "./QrCode";

/**
 * TOTP enrolment for the profile panel.
 *
 * Supabase gives us `totp.qr_code` as a data URI, which the app's CSP would
 * refuse to render; the `otpauth://` URI is built locally instead and drawn with
 * the same <QrCode> component the safety-number screen uses.
 */
export default function TwoFactorSection() {
  const { t } = useI18n();
  const toast = useToast();
  const { user } = useAuth();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.mfa.listFactors();
      if (err) throw err;
      const verified = data?.totp?.find((f) => f.status === "verified");
      setFactorId(verified?.id ?? null);
    } catch {
      // MFA may be disabled on the project: show the "off" state, not an error.
      setFactorId(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function startEnrolment() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // Clear half-finished enrolments so they do not pile up as "unverified".
      const { data: existing } = await supabase.auth.mfa.listFactors();
      for (const factor of existing?.all ?? []) {
        if (factor.status !== "verified") {
          await supabase.auth.mfa.unenroll({ factorId: factor.id }).catch(() => {});
        }
      }
      const { data, error: err } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: `Luma (${navigator.platform || "web"})`.slice(0, 60),
      });
      if (err) throw err;
      const secret = data?.totp?.secret ?? "";
      const label = encodeURIComponent(`Luma:${user?.email ?? "account"}`);
      setEnroll({
        id: data?.id ?? "",
        secret,
        uri: `otpauth://totp/${label}?secret=${secret}&issuer=Luma&algorithm=SHA1&digits=6&period=30`,
      });
    } catch (err) {
      setError((err as Error).message || t("twoFactorUnavailable"));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    if (!enroll || busy) return;
    const token = code.replace(/\D/g, "");
    if (token.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      const { data: challenge, error: challengeErr } = await supabase.auth.mfa.challenge({
        factorId: enroll.id,
      });
      if (challengeErr) throw challengeErr;
      const { error: verifyErr } = await supabase.auth.mfa.verify({
        factorId: enroll.id,
        challengeId: challenge.id,
        code: token,
      });
      if (verifyErr) throw verifyErr;
      setEnroll(null);
      setCode("");
      await load();
      toast.push(t("twoFactorEnabled"), "success");
    } catch (err) {
      setError((err as Error).message || t("twoFactorInvalid"));
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    if (!factorId || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await supabase.auth.mfa.unenroll({ factorId });
      if (err) throw err;
      setFactorId(null);
      await load();
      toast.push(t("twoFactorDisable"), "info");
    } catch (err) {
      setError((err as Error).message || t("twoFactorInvalid"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-luma-300" aria-hidden="true" />
        <span className="flex-1 text-[13px] font-semibold text-slate-200">{t("twoFactor")}</span>
        {loading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" aria-hidden="true" />
        ) : factorId ? (
          <span className="chip text-emerald-200">{t("twoFactorOnBadge")}</span>
        ) : null}
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">{t("twoFactorDesc")}</p>

      {!enroll && !factorId && (
        <button
          onClick={() => void startEnrolment()}
          disabled={busy || loading}
          className="btn-primary h-9 w-full text-[12px]"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
          {t("twoFactorEnable")}
        </button>
      )}

      {enroll && (
        <form onSubmit={confirm} className="space-y-2.5">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-white p-1.5 text-slate-900">
              <QrCode value={enroll.uri} size={112} label={`${t("twoFactor")} QR`} />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-[11px] leading-snug text-slate-400">{t("twoFactorScanHint")}</p>
              <p className="text-[10.5px] text-slate-500">{t("twoFactorSecret")}</p>
              <code className="block break-all rounded-lg bg-white/[0.06] px-2 py-1 font-mono text-[10.5px] text-luma-200">
                {enroll.secret}
              </code>
            </div>
          </div>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-slate-300">{t("twoFactorCode")}</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="field text-center font-mono tracking-[0.35em]"
              placeholder="000000"
            />
          </label>
          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="btn-primary h-9 w-full text-[12px]"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {t("twoFactorVerify")}
          </button>
        </form>
      )}

      {factorId && !enroll && (
        <button
          onClick={() => void disable()}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-400/25 bg-rose-500/10 py-2 text-[11.5px] text-rose-200 transition-colors hover:bg-rose-500/15"
        >
          <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
          {t("twoFactorDisable")}
        </button>
      )}

      {error && (
        <p role="alert" className="text-[11px] text-rose-300">
          {error}
        </p>
      )}
    </div>
  );
}
