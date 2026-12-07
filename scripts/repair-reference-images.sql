-- Archive known generic/broken references. Uploaded photos and prices are untouched.
WITH reviewed AS (
 SELECT id,
  COALESCE(jsonb_agg(image) FILTER (WHERE image #>> '{}' ~* '(page[-_]header|banner|placeholder|no[-_]image|favicon|logo|/undefined([/?]|$)|/null([/?]|$))'),'[]'::jsonb) AS rejected,
  COALESCE(jsonb_agg(image) FILTER (WHERE image #>> '{}' !~* '(page[-_]header|banner|placeholder|no[-_]image|favicon|logo|/undefined([/?]|$)|/null([/?]|$))'),'[]'::jsonb) AS retained
 FROM parts_app.items CROSS JOIN LATERAL jsonb_array_elements(COALESCE(estimates->'_enrichment'->'images','[]'::jsonb)) image
 GROUP BY id
)
UPDATE parts_app.items i SET estimates=jsonb_set(
 i.estimates || jsonb_build_object('_reference_image_archive',COALESCE(i.estimates->'_reference_image_archive','[]'::jsonb)||r.rejected),
 '{_enrichment}',(i.estimates->'_enrichment')||jsonb_build_object('images',r.retained,'missing_images',jsonb_array_length(r.retained)=0,'status',CASE WHEN jsonb_array_length(r.retained)=0 THEN 'partial' ELSE COALESCE(i.estimates->'_enrichment'->>'status','partial') END))
FROM reviewed r WHERE i.id=r.id AND jsonb_array_length(r.rejected)>0
RETURNING i.part_number,jsonb_array_length(r.rejected) AS removed;
