-- Jugnu: one private row per person. Paste all of this into Supabase → SQL Editor → New query, then Run.
create table if not exists public.jugnu_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- Row level security: each signed-in person can only read and change their own row.
alter table public.jugnu_state enable row level security;

drop policy if exists "Read own Jugnu data" on public.jugnu_state;
drop policy if exists "Add own Jugnu data" on public.jugnu_state;
drop policy if exists "Change own Jugnu data" on public.jugnu_state;

create policy "Read own Jugnu data" on public.jugnu_state
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Add own Jugnu data" on public.jugnu_state
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Change own Jugnu data" on public.jugnu_state
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert, update on public.jugnu_state to authenticated;
