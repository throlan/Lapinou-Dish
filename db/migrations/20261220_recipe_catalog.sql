ALTER TABLE households ADD COLUMN recipe_catalog_categories jsonb CHECK (recipe_catalog_categories IS NULL OR jsonb_typeof(recipe_catalog_categories)='array');
ALTER TABLE recipes ADD COLUMN catalog_classification jsonb CHECK (catalog_classification IS NULL OR jsonb_typeof(catalog_classification)='object');
