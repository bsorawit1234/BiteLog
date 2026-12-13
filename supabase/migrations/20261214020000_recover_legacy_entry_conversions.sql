-- Recover absolute conversion weights only from saved historical values.
-- A change to the current catalog must never change an old diary entry.
with scaled as (
  select
    e.*,
    coalesce(
      kcal_total / nullif(kcal_per_basis, 0),
      protein_g_total / nullif(protein_g_per_basis, 0),
      carbs_g_total / nullif(carbs_g_per_basis, 0),
      fat_g_total / nullif(fat_g_per_basis, 0)
    ) as factor
  from public.diary_entries e
  where entry_kind = 'food'
    and (basis_unit = 'g') <> (quantity_unit = 'g')
), recovered as (
  select
    e.id,
    case when e.basis_unit = 'g' then e.quantity_unit else e.basis_unit end as unit,
    case when e.basis_unit = 'g'
      then e.basis_amount * e.factor / e.quantity_amount
      else e.quantity_amount / (e.basis_amount * nullif(e.factor, 0))
    end as grams_per_unit
  from scaled e
  where e.factor > 0 and e.factor < 'Infinity'::numeric
    -- Permit calculation rounding, while rejecting conflicting snapshots and
    -- zero-nutrient snapshots with no ratio from which to recover a weight.
    and not exists (
      select 1
      from (values
        (e.kcal_total, e.kcal_per_basis),
        (e.protein_g_total, e.protein_g_per_basis),
        (e.carbs_g_total, e.carbs_g_per_basis),
        (e.fat_g_total, e.fat_g_per_basis)
      ) as nutrient(total, basis)
      where nutrient.total >= 'Infinity'::numeric
        or nutrient.basis >= 'Infinity'::numeric
        or abs(nutrient.total - nutrient.basis * e.factor)
          > greatest(nutrient.total, nutrient.basis * e.factor) * 0.000000001
    )
)
update public.diary_entries e
set
  grams_per_serving = coalesce(e.grams_per_serving,
    case when r.unit = 'serving' then r.grams_per_unit end),
  grams_per_piece = coalesce(e.grams_per_piece,
    case when r.unit = 'piece' then r.grams_per_unit end)
from recovered r
where e.id = r.id
  and r.grams_per_unit > 0 and r.grams_per_unit < 'Infinity'::numeric
  and ((r.unit = 'serving' and e.grams_per_serving is null)
    or (r.unit = 'piece' and e.grams_per_piece is null));
