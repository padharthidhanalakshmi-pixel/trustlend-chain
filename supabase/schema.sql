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
declare r text := 'borrower';  -- everyone signs up as a customer; lender/admin/auditor are granted by an admin
begin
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

-- ───────────── customer app: KYC, credit line, payments ─────────────
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists city text;
alter table public.profiles add column if not exists kyc_status text not null default 'none';
alter table public.profiles drop constraint if exists profiles_kyc_status_check;
alter table public.profiles add constraint profiles_kyc_status_check check (kyc_status in ('none','pending','verified','rejected'));
alter table public.profiles add column if not exists kyc jsonb;              -- submitted (synthetic) KYC details + review
alter table public.profiles add column if not exists finance jsonb;          -- self-declared synthetic financial profile
alter table public.profiles add column if not exists credit_limit numeric;   -- set by the AI model on KYC approval
alter table public.profiles add column if not exists credit_score int;
alter table public.profiles add column if not exists pin_hash text;          -- payment PIN (HMAC, never plain)

alter table public.loans add column if not exists disbursed_at timestamptz;

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  ref text unique not null default ('TXN' || upper(substr(md5(random()::text), 1, 10))),
  user_id uuid not null references public.profiles on delete cascade,
  loan_id uuid references public.loans on delete cascade,
  kind text not null check (kind in ('emi','prepay','topup','disbursal','payout')),
  direction text not null check (direction in ('in','out')),   -- in = money to the user, out = paid by the user
  amount numeric not null check (amount > 0),
  method text not null default 'wallet',                       -- upi | card | netbanking | wallet
  method_detail text,
  status text not null default 'success' check (status in ('success','failed')),
  tx_hash text,
  created_at timestamptz default now()
);
create index if not exists payments_user_idx on public.payments (user_id, created_at desc);
alter table public.payments enable row level security;

-- ───────────── credit policy (limit ladder), short tenures, QR payments ─────────────
create table if not exists public.credit_policy (
  id int primary key default 1 check (id = 1),
  ladder int[] not null default '{5000,10000,20000,35000,50000,75000,100000,150000}',
  updated_by uuid references public.profiles on delete set null,
  updated_at timestamptz default now()
);
insert into public.credit_policy (id) values (1) on conflict (id) do nothing;
alter table public.credit_policy enable row level security;

alter table public.profiles add column if not exists limit_tier int not null default 0;
alter table public.loans add column if not exists tenure_days int;          -- set for 7 / 15-day loans
alter table public.loans add column if not exists limit_reviewed boolean not null default false;

-- one person, one account: the same demo ID or mobile cannot verify a second account
alter table public.profiles add column if not exists kyc_id_hash text;
alter table public.profiles add column if not exists phone_hash text;
create unique index if not exists profiles_kyc_id_hash_key on public.profiles (kyc_id_hash) where kyc_id_hash is not null;
create unique index if not exists profiles_phone_hash_key on public.profiles (phone_hash) where phone_hash is not null;

update public.loan_products set min_amount = 1000 where min_amount > 1000;

create table if not exists public.payment_intents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  loan_id uuid references public.loans on delete cascade,
  kind text not null check (kind in ('emi','prepay','topup')),
  amount numeric not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending','processing','paid','failed','expired')),
  error text,
  payment_id uuid references public.payments on delete set null,
  expires_at timestamptz not null default now() + interval '5 minutes',
  created_at timestamptz default now()
);
alter table public.payment_intents enable row level security;
alter table public.payment_intents add column if not exists attempts int not null default 0;  -- wrong PINs on the phone
alter table public.documents drop constraint if exists documents_kind_check;
alter table public.documents add constraint documents_kind_check check (kind in ('agreement','supporting','kyc'));

-- ───────────── in-app notifications (bell in the header) ─────────────
create table if not exists public.notifications (
  id bigserial primary key,
  user_id uuid not null references public.profiles on delete cascade,
  kind text not null default 'info',          -- loan | payment | kyc | limit | info
  title text not null,
  body text,
  href text,
  read_at timestamptz,
  created_at timestamptz default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;

-- ───────────── admin: block / unblock accounts ─────────────
alter table public.profiles add column if not exists blocked boolean not null default false;
alter table public.profiles add column if not exists blocked_reason text;
alter table public.profiles add column if not exists blocked_at timestamptz;

-- ───────────── EMI reminder emails already sent (one per instalment per threshold) ─────────────
create table if not exists public.reminders_sent (
  loan_id uuid not null references public.loans on delete cascade,
  installment int not null,
  threshold text not null,          -- '10d' | '5d' | '2d' | '1d' | '1h' | 'overdue'
  sent_at timestamptz default now(),
  primary key (loan_id, installment, threshold)
);
alter table public.reminders_sent enable row level security;

-- ===== DigiLocker (demo) =====
-- The issuer's own copy of each user's sample ID PDF. KYC via "DigiLocker" compares the PDF the user uploads
-- (the one emailed at signup) with this copy. Server-only: RLS on, no policies.
create table if not exists public.locker_ids (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  doc_number text not null unique,
  full_name text not null,
  dob date not null,
  sha256 text not null,
  seal text not null,
  pdf text not null,               -- base64 of the exact PDF bytes that were emailed
  issued_at timestamptz not null default now(),
  emailed_at timestamptz
);
alter table public.locker_ids enable row level security;

-- DigiLocker (demo) records also carry the synthetic "credit bureau" profile linked to the demo ID:
-- KYC fills name, mobile, city and finances from here and the customer cannot edit them.
alter table public.locker_ids add column if not exists phone text;
alter table public.locker_ids add column if not exists city text;
alter table public.locker_ids add column if not exists finance jsonb;
-- KYC flow: the customer must fetch their record (ID + name + DOB + city as on the card) and, for the
-- DigiLocker path, grant consent on the DigiLocker (demo) page.
alter table public.locker_ids add column if not exists fetched_at timestamptz;
alter table public.locker_ids add column if not exists consented_at timestamptz;

-- Attack simulation (admin only): when an admin plays an insider who deletes a document record and uploads their
-- own file, the original is kept here so it can be restored. The blockchain copy is never touched.
alter table public.documents add column if not exists tamper_backup jsonb;
alter table public.documents add column if not exists tampered_at timestamptz;
