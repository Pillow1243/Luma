import test from "node:test";
import assert from "node:assert/strict";
import {
  DB_MESSAGE_CHARS,
  MAX_MESSAGE_CHARS,
  MAX_SECRET_MESSAGE_CHARS,
} from "../src/lib/limits.ts";
import { previewOf } from "../src/lib/format.ts";

/**
 * The client used to cap plain text at 5 000 characters and secret messages at
 * nothing at all, so an oversized secret envelope reached Postgres and failed
 * with a raw constraint error. These assertions keep the three numbers in a
 * consistent relationship.
 */
test("message limits are ordered and fit inside the database constraint", () => {
  assert.ok(MAX_SECRET_MESSAGE_CHARS < MAX_MESSAGE_CHARS);
  assert.ok(MAX_MESSAGE_CHARS < DB_MESSAGE_CHARS);

  // A secret payload is base64 of a JSON envelope ≈ 4/3 × plaintext plus a few
  // hundred bytes of ratchet header; it must still fit the DB check.
  const worstCaseSecret =
    Math.ceil(((MAX_SECRET_MESSAGE_CHARS + 1024) * 4) / 3);
  assert.ok(
    worstCaseSecret < DB_MESSAGE_CHARS,
    `secret envelope ${worstCaseSecret} must stay under ${DB_MESSAGE_CHARS}`
  );
});

test("previewOf never leaks secret-envelope details into a chat list", () => {
  const envelope = "luma:e2ee:v2:" + "A".repeat(400);
  const preview = previewOf(envelope, true, "secret-voice.webm");
  assert.equal(preview, "🔒 Encrypted message");
  assert.ok(!preview.includes("secret-voice"));
});
