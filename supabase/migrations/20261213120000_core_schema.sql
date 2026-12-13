-- BiteLog core schema (Phase 1)
--
-- Personal tables are owner-scoped: every row carries owner_id referencing
-- auth.users, RLS restricts all access to the owner, and diary entries point
-- at their owner's day and their owner's food reference through
-- owner-qualified composite foreign keys, so a cross-owner reference is
-- rejected even when the supplied foreign ID is valid.

-- Enumerations shared with the TypeScript domain contracts.
create type public.day_type as enum ('training', 'rest');

create type public.weight_state as enum ('raw', 'cooked', 'not-applicable');

create type public.quantity_unit as enum ('g', 'piece', 'serving');

create type public.meal_category as enum ('Breakfast', 'Lunch', 'Dinner', 'Snack');

-- Editable target profile per day type. Targets and reference values are
-- independently editable; days snapshot from here when a day type is applied.
create table public.target_profiles (
  owner_id uuid not null references auth.users (id) on delete cascade,
  day_type public.day_type not null,
  kcal_target numeric not null check (kcal_target >= 0),
  protein_target_g numeric not null check (protein_target_g >= 0),
  carbs_target_g numeric not null check (carbs_target_g >= 0),
  fat_target_g numeric not null check (fat_target_g >= 0),
  reference_tdee_kcal numeric not null check (reference_tdee_kcal >= 0),
  updated_at timestamptz not null default now(),
  primary key (owner_id, day_type)
);

-- Reference values: estimated BMR and baseline steps.
create table public.nutrition_settings (
  owner_id uuid primary key references auth.users (id) on delete cascade,
  estimated_bmr_kcal numeric not null default 1800 check (estimated_bmr_kcal >= 0),
  baseline_steps integer not null default 4000 check (baseline_steps >= 0),
  updated_at timestamptz not null default now()
);

-- Personal food library. Basis nutrients describe basis_amount/basis_unit;
-- weight conversions exist only when the owner recorded them.
create table public.foods (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  brand text,
  aliases text[] not null default '{}',
  weight_state public.weight_state not null default 'not-applicable',
  preparation text,
  basis_amount numeric not null check (basis_amount > 0),
  basis_unit public.quantity_unit not null,
  grams_per_serving numeric check (grams_per_serving > 0),
  grams_per_piece numeric check (grams_per_piece > 0),
  kcal_per_basis numeric not null check (kcal_per_basis >= 0),
  protein_g_per_basis numeric not null check (protein_g_per_basis >= 0),
  carbs_g_per_basis numeric not null check (carbs_g_per_basis >= 0),
  fat_g_per_basis numeric not null check (fat_g_per_basis >= 0),
  source text not null check (char_length(trim(source)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Enables the owner-qualified foreign key from diary_entries.
  unique (owner_id, id)
);

-- One row per owner per Bangkok-local date. day_type and the target columns
-- are the snapshot applied when the owner selects/reselects a day type;
-- profile edits never rewrite existing snapshots.
create table public.diary_days (
  owner_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  day_type public.day_type,
  kcal_target numeric check (kcal_target >= 0),
  protein_target_g numeric check (protein_target_g >= 0),
  carbs_target_g numeric check (carbs_target_g >= 0),
  fat_target_g numeric check (fat_target_g >= 0),
  reference_tdee_kcal numeric check (reference_tdee_kcal >= 0),
  target_snapshot_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (owner_id, day)
);

-- Confirmed diary entries. name/basis/source/nutrients-per-basis are stored
-- snapshots: editing the foods catalog never changes historical totals, and a
-- quantity-only edit rescales the stored basis.
create table public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,
  day date not null,
  meal_category public.meal_category not null default 'Snack',
  food_id uuid,
  name text not null check (char_length(trim(name)) > 0),
  brand text,
  weight_state public.weight_state,
  basis_amount numeric not null check (basis_amount > 0),
  basis_unit public.quantity_unit not null,
  kcal_per_basis numeric not null check (kcal_per_basis >= 0),
  protein_g_per_basis numeric not null check (protein_g_per_basis >= 0),
  carbs_g_per_basis numeric not null check (carbs_g_per_basis >= 0),
  fat_g_per_basis numeric not null check (fat_g_per_basis >= 0),
  source text not null check (char_length(trim(source)) > 0),
  quantity_amount numeric not null check (quantity_amount > 0),
  quantity_unit public.quantity_unit not null,
  kcal_total numeric not null check (kcal_total >= 0),
  protein_g_total numeric not null check (protein_g_total >= 0),
  carbs_g_total numeric not null check (carbs_g_total >= 0),
  fat_g_total numeric not null check (fat_g_total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, id),
  -- Owner-qualified references: an entry can only point at its own owner's
  -- day and its own owner's food reference.
  foreign key (owner_id, day) references public.diary_days (owner_id, day) on delete cascade,
  foreign key (owner_id, food_id) references public.foods (owner_id, id) on delete set null
);

create index diary_entries_owner_day_idx on public.diary_entries (owner_id, day);

create index foods_owner_name_idx on public.foods (owner_id, name);

-- Keep updated_at current.
create or replace function public.set_updated_at ()
  returns trigger
  language plpgsql
  as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger target_profiles_set_updated_at
  before update on public.target_profiles
  for each row
  execute function public.set_updated_at ();

create trigger nutrition_settings_set_updated_at
  before update on public.nutrition_settings
  for each row
  execute function public.set_updated_at ();

create trigger foods_set_updated_at
  before update on public.foods
  for each row
  execute function public.set_updated_at ();

create trigger diary_days_set_updated_at
  before update on public.diary_days
  for each row
  execute function public.set_updated_at ();

create trigger diary_entries_set_updated_at
  before update on public.diary_entries
  for each row
  execute function public.set_updated_at ();

-- Create default profiles and settings on first use. The trigger fires only
-- when an auth user is created, and the conflict guards make re-runs no-ops,
-- so later sign-ins never overwrite user edits.
create or replace function public.handle_new_user ()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  insert into public.target_profiles (owner_id, day_type, kcal_target, protein_target_g, carbs_target_g, fat_target_g, reference_tdee_kcal)
    values (new.id, 'training', 2250, 153, 287, 53, 2250),
      (new.id, 'rest', 2049, 153, 240, 53, 2049)
    on conflict (owner_id, day_type) do
    nothing;
  insert into public.nutrition_settings (owner_id, estimated_bmr_kcal, baseline_steps)
    values (new.id, 1800, 4000)
    on conflict (owner_id) do
      nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user ();

-- Row Level Security: every personal table is readable and writable only by
-- its owner, for all operations.
alter table public.target_profiles enable row level security;

alter table public.nutrition_settings enable row level security;

alter table public.foods enable row level security;

alter table public.diary_days enable row level security;

alter table public.diary_entries enable row level security;

create policy "owners access their own target profiles" on public.target_profiles
  for all to authenticated
    using (owner_id = auth.uid ())
    with check (owner_id = auth.uid ());

create policy "owners access their own nutrition settings" on public.nutrition_settings
  for all to authenticated
    using (owner_id = auth.uid ())
    with check (owner_id = auth.uid ());

create policy "owners access their own foods" on public.foods
  for all to authenticated
    using (owner_id = auth.uid ())
    with check (owner_id = auth.uid ());

create policy "owners access their own diary days" on public.diary_days
  for all to authenticated
    using (owner_id = auth.uid ())
    with check (owner_id = auth.uid ());

create policy "owners access their own diary entries" on public.diary_entries
  for all to authenticated
    using (owner_id = auth.uid ())
    with check (owner_id = auth.uid ());

-- Explicit grants for the signed-in role (matches cloud defaults; anon keeps
-- no access to personal tables beyond RLS-filtered empty results).
grant usage on schema public to authenticated;

grant select, insert, update, delete on public.target_profiles, public.nutrition_settings, public.foods, public.diary_days, public.diary_entries to authenticated;
