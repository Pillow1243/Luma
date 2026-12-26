import test from "node:test";
import assert from "node:assert/strict";
const { supabase } = await import("../src/lib/supabase.ts");
const { sendMessage, sendViewOnce, openViewOnce } = await import("../src/lib/data.ts");

/**
 * One-time messages have exactly one write path on the client: the
 * `send_view_once` RPC. These tests pin that contract, because the security of
 * the feature depends on the text never travelling as a plain `messages` row
 * (the recipient's initial fetch would otherwise contain it).
 */

test("sendViewOnce goes through the RPC with the exact parameter names", async () => {
  const row = { id: "m1", chat_id: "c1", sender_id: "alice", body: "🔒", view_once: true };
  let called: { name: string; args: unknown } | null = null;
  (supabase as any).rpc = async (name: string, args: unknown) => {
    called = { name, args };
    return { data: row, error: null };
  };

  const result = await sendViewOnce("c1", "secret text", null);

  assert.deepEqual(called, {
    name: "send_view_once",
    args: { p_chat: "c1", p_body: "secret text", p_reply_to: null },
  });
  assert.deepEqual(result, row);
});

test("a normal send never includes view_once", async () => {
  let inserted: any = null;
  (supabase as any).from = () => ({
    insert: (data: any) => {
      inserted = data;
      return { select: () => ({ single: async () => ({ data: { id: "x" }, error: null }) }) };
    },
  });

  await sendMessage({ chatId: "c1", senderId: "alice", body: "hello", viewOnce: true } as any);

  assert.equal(Object.prototype.hasOwnProperty.call(inserted, "view_once"), false);
});

test("openViewOnce maps a successful reveal", async () => {
  (supabase as any).rpc = async (name: string, args: any) => {
    assert.equal(name, "open_view_once");
    assert.deepEqual(args, { p_message: "m1" });
    return { data: { ok: true, body: "the secret" }, error: null };
  };

  assert.deepEqual(await openViewOnce("m1"), { ok: true, body: "the secret" });
});

test("openViewOnce reports a consumed message instead of inventing text", async () => {
  (supabase as any).rpc = async () => ({ data: { ok: false, reason: "consumed" }, error: null });

  assert.deepEqual(await openViewOnce("m1"), { ok: false, reason: "consumed" });
});

test("openViewOnce surfaces RPC failures", async () => {
  (supabase as any).rpc = async () => ({ data: null, error: { message: "Not a member of this chat" } });

  // Supabase rejects with a plain error object, so match the shape we rethrow.
  await assert.rejects(
    () => openViewOnce("m1"),
    (err: unknown) => (err as { message?: string })?.message === "Not a member of this chat"
  );
});
