// Explicit maintenance task. Uses configured services and preserves item identity/prices/photos.
const fs=require('fs'),path=require('path'),ts=require('typescript'),Module=require('module');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
if(!process.argv.includes('--apply'))throw Error('Use --apply to refresh saved market research.');
(async()=>{
 const {pool}=await import('../lib/storage.mjs');
 const original=Module._load;Module._load=function(id,parent,main){if(id==='./db')return {db:pool};return original.call(this,id,parent,main);};
 const {enrichItem}=require('../lib/enrichment.ts');
 const {reviewMarketPhotos}=require('../lib/photo-market-review.ts');
 const stamp=new Date().toISOString().replace(/[:.]/g,'-'),folder=path.resolve('.market-audits');fs.mkdirSync(folder,{recursive:true});
 const log=path.join(folder,stamp+'.jsonl'),token='manual-audit-'+stamp;
 try{
  const rows=(await pool.query("SELECT id,part_number,name,vehicle,category,status,estimates,sources FROM parts_app.items ORDER BY CASE WHEN part_number='8U0941005C' THEN 0 ELSE 1 END,created_at")).rows;
  fs.writeFileSync(path.join(folder,stamp+'-before.json'),JSON.stringify(rows,null,2));
  await pool.query("INSERT INTO parts_app.lookup_cache(normalized,data,expires) VALUES('parts:background-enrichment-lease',$1,now()+interval '3 hours') ON CONFLICT(normalized) DO UPDATE SET data=excluded.data,expires=excluded.expires",[JSON.stringify({token})]);
  console.log(JSON.stringify({total:rows.length,backup:path.join(folder,stamp+'-before.json')}));
  let done=0;
  for(const row of rows){
   const current=(await pool.query('SELECT estimates FROM parts_app.items WHERE id=$1',[row.id])).rows[0];
   if(current?.estimates?._scan_fitment==='pending'){console.log(JSON.stringify({skipped:row.id,reason:'identity_pending'}));continue;}
   const estimates={...current.estimates};
   if(process.argv.includes('--photos')){
    const photos=(await pool.query('SELECT bytes FROM parts_app.photos WHERE item_id=$1 ORDER BY created_at LIMIT 3',[row.id])).rows.map(p=>p.bytes);
    try{const review=await reviewMarketPhotos(row,photos);if(review)estimates._photo_review=review;}catch(e){estimates._photo_review={status:'failed',updated_at:new Date().toISOString(),caution:e.message};}
    console.log(JSON.stringify({photoReviewed:row.part_number,status:estimates._photo_review?.status,consistent:estimates._photo_review?.matches_known_part}));
   }
   for(const key of ['EU_new','EU_used','BIH_new','BIH_used'])delete estimates[key];
   estimates._comparables={...(estimates._comparables||{}),offers:[]};
   estimates._enrichment={...(estimates._enrichment||{}),offers:[],status:'pending',updated_at:new Date().toISOString(),price_policy:'direct-listing-v1'};
   const changed=await pool.query('UPDATE parts_app.items SET estimates=$2::jsonb WHERE id=$1 AND estimates=$3::jsonb AND part_number=$4 RETURNING id',[row.id,JSON.stringify(estimates),JSON.stringify(current.estimates),row.part_number]);
   if(!changed.rows.length){console.log(JSON.stringify({skipped:row.id,reason:'changed'}));continue;}
   await enrichItem(row.id,true);
   const saved=(await pool.query("SELECT estimates->'_enrichment' meta,estimates->'_comparables' comparables FROM parts_app.items WHERE id=$1",[row.id])).rows[0];
   const result={done:++done,total:rows.length,id:row.id,number:row.part_number,status:saved.meta?.status,reason:saved.meta?.reason,offers:saved.meta?.offers?.length||0,similar:saved.comparables?.offers?.length||0,unverified:(saved.meta?.unverified_offers?.length||0)+(saved.comparables?.unverified_offers?.length||0),images:saved.meta?.images?.length||0,photo_review:estimates._photo_review};
   fs.appendFileSync(log,JSON.stringify(result)+'\n');console.log(JSON.stringify(result));
  }
  console.log(JSON.stringify({finished:true,done,total:rows.length,log}));
 }finally{await pool.query("DELETE FROM parts_app.lookup_cache WHERE normalized='parts:background-enrichment-lease' AND data->>'token'=$1",[token]);await pool.end();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
