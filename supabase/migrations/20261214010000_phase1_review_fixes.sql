-- BiteLog Phase 1 review fixes (additive migration)
--
-- 1. Fix composite diary_entries -> foods FK with ON DELETE SET NULL (food_id)
--    so deleting a food clears only food_id while preserving owner_id and the
--    historical entry snapshot.
-- 2. Record entry_kind ('food' | 'manual') and snapshot grams_per_serving /
--    grams_per_piece on diary_entries so deleted-food entries keep the
--    quantity editor and unit conversions survive unit round-trips and catalog
--    edits.
-- 3. Require complete target snapshots on persisted diary_days rows (absence
--    of a row represents an unset day).
-- 4. Add atomic, owner-scoped patch_user_settings RPC that validates all
--    submitted fields before writing and updates only keys present in each
--    patch so concurrent disjoint edits are preserved.

create type public.entry_origin as enum ('food', 'manual');

-- 1 & 2: diary_entries FK fix, entry_kind, and unit conversion snapshots.
alter table public.diary_entries
  add column entry_kind public.entry_origin not null default 'manual',
  add column grams_per_serving numeric check (grams_per_serving > 0),
  add column grams_per_piece numeric check (grams_per_piece > 0);

update public.diary_entries
set entry_kind = 'food'
where food_id is not null;

alter table public.diary_entries
  add constraint diary_entries_food_id_requires_food_kind
    check (food_id is null or entry_kind = 'food'),
  drop constraint diary_entries_owner_id_food_id_fkey,
  add constraint diary_entries_owner_id_food_id_fkey
    foreign key (owner_id, food_id)
    references public.foods (owner_id, id)
    on delete set null (food_id);

-- 3: diary_days complete target snapshots.
-- Remove any legacy unset placeholder rows that have no entries before
-- tightening NOT NULL constraints.
delete from public.diary_days d
where (
    d.day_type is null
    or d.kcal_target is null
    or d.protein_target_g is null
    or d.carbs_target_g is null
    or d.fat_target_g is null
    or d.reference_tdee_kcal is null
    or d.target_snapshot_at is null
  )
  and not exists (
    select 1
    from public.diary_entries e
    where e.owner_id = d.owner_id
      and e.day = d.day
  );

alter table public.diary_days
  alter column day_type set not null,
  alter column kcal_target set not null,
  alter column protein_target_g set not null,
  alter column carbs_target_g set not null,
  alter column fat_target_g set not null,
  alter column reference_tdee_kcal set not null,
  alter column target_snapshot_at set not null;

-- 4: Atomic, owner-scoped settings patch RPC.
create or replace function public.patch_user_settings (
  p_training jsonb default '{}'::jsonb,
  p_rest jsonb default '{}'::jsonb,
  p_settings jsonb default '{}'::jsonb
)
  returns jsonb
  language plpgsql
  security invoker
  set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid ();
  v_training_patch jsonb := coalesce(p_training, '{}'::jsonb);
  v_rest_patch jsonb := coalesce(p_rest, '{}'::jsonb);
  v_settings_patch jsonb := coalesce(p_settings, '{}'::jsonb);
  v_patch jsonb;
  v_key text;
  v_val jsonb;
  v_num numeric;
  v_has_changes boolean := false;
  v_training public.target_profiles;
  v_rest public.target_profiles;
  v_settings public.nutrition_settings;
begin
  if v_uid is null then
    raise exception 'Not authenticated'
      using errcode = '42501';
  end if;

  if jsonb_typeof(v_training_patch) <> 'object'
    or jsonb_typeof(v_rest_patch) <> 'object'
    or jsonb_typeof(v_settings_patch) <> 'object'
  then
    raise exception 'Settings patches must be JSON objects'
      using errcode = '22023';
  end if;

  -- Validate every submitted target profile field before any write.
  foreach v_patch in array array[v_training_patch, v_rest_patch] loop
    for v_key, v_val in
      select key, value
      from jsonb_each(v_patch)
    loop
      if v_key not in ('kcal', 'proteinG', 'carbsG', 'fatG', 'referenceTdeeKcal') then
        raise exception 'Unknown target field: %', v_key
          using errcode = '22023';
      end if;
      if jsonb_typeof(v_val) <> 'number' then
        raise exception '% must be a non-negative number.', v_key
          using errcode = '22023';
      end if;
      v_num := (v_val #>> '{}')::numeric;
      if v_num < 0 then
        raise exception '% must be a non-negative number.', v_key
          using errcode = '22023';
      end if;
      v_has_changes := true;
    end loop;
  end loop;

  -- Validate every submitted reference settings field before any write.
  for v_key, v_val in
    select key, value
    from jsonb_each(v_settings_patch)
  loop
    if v_key not in ('estimatedBmrKcal', 'baselineSteps') then
      raise exception 'Unknown settings field: %', v_key
        using errcode = '22023';
    end if;
    if jsonb_typeof(v_val) <> 'number' then
      raise exception '% must be a non-negative %.',
        v_key,
        case when v_key = 'baselineSteps' then 'integer' else 'number' end
        using errcode = '22023';
    end if;
    v_num := (v_val #>> '{}')::numeric;
    if v_num < 0 then
      raise exception '% must be a non-negative %.',
        v_key,
        case when v_key = 'baselineSteps' then 'integer' else 'number' end
        using errcode = '22023';
    end if;
    if v_key = 'baselineSteps' and (v_num <> trunc(v_num) or v_num > 2147483647) then
      raise exception 'baselineSteps must be a non-negative integer.'
        using errcode = '22023';
    end if;
    v_has_changes := true;
  end loop;

  if not v_has_changes then
    raise exception 'Nothing to update.'
      using errcode = '22023';
  end if;

  if v_training_patch <> '{}'::jsonb then
    update public.target_profiles
    set
      kcal_target = case
        when v_training_patch ? 'kcal' then (v_training_patch ->> 'kcal')::numeric
        else kcal_target
      end,
      protein_target_g = case
        when v_training_patch ? 'proteinG' then (v_training_patch ->> 'proteinG')::numeric
        else protein_target_g
      end,
      carbs_target_g = case
        when v_training_patch ? 'carbsG' then (v_training_patch ->> 'carbsG')::numeric
        else carbs_target_g
      end,
      fat_target_g = case
        when v_training_patch ? 'fatG' then (v_training_patch ->> 'fatG')::numeric
        else fat_target_g
      end,
      reference_tdee_kcal = case
        when v_training_patch ? 'referenceTdeeKcal' then (v_training_patch ->> 'referenceTdeeKcal')::numeric
        else reference_tdee_kcal
      end
    where owner_id = v_uid
      and day_type = 'training'
    returning * into v_training;
    if not found then
      raise exception 'Training profile not found.'
        using errcode = 'P0002';
    end if;
  else
    select *
    into v_training
    from public.target_profiles
    where owner_id = v_uid
      and day_type = 'training';
    if not found then
      raise exception 'Training profile not found.'
        using errcode = 'P0002';
    end if;
  end if;

  if v_rest_patch <> '{}'::jsonb then
    update public.target_profiles
    set
      kcal_target = case
        when v_rest_patch ? 'kcal' then (v_rest_patch ->> 'kcal')::numeric
        else kcal_target
      end,
      protein_target_g = case
        when v_rest_patch ? 'proteinG' then (v_rest_patch ->> 'proteinG')::numeric
        else protein_target_g
      end,
      carbs_target_g = case
        when v_rest_patch ? 'carbsG' then (v_rest_patch ->> 'carbsG')::numeric
        else carbs_target_g
      end,
      fat_target_g = case
        when v_rest_patch ? 'fatG' then (v_rest_patch ->> 'fatG')::numeric
        else fat_target_g
      end,
      reference_tdee_kcal = case
        when v_rest_patch ? 'referenceTdeeKcal' then (v_rest_patch ->> 'referenceTdeeKcal')::numeric
        else reference_tdee_kcal
      end
    where owner_id = v_uid
      and day_type = 'rest'
    returning * into v_rest;
    if not found then
      raise exception 'Rest profile not found.'
        using errcode = 'P0002';
    end if;
  else
    select *
    into v_rest
    from public.target_profiles
    where owner_id = v_uid
      and day_type = 'rest';
    if not found then
      raise exception 'Rest profile not found.'
        using errcode = 'P0002';
    end if;
  end if;

  if v_settings_patch <> '{}'::jsonb then
    update public.nutrition_settings
    set
      estimated_bmr_kcal = case
        when v_settings_patch ? 'estimatedBmrKcal' then (v_settings_patch ->> 'estimatedBmrKcal')::numeric
        else estimated_bmr_kcal
      end,
      baseline_steps = case
        when v_settings_patch ? 'baselineSteps' then ((v_settings_patch ->> 'baselineSteps')::numeric)::integer
        else baseline_steps
      end
    where owner_id = v_uid
    returning * into v_settings;
    if not found then
      raise exception 'Settings not found.'
        using errcode = 'P0002';
    end if;
  else
    select *
    into v_settings
    from public.nutrition_settings
    where owner_id = v_uid;
    if not found then
      raise exception 'Settings not found.'
        using errcode = 'P0002';
    end if;
  end if;

  return jsonb_build_object(
    'training', to_jsonb(v_training),
    'rest', to_jsonb(v_rest),
    'settings', to_jsonb(v_settings)
  );
end;
$$;

revoke all on function public.patch_user_settings (jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.patch_user_settings (jsonb, jsonb, jsonb) to authenticated;
