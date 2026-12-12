ALTER TABLE recipe_lines
  ADD COLUMN portion_rule jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(portion_rule) = 'object');
