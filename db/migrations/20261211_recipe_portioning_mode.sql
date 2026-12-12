ALTER TABLE recipes ADD COLUMN portioning_mode text GENERATED ALWAYS AS (
  CASE
    WHEN separate_starch AND serving_weights ? 'vegetables' AND serving_weights ? 'starch' THEN 'three'
    WHEN separate_starch AND serving_weights ? 'starch' THEN 'separate'
    WHEN separate_starch AND serving_weights ? 'main' THEN 'whole'
    WHEN yield_unit_id IN ('piece', 'slice') OR output_units ? 'piece' OR output_units ? 'slice' THEN 'piece'
    WHEN yield_unit_id IN ('g', 'kg', 'ml', 'l') THEN 'whole'
    ELSE 'ambiguous'
  END
) STORED;
