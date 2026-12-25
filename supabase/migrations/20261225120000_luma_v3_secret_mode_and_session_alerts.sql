-- ---------------------------------------------------------------------------
-- Mutual secret mode + new-device sign-in alerts
--
-- Before this migration "secret mode" was per device (localStorage): one side
-- could believe a chat was encrypted while the other side kept sending
-- plaintext, and `chats.is_secret` was only ever written by
-- `create_secret_chat()`, which the client never called — so `send-push` never
-- suppressed notifications for encrypted chats either.
--
-- Design choices worth recording:
--   * the opt-in lives on the membership row (`chat_participants.secret_enabled`)
--     so each participant owns exactly their own flag;
--   * `chats.secret_mutual` is derived (true only when every participant of a
--     direct chat opted in). `chats.is_secret` is left untouched on purpose:
--     `create_chat()` skips chat rows where `is_secret` is true when de-duplicating
--     a direct conversation, so reusing it here would spawn duplicate threads;
--   * nothing is granted to `authenticated` beyond the two RPCs below.
-- ---------------------------------------------------------------------------

alter table public.chat_participants
  add column if not exists secret_enabled boolean not null default false;

alter table public.chats
  add column if not exists secret_mutual boolean not null default false;

comment on column public.chat_participants.secret_enabled is
  'Per-participant opt-in for client-side ratcheted encryption.';
comment on column public.chats.secret_mutual is
  'Derived: every participant of this direct chat has secret_enabled = true.';

-- ---------------------------------------------------------------------------
-- 1. set_secret_mode — flip my own flag, recompute the derived chat flag.
--    Returns the state of both sides so the UI can be honest about a
--    one-sided setup instead of implying mutual encryption.
-- ---------------------------------------------------------------------------
create or replace function public.set_secret_mode(p_chat uuid, p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_mine boolean;
  v_peer boolean;
  v_both boolean;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if not exists (
    select 1 from public.chat_participants where chat_id = p_chat and user_id = uid
  ) then
    raise exception 'Not a member of this chat' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.chats where id = p_chat and kind = 'direct' and not is_group
  ) then
    raise exception 'Secret mode is only available in direct chats';
  end if;

  update public.chat_participants
     set secret_enabled = coalesce(p_enabled, false)
   where chat_id = p_chat and user_id = uid
  returning secret_enabled into v_mine;

  select coalesce(bool_and(secret_enabled), false) into v_both
    from public.chat_participants where chat_id = p_chat;

  select coalesce(bool_or(secret_enabled), false) into v_peer
    from public.chat_participants
   where chat_id = p_chat and user_id <> uid;

  update public.chats
     set secret_mutual = coalesce(v_both, false)
   where id = p_chat;

  return jsonb_build_object(
    'mine', coalesce(v_mine, false),
    'peer', coalesce(v_peer, false),
    'both', coalesce(v_both, false)
  );
end
$$;
revoke all on function public.set_secret_mode(uuid, boolean) from public, anon;
grant execute on function public.set_secret_mode(uuid, boolean) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. New-device alerts
--    A session row is inserted once per device (heartbeats are UPDATEs). Alert
--    only when the device fingerprint is genuinely new for that account, so
--    opening the app twice does not spam the bell.
-- ---------------------------------------------------------------------------
create or replace function public.notify_new_session()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  seen boolean;
begin
  select exists (
    select 1 from public.user_sessions s
     where s.user_id = new.user_id
       and s.id <> new.id
       and s.device_name = new.device_name
       and coalesce(s.user_agent, '') = coalesce(new.user_agent, '')
       and s.created_at > now() - interval '24 hours'
  ) into seen;
  if seen then
    return new;
  end if;

  -- Nothing to protect on the very first device of a brand-new account.
  if not exists (
    select 1 from public.user_sessions s
     where s.user_id = new.user_id and s.id <> new.id
  ) then
    return new;
  end if;

  insert into public.notifications (user_id, kind, body)
  values (
    new.user_id,
    'system',
    'New sign-in from ' || left(new.device_name, 80)
  );
  return new;
end
$$;
revoke all on function public.notify_new_session() from public, anon, authenticated;
grant execute on function public.notify_new_session() to service_role;

drop trigger if exists user_sessions_new_device on public.user_sessions;
create trigger user_sessions_new_device
  after insert on public.user_sessions
  for each row execute function public.notify_new_session();

-- ---------------------------------------------------------------------------
-- 3. Keep the derived flag honest if a participant leaves or is removed.
-- ---------------------------------------------------------------------------
create or replace function public.sync_secret_mutual()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_chat uuid;
begin
  -- NEW is unassigned in DELETE triggers and OLD in INSERT ones, so read the
  -- key through TG_OP instead of coalescing the two records.
  if tg_op = 'DELETE' then
    v_chat := old.chat_id;
  else
    v_chat := new.chat_id;
  end if;

  update public.chats c
     set secret_mutual = (
       select coalesce(bool_and(p.secret_enabled), false)
         from public.chat_participants p
        where p.chat_id = c.id
     )
   where c.id = v_chat;
  return null;
end
$$;
revoke all on function public.sync_secret_mutual() from public, anon, authenticated;
grant execute on function public.sync_secret_mutual() to service_role;

drop trigger if exists chat_participants_secret_sync on public.chat_participants;
create trigger chat_participants_secret_sync
  after insert or delete on public.chat_participants
  for each row execute function public.sync_secret_mutual();
