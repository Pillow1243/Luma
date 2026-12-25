/**
 * Single source of truth for message size limits.
 *
 * The database accepts 16 000 characters (`messages_body_check`), the client
 * used to stop at 5 000 for text but had no check at all for secret messages —
 * so an oversized secret message failed server-side with a raw Postgres error.
 * Secret payloads are base64 envelopes, hence the lower plaintext cap.
 */
export const MAX_MESSAGE_CHARS = 5000;
export const MAX_SECRET_MESSAGE_CHARS = 4000;
/** Hard ceiling enforced by the database constraint (`length(body) <= 16000`). */
export const DB_MESSAGE_CHARS = 16000;
