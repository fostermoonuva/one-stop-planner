-- Once-Only Push Notifications Deduplication & alert_sent Columns
-- Run in Supabase SQL Editor: https://supabase.com/dashboard/project/_/sql

create table if not exists public.sent_notifications (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in ('event', 'task', 'goal')),
  entity_id text not null,
  alert_key text not null,
  sent_at timestamptz not null default now(),
  unique (entity_type, entity_id, alert_key)
);

alter table public.sent_notifications enable row level security;

-- Only service role (server cron) needs read/write access to sent_notifications;
-- deny anon/authenticated access by leaving no client policies.

-- Ensure alert_sent column exists on source tables if they exist
do $$
begin
  if to_regclass('public.events') is not null then
    alter table public.events add column if not exists alert_sent boolean not null default false;
  end if;
  if to_regclass('public.tasks') is not null then
    alter table public.tasks add column if not exists alert_sent boolean not null default false;
  end if;
  if to_regclass('public.goals') is not null then
    alter table public.goals add column if not exists alert_sent boolean not null default false;
  end if;
end $$;
