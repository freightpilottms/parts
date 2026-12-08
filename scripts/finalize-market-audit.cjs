// Finish a completed audit: retry failed photo reads and retain previously verified images.
const fs=require('fs'),ts=require('typescript'),Module=require('module');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const backupPath=process.argv[2];
if(!backupPath||!process.argv.includes('--apply'))throw Error('Provide audit backup path and --apply.');
(async()=>{
 const {reviewMarketPhotos}=require('../lib/photo-market-review.ts');
 const {IMAGE_POLICY,referenceMatchesItem}=require('../lib/reference-images.ts');
 const before=JSON.parse(fs.readFileSync(backupPath,'utf8'));
 const logPath=backupPath.replace(/-before\.json$/,'.jsonl');
 const completed=fs.readFileSync(logPath,'utf8').trim().split('\n').map(line=>JSON.parse(line));
 if(new Set(completed.map(r=>r.id)).size!==before.length)throw Error('Audit is not finished; do not finalize.');
 const {pool}=await import('../lib/storage.mjs');
 const originalLoad=Module._load;Module._load=function(id,parent,main){if(id==='./db')return {db:pool};return originalLoad.call(this,id,parent,main);};
 const {searchComparableMarket}=require('../lib/comparable-market.ts');
 const report=[];
 try{
  for(const original of before){
   const item=(await pool.query('SELECT id,part_number,name,vehicle,category,estimates FROM parts_app.items WHERE id=$1',[original.id])).rows[0];
   if(!item||item.part_number!==original.part_number){report.push({id:original.id,skipped:'identity_changed'});continue;}
   const estimates=structuredClone(item.estimates),meta=estimates._enrichment||{};
   if(estimates._photo_review?.status==='failed'){
    const photos=(await pool.query('SELECT bytes FROM parts_app.photos WHERE item_id=$1 ORDER BY created_at LIMIT 3',[item.id])).rows.map(p=>p.bytes);
    try{const review=await reviewMarketPhotos(item,photos);if(review)estimates._photo_review=review;}catch(e){estimates._photo_review={...estimates._photo_review,caution:e.message};}
    if(estimates._photo_review?.status==='reviewed'){
     try{const comparison=await searchComparableMarket({...item,estimates});if(comparison)estimates._comparables=comparison;}catch(e){console.log(JSON.stringify({number:item.part_number,comparisonRetry:e.message}));}
    }
   }
   const old=original.estimates?._enrichment||{};
   const refs=[...(meta.image_policy===IMAGE_POLICY?meta.reference_images||[]:[]),...(old.image_policy===IMAGE_POLICY?old.reference_images||[]:[])].filter((r,i,all)=>referenceMatchesItem(r,item)&&all.findIndex(x=>x.url===r.url)===i).slice(0,3);
   const restored=Math.max(0,refs.length-(meta.reference_images?.length||0));
   if(refs.length){estimates._enrichment={...meta,image_policy:IMAGE_POLICY,reference_images:refs,images:refs.map(r=>r.url),missing_images:false,...(meta.status==='partial'&&((meta.offers?.length||0)+(estimates._comparables?.offers?.length||0)>0)?{status:'complete'}:{})};}
   const updated=await pool.query('UPDATE parts_app.items SET estimates=$2::jsonb WHERE id=$1 AND estimates=$3::jsonb RETURNING id',[item.id,JSON.stringify(estimates),JSON.stringify(item.estimates)]);
   const row={id:item.id,number:item.part_number,updated:updated.rows.length===1,restored_images:restored,photo_review:estimates._photo_review,verified_offers:(meta.offers?.length||0)+(estimates._comparables?.offers?.length||0),unverified_offers:(meta.unverified_offers?.length||0)+(estimates._comparables?.unverified_offers?.length||0),images:refs.length,status:meta.status};
   report.push(row);console.log(JSON.stringify({done:report.length,total:before.length,number:row.number,photo:row.photo_review?.status,restored}));
  }
  const summary={total:report.length,updated:report.filter(r=>r.updated).length,photosReviewed:report.filter(r=>r.photo_review?.status==='reviewed').length,photoConflicts:report.filter(r=>r.photo_review?.matches_known_part===false).map(r=>({number:r.number,caution:r.photo_review.caution})),itemsWithVerifiedOffers:report.filter(r=>r.verified_offers>0).length,itemsWithLinks:report.filter(r=>r.verified_offers+r.unverified_offers>0).length,itemsWithImages:report.filter(r=>r.images>0).length,restoredImages:report.reduce((n,r)=>n+(r.restored_images||0),0)};
  const reportPath=backupPath.replace(/-before\.json$/,'-report.json');fs.writeFileSync(reportPath,JSON.stringify({summary,items:report},null,2));console.log(JSON.stringify({summary,reportPath}));
 }finally{await pool.end();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
