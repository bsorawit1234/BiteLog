-- BiteLog ownership and RLS tests (Task 4).
-- Run with: npm run db:test   (supabase test db)
--
-- Proves: unauthenticated sessions cannot access diary data, owner B can
-- neither read nor mutate owner A's rows, and cross-owner day/food
-- references are rejected even when the insert supplies valid foreign IDs.
--
-- Self-contained: creates disposable users directly in auth.users (which
-- also exercises the on_auth_user_created defaults trigger) and switches
-- identity by setting the JWT claims GUC, exactly as PostgREST/GoTrue do.

begin;

create extension if not exists pgtap with schema extensions;

create extension if not exists pgcrypto with schema extensions;

-- pgTAP lives in the extensions schema; temp objects stay implicitly first.
set local search_path = public, extensions;

select plan(18);

-- Two disposable test users.
create temp table bitelog_users on commit drop as
select
  gen_random_uuid() as uid,
  'alice@bitelog.test' as email
union all
select
  gen_random_uuid(),
  'bob@bitelog.test';

grant select on table bitelog_users to authenticated;

grant select on table bitelog_users to anon;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select
  uid,
  '00000000-0000-0000-0000-000000000000',
  'authenticated',
  'authenticated',
  email,
  extensions.crypt('test-password-123', extensions.gen_salt('bf')),
  now(),
  '{"provider":"email","providers":["email"]}'::jsonb,
  '{}'::jsonb,
  now(),
  now()
from
  bitelog_users;

-- Identity switch helper: mirrors what GoTrue-issued JWTs produce.
create function pg_temp.authenticate_as (p_email text)
  returns void
  language plpgsql
  as $$
begin
  perform
    set_config('request.jwt.claims', jsonb_build_object('sub', (
        select
          uid::text
        from bitelog_users
        where
          email = p_email), 'role', 'authenticated', 'email', p_email)::text, TRUE);
  execute 'set local role authenticated';
end;
$$;

select pg_temp.authenticate_as('alice@bitelog.test');

select is(
  (select count(*) from public.nutrition_settings),
  1::bigint,
  'first use creates exactly one settings row for the owner'
);

select is(
  (select count(*) from public.target_profiles),
  2::bigint,
  'first use creates one target profile per day type'
);

select is(
  (select kcal_target from public.target_profiles where day_type = 'training'),
  2250::numeric,
  'training profile starts at 2250 kcal'
);

select is(
  (select kcal_target from public.target_profiles where day_type = 'rest'),
  2049::numeric,
  'rest profile starts at 2049 kcal'
);

-- The owner edits their settings, then provisioning runs again (the same
-- idempotent statement the trigger uses). Edits must survive.
update public.nutrition_settings
set estimated_bmr_kcal = 1750;

insert into public.nutrition_settings (owner_id, estimated_bmr_kcal, baseline_steps)
  values (auth.uid(), 1800, 4000)
on conflict (owner_id) do
  nothing;

select is(
  (select estimated_bmr_kcal from public.nutrition_settings),
  1750::numeric,
  're-provisioning never overwrites user edits'
);

-- Alice builds a food, two days and an entry, and captures IDs for the
-- cross-owner tests (Bob cannot read them through RLS later).
insert into public.foods (owner_id, name, weight_state, basis_amount, basis_unit, kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis, source)
  values (auth.uid(), 'Cooked white rice', 'cooked', 100, 'g', 130, 2.5, 28.5, 0.5, 'Test fixture');

insert into public.diary_days (owner_id, day, day_type, kcal_target, protein_target_g, carbs_target_g, fat_target_g, reference_tdee_kcal, target_snapshot_at)
  values (auth.uid(), '2026-12-13', 'training', 2250, 153, 287, 53, 2250, now()),
    (auth.uid(), '2026-12-20', 'rest', 2049, 153, 240, 53, 2049, now());

insert into public.diary_entries (owner_id, day, meal_category, food_id, name, weight_state, basis_amount, basis_unit, kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis, source, quantity_amount, quantity_unit, kcal_total, protein_g_total, carbs_g_total, fat_g_total)
  values (auth.uid(), '2026-12-13', 'Lunch', (
      select id
      from public.foods
      where name = 'Cooked white rice'), 'Cooked white rice', 'cooked', 100, 'g', 130, 2.5, 28.5, 0.5, 'Test fixture', 200, 'g', 260, 5, 57, 1);

create temp table bitelog_test_ids on commit drop as
select
  (select id from public.foods where name = 'Cooked white rice') as alice_food_id,
  (select uid from bitelog_users where email = 'alice@bitelog.test') as alice_uid,
  (select uid from bitelog_users where email = 'bob@bitelog.test') as bob_uid;

select is(
  (select count(*) from public.diary_entries),
  1::bigint,
  'the owner sees their own diary entry'
);

-- Unauthenticated sessions cannot access diary data.
set local role anon;

select is(
  (select count(*) from public.diary_entries),
  0::bigint,
  'an unauthenticated session cannot read diary entries'
);

select is(
  (select count(*) from public.foods),
  0::bigint,
  'an unauthenticated session cannot read foods'
);

-- Owner B cannot read or mutate owner A's rows.
select pg_temp.authenticate_as('bob@bitelog.test');

select is(
  (select count(*) from public.diary_entries),
  0::bigint,
  'owner B cannot read owner A entries'
);

-- Data-modifying statements cannot run inside pgTAP's scalar subqueries, so
-- capture affected-row counts in a probe table instead.
create temp table bitelog_probe (
  label text primary key,
  n integer
) on commit drop;

do $$
declare
  cnt integer;
begin
  update public.diary_entries
  set kcal_total = 1;
  get diagnostics cnt = row_count;
  insert into bitelog_probe
    values ('bob-update', cnt);
  delete from public.diary_entries;
  get diagnostics cnt = row_count;
  insert into bitelog_probe
    values ('bob-delete', cnt);
end;
$$;

select is(
  (select n from bitelog_probe where label = 'bob-update'),
  0,
  'owner B cannot mutate owner A entries'
);

select is(
  (select n from bitelog_probe where label = 'bob-delete'),
  0,
  'owner B cannot delete owner A entries'
);

select throws_ok(
  format(
    $fmt$ insert into public.diary_days (owner_id, day) values (%L, '2026-12-21') $fmt$,
    (select alice_uid from bitelog_test_ids)
  ),
  '42501',
  NULL,
  'owner B cannot insert rows owned by owner A'
);

-- Cross-owner references are rejected even with valid foreign IDs.
-- Bob owns 2026-12-13 as well; only the food reference crosses owners.
insert into public.diary_days (owner_id, day, day_type, kcal_target, protein_target_g, carbs_target_g, fat_target_g, reference_tdee_kcal, target_snapshot_at)
  values (auth.uid(), '2026-12-13', 'rest', 2049, 153, 240, 53, 2049, now());

select throws_ok(
  format(
    $fmt$ insert into public.diary_entries (owner_id, day, meal_category, food_id, name, basis_amount, basis_unit, kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis, source, quantity_amount, quantity_unit, kcal_total, protein_g_total, carbs_g_total, fat_g_total)
          values (auth.uid(), '2026-12-13', 'Lunch', %L, 'Rice', 100, 'g', 130, 2.5, 28.5, 0.5, 'Test', 200, 'g', 260, 5, 57, 1) $fmt$,
    (select alice_food_id from bitelog_test_ids)
  ),
  '23503',
  NULL,
  'cross-owner food reference rejected even with a valid food id'
);

select throws_ok(
  $fmt$ insert into public.diary_entries (owner_id, day, meal_category, name, basis_amount, basis_unit, kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis, source, quantity_amount, quantity_unit, kcal_total, protein_g_total, carbs_g_total, fat_g_total)
        values (auth.uid(), '2026-12-20', 'Dinner', 'Rice', 100, 'g', 130, 2.5, 28.5, 0.5, 'Test', 200, 'g', 260, 5, 57, 1) $fmt$,
  '23503',
  NULL,
  'entry cannot point at another owner''s diary day even though that day exists'
);

select throws_ok(
  $fmt$ insert into public.diary_entries (owner_id, day, meal_category, name, basis_amount, basis_unit, kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis, source, quantity_amount, quantity_unit, kcal_total, protein_g_total, carbs_g_total, fat_g_total)
        values (auth.uid(), '2026-12-25', 'Dinner', 'Rice', 100, 'g', 130, 2.5, 28.5, 0.5, 'Test', 200, 'g', 260, 5, 57, 1) $fmt$,
  '23503',
  NULL,
  'entry requires an existing day row for the same owner'
);

-- Database-level checks for the domain constraints.
select throws_ok(
  $fmt$ insert into public.diary_entries (owner_id, day, meal_category, name, basis_amount, basis_unit, kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis, source, quantity_amount, quantity_unit, kcal_total, protein_g_total, carbs_g_total, fat_g_total)
        values (auth.uid(), '2026-12-13', 'Snack', 'Rice', 100, 'g', 130, 2.5, 28.5, 0.5, 'Test', 0, 'g', 0, 0, 0, 0) $fmt$,
  '23514',
  NULL,
  'quantities must be positive'
);

select throws_ok(
  $fmt$ insert into public.diary_entries (owner_id, day, meal_category, name, basis_amount, basis_unit, kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis, source, quantity_amount, quantity_unit, kcal_total, protein_g_total, carbs_g_total, fat_g_total)
        values (auth.uid(), '2026-12-13', 'Snack', 'Rice', 100, 'g', 130, 2.5, 28.5, 0.5, 'Test', 100, 'g', -5, 0, 0, 0) $fmt$,
  '23514',
  NULL,
  'nutrient totals cannot be negative'
);

select throws_ok(
  $fmt$ insert into public.diary_entries (owner_id, day, meal_category, name, basis_amount, basis_unit, kcal_per_basis, protein_g_per_basis, carbs_g_per_basis, fat_g_per_basis, source, quantity_amount, quantity_unit, kcal_total, protein_g_total, carbs_g_total, fat_g_total)
        values (auth.uid(), '2026-12-13', 'Snack', 'Rice', 100, 'ounce', 130, 2.5, 28.5, 0.5, 'Test', 100, 'ounce', 130, 2.5, 28.5, 0.5) $fmt$,
  '22P02',
  NULL,
  'units outside the allowed enum are rejected'
);

select *
from finish ();

rollback;
