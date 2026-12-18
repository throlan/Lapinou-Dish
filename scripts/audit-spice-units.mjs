// Explicitly read-only; outputs one JSON document for review, never changes recipes.
import pg from 'pg';
import {getDatabaseConnectionString} from '../src/db/connection.mjs';
import {spiceUnitPreview} from '../src/domain/spice-unit-preview.mjs';
if(process.argv.slice(2).some(a=>a!=='--preview'))throw new Error('Only --preview is supported; no writes.');
const connectionString=getDatabaseConnectionString();
if(!connectionString)throw new Error('Database connection missing');
const client=new pg.Client({connectionString});
try{
 await client.connect();await client.query('BEGIN READ ONLY');
 const {rows}=await client.query(`SELECT r.id AS "recipeId",r.name AS "recipeName",l.id AS "lineId",f.id AS "foodId",
 f.canonical_name AS "foodName",f.food_category AS "foodCategory",l.quantity::float8 AS quantity,l.unit_id AS "unitId",
 COALESCE((SELECT jsonb_object_agg(c.unit_id,jsonb_build_object('grams',c.grams_per_unit,'source',c.source_note))
 FROM food_unit_conversions c WHERE c.food_id=f.id AND c.unit_id IN ('tsp','tbsp')),'{}'::jsonb) AS conversions
 FROM recipe_lines l JOIN recipes r ON r.id=l.recipe_id JOIN foods f ON f.id=l.food_id
 WHERE r.parent_recipe_id IS NULL AND NOT r.choice_instance AND NOT r.recipe_archived AND l.unit_id IN ('g','kg')
 ORDER BY r.name,l.sort_order,l.id`);
 const lines=rows.map(spiceUnitPreview).filter(Boolean);
 const summary=Object.fromEntries(['proposal','keep-grams','missing-or-too-small'].map(k=>[k,lines.filter(l=>l.status===k).length]));
 await client.query('ROLLBACK');
 console.log(JSON.stringify({summary,lines},null,2));
}finally{await client.end();}
