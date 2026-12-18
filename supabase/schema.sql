-- TrustLend schema. Run in Supabase Dashboard → SQL Editor (safe to re-run).
-- All app data is read/written by the Next.js server with the service-role key, which enforces
-- role-based access in code; RLS is enabled so the public anon key can read nothing but your own profile.

-- ───────────── profiles (identity + role) ─────────────
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text,
  wallet_address text,
  created_at timestamptz default now()
);
alter table public.profiles add column if not exists role text not null default 'borrower';
alter table public.profiles add column if not exists email text;
alter table public.profiles add column if not exists party_id text;            -- bytes32 id used on-chain
alter table public.profiles add column if not exists credential jsonb;          -- signed identity credential
alter table public.profiles add column if not exists credential_tx text;
alter table public.profiles add column if not exists onchain_registered boolean not null default false;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('borrower','lender','admin','auditor'));

alter table public.profiles enable row level security;
drop policy if exists "own profile read" on public.profiles;
drop policy if exists "own profile update" on public.profiles;
create policy "own profile read" on public.profiles for select using (auth.uid() = id);

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := coalesce(new.raw_user_meta_data->>'role', 'borrower');
begin
  if r not in ('borrower','lender') then r := 'borrower'; end if;  -- admin/auditor are granted, never self-chosen
  insert into public.profiles (id, full_name, email, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'), new.email, r)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- backfill email for users created before this column existed
update public.profiles p set email = u.email from auth.users u where u.id = p.id and p.email is null;
insert into public.profiles (id, full_name, email)
  select u.id, u.raw_user_meta_data->>'full_name', u.email from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id);

-- ───────────── loan products (managed by admin) ─────────────
create table if not exists public.loan_products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  min_amount numeric not null default 10000,
  max_amount numeric not null default 500000,
  max_tenure int not null default 60,
  base_rate_bps int not null default 1200,
  active boolean not null default true,
  created_at timestamptz default now()
);
alter table public.loan_products enable row level security;

insert into public.loan_products (name, description, min_amount, max_amount, max_tenure, base_rate_bps)
select * from (values
  ('Student Starter', 'Small loans for course fees, laptops and certifications.', 10000, 150000, 36, 1050),
  ('Micro-Enterprise', 'Working capital for small shops and self-employed people.', 25000, 500000, 48, 1300),
  ('Personal Flex', 'General-purpose personal loan with flexible tenure.', 15000, 300000, 60, 1400)
) v(name, description, min_amount, max_amount, max_tenure, base_rate_bps)
where not exists (select 1 from public.loan_products);

-- ───────────── loans ─────────────
create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  ref text unique not null default ('TL-' || upper(substr(md5(random()::text), 1, 6))),
  chain_loan_id bigint,
  borrower_id uuid not null references public.profiles on delete cascade,
  product_id uuid references public.loan_products,
  amount numeric not null,
  tenure_months int not null,
  purpose text,
  applicant jsonb not null,          -- synthetic financial inputs
  risk jsonb,                        -- model output + explanation
  status text not null default 'submitted'
    check (status in ('submitted','assessed','approved','rejected','disbursed','closed')),
  lender_id uuid references public.profiles,
  decision_reason text,
  rate_bps int,
  total_due numeric,
  repaid numeric not null default 0,
  agreement_cid text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists loans_borrower_idx on public.loans (borrower_id);
alter table public.loans enable row level security;

-- ───────────── hash-linked, append-only event ledger ─────────────
create table if not exists public.ledger_events (
  id bigserial primary key,
  loan_id uuid not null references public.loans on delete cascade,
  seq int not null,
  kind text not null,
  actor_id uuid,
  actor_role text,
  payload jsonb not null,
  prev_hash text not null,
  hash text not null,
  tx_hash text,
  onchain_status text not null default 'pending' check (onchain_status in ('pending','sending','confirmed','failed')),
  onchain_error text,
  tamper_backup jsonb,               -- only set by the tamper-detection demo, so it can be restored
  created_at timestamptz default now(),
  unique (loan_id, seq)
);
alter table public.ledger_events enable row level security;

-- ───────────── documents on IPFS ─────────────
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid references public.loans on delete cascade,
  owner_id uuid references public.profiles on delete set null,
  kind text not null check (kind in ('agreement','supporting')),
  name text not null,
  cid text not null,
  sha256 text not null,
  size bigint,
  mime text,
  created_at timestamptz default now()
);
alter table public.documents enable row level security;

-- ───────────── smart-contract call log (successful AND reverted attempts) ─────────────
create table if not exists public.contract_calls (
  id bigserial primary key,
  loan_id uuid references public.loans on delete cascade,
  actor_id uuid,
  action text not null,
  args jsonb,
  status text not null check (status in ('success','reverted')),
  error text,
  tx_hash text,
  created_at timestamptz default now()
);
alter table public.contract_calls enable row level security;

-- the template's generic table is no longer used
drop table if exists public.records;
