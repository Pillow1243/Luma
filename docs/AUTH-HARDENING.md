# Hardening Supabase Auth for Luma

Everything below lives in the Supabase dashboard (**Authentication → Providers /
Settings**), not in this repository, which is why the audit could only describe
it. Apply it once per project (production **and** staging).

| Setting | Path | Value | Why |
| --- | --- | --- | --- |
| Minimum password length | Authentication → Providers → Email | **8** | The client already asks for 8; the server allowed 6, so anything between was reachable by bypassing the UI. |
| Leaked password protection | Authentication → Providers → Email | **on** (HIBP) | Blocks passwords that appear in public breaches. |
| CAPTCHA | Authentication → Attack Protection | **on** (Turnstile/hCaptcha) | Sign-up is open; without CAPTCHA a script can create unlimited accounts. |
| Rate limits | Authentication → Rate limits | keep `email_sent: 2`, add per-IP sign-in limits | Cheap layer in front of the CAPTCHA. |
| Custom SMTP | Authentication → Emails → SMTP | Resend / Postmark / SES | The shared Supabase sender has poor deliverability and a shared reputation; reset mail is security-critical. |
| Require reauthentication for password change | Authentication → Sessions | **on** | A stolen session could otherwise change the password. |
| Refresh token rotation | Authentication → Sessions | **on** (already) | Detects token theft. |
| JWT expiry | Authentication → Sessions | 3600s + rotation | Bounds the damage of a leaked access token. |
| Email confirmation | Authentication → Providers → Email | **on** for production | Prevents sign-up with addresses the user does not own. |
| Redirect allow-list | Authentication → URL configuration | only your real origins | Stops reset links from being redirected to an attacker origin. |

## Edge Function secrets

```bash
supabase secrets set \
  ALLOWED_ORIGINS="https://luma-messenger-chi.vercel.app" \
  VAPID_PUBLIC_KEY="…" VAPID_PRIVATE_KEY="…" VAPID_SUBJECT="mailto:you@example.com"
```

`send-push` reads the VAPID pair; `turn-credentials` uses `CF_TURN_TOKEN_ID` +
`CF_TURN_API_TOKEN` when present and falls back to STUN-only otherwise. Without
these, browser push and calls outside permissive networks do not work — the app
now says so in the UI instead of pretending.

## Client side

`VITE_VAPID_PUBLIC_KEY` must be set at build time to match the VAPID pair
(see `.env.example`). Sign-up enforces 8 characters in the UI and explains why;
sign-in keeps a 6-character floor so accounts created before the hardening can
still get in and raise their password.
