-- Jalankan sekali di Supabase: SQL Editor -> New query -> paste -> Run

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  note text not null default '',
  due date,
  status text not null default 'todo' check (status in ('todo', 'progress', 'done')),
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create index if not exists tasks_user_id_idx on public.tasks (user_id);

-- Keamanan: tiap user cuma bisa lihat & ubah task miliknya sendiri
alter table public.tasks enable row level security;

drop policy if exists "tasks_select_own" on public.tasks;
drop policy if exists "tasks_insert_own" on public.tasks;
drop policy if exists "tasks_update_own" on public.tasks;
drop policy if exists "tasks_delete_own" on public.tasks;

create policy "tasks_select_own" on public.tasks for select to authenticated using (auth.uid() = user_id);
create policy "tasks_insert_own" on public.tasks for insert to authenticated with check (auth.uid() = user_id);
create policy "tasks_update_own" on public.tasks for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tasks_delete_own" on public.tasks for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.tasks to authenticated;

-- Realtime: perubahan di HP langsung muncul di laptop (dan sebaliknya)
do $$
begin
  alter publication supabase_realtime add table public.tasks;
exception when duplicate_object then null;
end $$;

-- ==========================================
-- Tabel Transaksi Keuangan (Pemasukan & Pengeluaran Harian)
-- ==========================================
create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  amount bigint not null check (amount > 0),
  note text not null default '',
  tx_date date not null default current_date,
  created_at timestamptz not null default now()
);

create index if not exists transactions_user_date_idx on public.transactions (user_id, tx_date desc);

alter table public.transactions enable row level security;

drop policy if exists "tx_select_own" on public.transactions;
drop policy if exists "tx_insert_own" on public.transactions;
drop policy if exists "tx_update_own" on public.transactions;
drop policy if exists "tx_delete_own" on public.transactions;

create policy "tx_select_own" on public.transactions for select to authenticated using (auth.uid() = user_id);
create policy "tx_insert_own" on public.transactions for insert to authenticated with check (auth.uid() = user_id);
create policy "tx_update_own" on public.transactions for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tx_delete_own" on public.transactions for delete to authenticated using (auth.uid() = user_id);

grant select, insert, update, delete on public.transactions to authenticated;

do $$
begin
  alter publication supabase_realtime add table public.transactions;
exception when duplicate_object then null;
end $$;
