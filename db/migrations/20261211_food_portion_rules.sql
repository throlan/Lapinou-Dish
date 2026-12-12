ALTER TABLE foods
  ADD COLUMN portion_rules jsonb NOT NULL DEFAULT '{}'::jsonb
  CHECK (jsonb_typeof(portion_rules) = 'object');
