-- ============================================================
-- Fluxo · banco de dados (Supabase)
-- Cole tudo isto em: Supabase → SQL Editor → New query → Run
-- Cria uma tabela onde cada usuário guarda os próprios dados
-- e liga a Row Level Security: ninguém lê nem altera dados de outra pessoa.
-- ============================================================

create table if not exists public.user_data (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_data enable row level security;

drop policy if exists "ler os próprios dados"      on public.user_data;
drop policy if exists "criar os próprios dados"    on public.user_data;
drop policy if exists "alterar os próprios dados"  on public.user_data;
drop policy if exists "apagar os próprios dados"   on public.user_data;

create policy "ler os próprios dados" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "criar os próprios dados" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "alterar os próprios dados" on public.user_data
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "apagar os próprios dados" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);

-- visitantes sem login não têm acesso nenhum
revoke all on public.user_data from anon;
grant select, insert, update, delete on public.user_data to authenticated;
