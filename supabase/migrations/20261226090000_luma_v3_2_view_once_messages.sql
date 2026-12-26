-- ---------------------------------------------------------------------------
-- One-time ("view once") messages — text only, direct chats only
--
-- The promise of a view-once message is that the *server* stops holding the text
-- after it is opened, and that the recipient's client never receives the text
-- before opening it. A client-side toggle cannot deliver that: the recipient
-- could read the body straight out of the row it already fetched.
--
-- So the text is stored in `message_once_secrets`, a table with RLS enabled and
-- **no policy at all**: `authenticated` and `anon` are revoked, and only the
-- SECURITY DEFINER RPCs below can read or write it. The `messages` row keeps a
-- visible placeholder so the chat timeline, unread counts, push notifications
-- and "opened" receipts all keep working.
--
-- Deliberate limits:
--   * text only — attachments need a storage-level burn window, tracked
--     separately (see docs/ROADMAP-fa.md);
--   * direct chats only — group "opened by N of M" semantics need a per-recipient
--     table and are not guessed here.
-- ---------------------------------------------------------------------------

alter table public.messages
  add column if not exists view_once boolean not null default false;
alter table public.messages
  add column if not exists viewed_at timestamptz;

comment on column public.messages.view_once is
  'Text lives in message_once_secrets until the recipient opens it once.';
comment on column public.messages.viewed_at is
  'When the recipient opened a view-once message; the plaintext is already gone.';

create table if not exists public.message_once_secrets (
  message_id uuid primary key references public.messages (id) on delete cascade,
  body text not null,
  created_at timestamptz not null default now(),
  constraint message_once_secrets_body_check check (length(body) between 1 and 16000)
);

comment on table public.message_once_secrets is
  'Plaintext (or E2EE envelope) of view-once messages. No client role has any privilege on it.';

alter table public.message_once_secrets enable row level security;
revoke all on public.message_once_secrets from anon, authenticated;
grant all on public.message_once_secrets to service_role;

-- ---------------------------------------------------------------------------
-- 1. Guard: view-once rows are text-only direct messages with a placeholder.
--    A trigger (not just the RPC) because `messages` also accepts direct inserts
--    from the client, and the rule must hold for that path too.
-- ---------------------------------------------------------------------------
create or replace function public.view_once_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not new.view_once then
    if new.viewed_at is not null then
      raise exception 'viewed_at can only be set by open_view_once()';
    end if;
    return new;
  end if;

  if coalesce(new.media_path, new.media_name, new.media_type) is not null then
    raise exception 'View-once messages cannot carry attachments yet';
  end if;

  if not exists (
    select 1 from public.chats c
     where c.id = new.chat_id and c.kind = 'direct' and not c.is_group
  ) then
    raise exception 'View-once messages are only available in direct chats';
  end if;

  if coalesce(length(btrim(new.body)), 0) = 0 then
    raise exception 'View-once messages need a placeholder body';
  end if;

  return new;
end
$$;
revoke all on function public.view_once_guard() from public, anon, authenticated;
grant execute on function public.view_once_guard() to service_role;

drop trigger if exists view_once_guard on public.messages;
create trigger view_once_guard before insert on public.messages
  for each row execute function public.view_once_guard();

-- ---------------------------------------------------------------------------
-- 2. send_view_once — one transaction: placeholder message + secret body.
-- ---------------------------------------------------------------------------
create or replace function public.send_view_once(
  p_chat uuid,
  p_body text,
  p_reply_to uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_row public.messages;
begin
  if uid is null then raise exception 'Authentication required'; end if;
  if v_body = '' then raise exception 'Message is empty'; end if;
  if length(v_body) > 16000 then raise exception 'Message is too long'; end if;

  if not exists (
    select 1 from public.chat_participants
     where chat_id = p_chat and user_id = uid
  ) then
    raise exception 'Not a member of this chat' using errcode = '42501';
  end if;

  if not exists (
    select 1 from public.chats where id = p_chat and kind = 'direct' and not is_group
  ) then
    raise exception 'View-once messages are only available in direct chats';
  end if;

  if p_reply_to is not null and not exists (
    select 1 from public.messages where id = p_reply_to and chat_id = p_chat
  ) then
    raise exception 'Cannot reply across chats';
  end if;

  insert into public.messages (chat_id, sender_id, body, reply_to, view_once)
  values (p_chat, uid, '🔒', p_reply_to, true)
  returning * into v_row;

  insert into public.message_once_secrets (message_id, body)
  values (v_row.id, v_body);

  return to_jsonb(v_row);
end
$$;
revoke all on function public.send_view_once(uuid, text, uuid) from public, anon;
grant execute on function public.send_view_once(uuid, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. open_view_once — returns the text exactly once and burns it.
-- ---------------------------------------------------------------------------
create or replace function public.open_view_once(p_message uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_msg public.messages;
  v_body text;
begin
  if uid is null then raise exception 'Authentication required'; end if;

  select * into v_msg from public.messages where id = p_message;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  if not exists (
    select 1 from public.chat_participants
     where chat_id = v_msg.chat_id and user_id = uid
  ) then
    raise exception 'Not a member of this chat' using errcode = '42501';
  end if;

  if not v_msg.view_once then
    return jsonb_build_object('ok', false, 'reason', 'not_view_once');
  end if;
  if v_msg.sender_id = uid then
    return jsonb_build_object('ok', false, 'reason', 'own_message');
  end if;
  if v_msg.viewed_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'consumed');
  end if;

  delete from public.message_once_secrets
   where message_id = p_message
  returning body into v_body;

  if v_body is null then
    -- A row without its secret is corrupt (or already burned): burn the
    -- timeline entry too so nothing half-broken stays visible.
    update public.messages
       set viewed_at = coalesce(viewed_at, now()),
           deleted_at = coalesce(deleted_at, now()),
           body = null
     where id = p_message;
    return jsonb_build_object('ok', false, 'reason', 'missing');
  end if;

  update public.messages
     set viewed_at = now(),
         deleted_at = now(),
         body = null
   where id = p_message;

  return jsonb_build_object(
    'ok', true,
    'body', v_body,
    'sender_id', v_msg.sender_id,
    'chat_id', v_msg.chat_id
  );
end
$$;
revoke all on function public.open_view_once(uuid) from public, anon;
grant execute on function public.open_view_once(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Defence in depth: the secret body can never be attached to a normal
--    message, and a consumed row can never be resurrected.
-- ---------------------------------------------------------------------------
create or replace function public.once_only_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if not exists (
    select 1 from public.messages m
     where m.id = new.message_id and m.view_once and m.deleted_at is null
  ) then
    raise exception 'message_once_secrets only accepts live view-once messages';
  end if;
  return new;
end
$$;
revoke all on function public.once_only_guard() from public, anon, authenticated;
grant execute on function public.once_only_guard() to service_role;

drop trigger if exists once_only_guard on public.message_once_secrets;
create trigger once_only_guard before insert on public.message_once_secrets
  for each row execute function public.once_only_guard();

-- Lookup index for the (rare) maintenance query below.
create index if not exists messages_view_once_idx
  on public.messages (chat_id)
  where view_once and viewed_at is null;

-- ---------------------------------------------------------------------------
-- 5. Retention: a queue of never-opened secrets must not live forever. Fold
--    view-once burning into the existing cleanup entry point by exposing a
--    dedicated function that the retention job calls.
-- ---------------------------------------------------------------------------
create or replace function public.cleanup_view_once()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  burned integer;
begin
  with stale as (
    delete from public.message_once_secrets s
     using public.messages m
     where m.id = s.message_id
       and s.created_at < now() - interval '7 days'
    returning m.id, m.chat_id
  ), tombstoned as (
    update public.messages m
       set deleted_at = coalesce(m.deleted_at, now()),
           body = null
      from stale
     where m.id = stale.id
    returning m.id
  )
  select count(*) into burned from tombstoned;
  return burned;
end
$$;
revoke all on function public.cleanup_view_once() from public, anon, authenticated;
grant execute on function public.cleanup_view_once() to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('cleanup-view-once')
      where exists (select 1 from cron.job where jobname = 'cleanup-view-once');
    perform cron.schedule('cleanup-view-once', '37 4 * * *',
      $cron$select public.cleanup_view_once()$cron$);
  end if;
exception when others then
  raise notice 'pg_cron unavailable, cleanup_view_once() must be scheduled manually';
end $$;
