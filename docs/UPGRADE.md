# Luma upgrade: ratcheted secret chats, calls, offline, and security hardening

## Calls & TURN credentials

Direct chats and groups of **2–6 members** can start audio or video calls.
Supabase Postgres Changes carries call invitations, SDP offers/answers and ICE
candidates. RLS restricts calls to chat members and signaling rows to their
intended recipient; clients delete consumed signals and a scheduled job removes
stale signals and calls. Media is a WebRTC peer-to-peer mesh, not an SFU; larger
groups require a media server. Incoming calls ring while Luma is open and
connected.

The client requests short-lived ICE/TURN credentials from the authenticated
`turn-credentials` Supabase Edge Function before establishing a call, with
fallback to build-time `VITE_TURN_*` configuration and public STUN servers.
Microphone/camera access requires a secure origin and permission. Screen share
requires browser support and is generally unavailable in Android WebView.

## Secret chat mode (X3DH + Double Ratchet + encrypted media)

Secret mode is **opt-in per direct chat** (lock toggle in the chat header).
When enabled, new text messages, voice notes, and attachments are encrypted
client-side using Web Crypto (`P-256` ECDH, `ECDSA` signed prekeys, one-time
prekeys claimed atomically via `claim_prekey_bundle`, HKDF-SHA-256 root/chain
KDFs, and AES-256-GCM with `chatId`/`senderId`/`recipientId`/ratchet header AAD
binding). Attachments are encrypted into `.enc` blobs with ephemeral per-file
keys sealed inside the ratcheted payload, and decrypted locally before render.

**What "secret mode" is today.** The toggle lives on the device
(`localStorage` key `luma-secret:<me>:<chat>`), so it is **one-sided**: your
outgoing text, voice notes and attachments are encrypted, but messages from a
peer who has not enabled it arrive as plaintext. The chat header now says this
explicitly, marks the mode as experimental, and shows that secret messages
self-destruct after 24 hours. Push notifications for such chats carry only
"New encrypted message" — never plaintext — because the server cannot see the
body, and `chats.is_secret` (which would suppress them entirely) is only set by
`create_secret_chat()`, which the app does not call.

Non-extractable identity private keys stay in device IndexedDB
(`luma-secret-v2`). Legacy `luma:e2ee:v1:` messages remain decryptable for
existing conversations. Compare the 60-digit safety number and fingerprint emojis
with your peer out of band; peer identity key rotation halts secret sends until
explicitly re-verified.

**Important caveats:** Losing browser storage or uninstalling the app deletes
device-bound identity and ratchet state (multi-device key backup is not yet
implemented). The server still observes chat membership, timestamps, and
attachment sizes. Encrypted text is not server-searchable. No formal third-party
cryptographic audit has been performed yet.

## Offline behavior and privacy

After an online sign-in and visit, the app shell (Service Worker `luma-v4-offline`),
recent chat list, and up to 150 messages per visited conversation are cached in
IndexedDB, scoped by account. Text sends save to a durable outbox with a stable
UUID *before* the composer clears and retry cleanly on reconnect. Regular message
history is stored unencrypted in IndexedDB; secret-message bodies stay as
ciphertext or TTL-scoped plaintext cache.

## Bilingual English / Persian (RTL) & accessibility

Luma supports English (`ltr`) and Persian (`fa`, `rtl`) with bundled
`Inter Variable` and `Vazirmatn Variable` fonts, Jalali/Persian locale date
formatting (`fa-IR`), logical CSS directional properties (`ms-*`, `ps-*`,
`start-*`, `end-*`), and full RTL icon flipping.

## Database, Edge Functions & verification

- Hardening migrations `20261110120000_luma_security_and_ratchet.sql` through
  `20261110143000_fix_handle_profile_delete_join_profiles.sql` enforce cascade
  deletes & ownership transfer on account removal, `last_seen_at` privacy
  triggering, server-side rate limiting, least-privilege table/column/function
  grants (`anon` completely revoked), SVG/executable upload blocking, trigram
  search indexes, `search_users`, `get_chat_sidebar_meta`, and X3DH prekey RPCs.
- Deployed Supabase Edge Functions: `health`, `account-delete`,
  `turn-credentials`, and `send-push`.
- Verification: `npm test` (11 unit tests covering IndexedDB isolation, X3DH +
  Double Ratchet multi-turn/out-of-order/concurrent race/key-change/encrypted
  media, idempotent retries, WebRTC transceivers, and SVG upload guards),
  `npm run lint`, `npm run build`, `tests/browser-calls.mjs` (WebRTC smoke test),
  and live Postgres `SET LOCAL ROLE anon/authenticated` security checks.

## Mutual secret mode (shipped as a migration)

The old note here held a draft `set_secret_mode` because the change that wrote it
could not run the database suites. It is now a real migration:
`supabase/migrations/20261225120000_luma_v3_secret_mode_and_session_alerts.sql`,
together with the matching entries in `supabase/baseline/04_pending_production_changes.json`.

What it does:

- `chat_participants.secret_enabled` — each participant owns exactly their own
  opt-in, so one device can no longer claim "encrypted" while the other side
  keeps sending plaintext.
- `chats.secret_mutual` — derived flag, true only when every participant opted in.
  `chats.is_secret` is deliberately left alone: `create_chat()` skips chats with
  `is_secret = true` when de-duplicating a direct conversation, so reusing it would
  fork duplicate threads.
- `public.set_secret_mode(p_chat uuid, p_enabled boolean)` — `security definer`,
  `set search_path = ''`, revokes `public`/`anon`, grants `authenticated`, rejects
  non-members (errcode `42501`) and non-direct chats, and returns
  `{ mine, peer, both }` so the UI can be honest about a one-sided setup.
- `chat_participants_secret_sync` — after insert/delete on the membership table,
  recompute `chats.secret_mutual` (covers a participant leaving).
- `user_sessions_new_device` + `notify_new_session()` — a genuinely new device
  (same `device_name` + `user_agent` unseen in the last 24 h) inserts a `system`
  notification; the first device of a new account is skipped.

Client contract: enable → `set_secret_mode(chat, true)`; render `secretPeerReady`
when `both`, `secretDeviceBanner` when `mine && !peer`, and a "peer enabled it"
prompt when `!mine && peer`. Keep the 24-hour TTL in the envelope so a stale
switch cannot silently downgrade an old message.

### Deploying it

```bash
npm run test:db:all          # replay + 86 authorization scenarios + parity
supabase db push             # or apply the file in the SQL editor
```

`tests/db/parity.mjs` reads `04_pending_production_changes.json`; every new
function/table/policy/grant must be listed there or the suite fails — that is why
the two new functions and the `chat_participants` column change are also listed.

## Two-factor authentication and new-device alerts (client wiring)

- TOTP enrolment lives in the profile panel (`TwoFactorSection`), the challenge
  gate is `MfaGate` in `App.tsx`. The gate fails **open** on a network error so a
  blip can never lock a user out of their own account.
- `src/lib/device.ts` registers this browser once per browser session and builds
  the device label; the DB trigger turns a new device into a notification.
- Android: both shells expose `window.LumaNative.setSecure(bool)`, which sets
  `FLAG_SECURE` while a secret chat is open (no app-switcher thumbnail, no
  screenshots, no screen recording). The bridge ignores calls from untrusted
  origins.

## One-time ("view once") messages

Shipped as `supabase/migrations/20261226090000_luma_v3_2_view_once_messages.sql`.

- `messages.view_once` / `messages.viewed_at`; the text itself lives in
  `message_once_secrets` (RLS enabled, **no policies**, `anon`/`authenticated`
  revoked) so a recipient's first fetch cannot contain it.
- `send_view_once(p_chat, p_body, p_reply_to)` writes the placeholder row and the
  secret in one transaction; `open_view_once(p_message)` hands the text over and
  deletes it. `viewed_at` is never client-writable, and `view_once` is not granted
  for INSERT, so the RPC is the only door.
- `view_once_guard()` restricts the feature to text in direct chats;
  `once_only_guard()` refuses to attach a secret to a normal message;
  `cleanup_view_once()` (scheduled at 04:37) burns unopened text after 7 days.

Deploying: `npm run test:db:all` then `supabase db push`, exactly like the
previous migration. Both new objects and both new columns are listed in
`supabase/baseline/04_pending_production_changes.json`.

## Production deploy log — 2026-12-26

The following were applied to the live project (`Luma Messenger`,
`lnhmbjqjfrnqkpsjpszb`) through the Supabase management API, in this order, each
inside a single transaction:

1. `20261110180000_push_log.sql` — `push_log`, `cleanup_push_log()`, cron
   `cleanup-push-log`.
2. `20261112000000_luma_v4_privacy_scheduling_bots.sql` — privacy columns,
   `scheduled_messages`, `message_drafts`, `chat_audit_log`, `user_sessions`,
   `bots`/`bot_tokens`/`bot_api_logs`, `link_previews`, slow-mode guardian,
   audit triggers, 24 RPCs, retention + cron (`publish-scheduled-messages`,
   `cleanup-v4-retention`).
3. `20261225120000_luma_v3_secret_mode_and_session_alerts.sql` —
   `chat_participants.secret_enabled`, `chats.secret_mutual`, `set_secret_mode`,
   `sync_secret_mutual`, `notify_new_session`.
4. `20261226090000_luma_v3_2_view_once_messages.sql` — `messages.view_once` /
   `viewed_at`, `message_once_secrets`, `send_view_once`, `open_view_once`,
   `view_once_guard`, `once_only_guard`, `cleanup_view_once`, cron
   `cleanup-view-once`.
5. `20261110160000_harden_push_registration.sql` — the P0 push-endpoint takeover
   fix (production still had the `on conflict (endpoint) do update set user_id`
   version).
6. `20261110190000_fix_redeem_invite_uses.sql` — invite uses are only consumed
   when membership is actually granted.
7. `20261110150000_reconcile_with_production.sql` (grants half) —
   `poll_vote_counts` keeps `select` for `authenticated` and loses
   `TRUNCATE/REFERENCES/TRIGGER/MAINTAIN`.

Verification actually run against production (each inside a transaction that was
rolled back, so no test row survives):

- **view-once:** `send_view_once` stored the placeholder (`🔒`) with
  `view_once = true`; `open_view_once` returned `{ok: true, body: "SMOKE-ONCE-TEXT"}`
  once and `{ok: false, reason: "consumed"}` immediately after; the secret row
  count went to 0; the message row ended with `body = null`, `viewed_at` and
  `deleted_at` set.
- **push takeover:** user A registered an endpoint; user B's attempt was rejected
  with `This push endpoint belongs to another account` (42501) and the owner never
  changed.
- **schema:** 173 functions, 10 new tables, all 6 cron jobs active, and **zero**
  tables in `public` without RLS; the 20 client-facing RPCs that previously
  returned "function does not exist" now exist with `authenticated` EXECUTE and
  no `anon` EXECUTE.

Remaining step for whoever holds the DB URL:
`node tests/db/parity.mjs --snapshot` against production, paste the result into
`supabase/baseline/03_production_fingerprints.json`, then delete the entries in
`04_pending_production_changes.json` (they are marked `_applied_at`). Until that
capture happens the entries must stay, otherwise `npm run test:db:parity` fails
because the replay legitimately contains objects the old capture does not.
