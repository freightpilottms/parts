// Reconcile saved research with live-price checks; no new AI requests or private uploads.
const fs=require('fs'),path=require('path'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
if(!process.argv.includes('--apply'))throw Error('Use --apply to reconcile saved market references.');
(async()=>{
 const {pool}=await import('../lib/storage.mjs');
 const {verifyListingOffers}=require('../lib/verified-offers.ts');
 const {offerLink}=require('../lib/offer-links.ts');
 const {comparisons}=require('../lib/used-value.ts');
 const old=JSON.parse(fs.readFileSync('.market-audits/2026-12-08T00-31-59-252Z-before.json','utf8'));
 const stamp=new Date().toISOString().replace(/[:.]/g,'-'),token='hybrid-'+stamp,report=[];
 try{
  const rows=(await pool.query('SELECT id,part_number,name,vehicle,category,status,price,normalized,estimates,sources FROM parts_app.items ORDER BY created_at')).rows;
  fs.writeFileSync(path.join('.market-audits',stamp+'-hybrid-before.json'),JSON.stringify(rows,null,2));
  await pool.query("INSERT INTO parts_app.lookup_cache(normalized,data,expires) VALUES('parts:background-enrichment-lease',$1,now()+interval '1 hour') ON CONFLICT(normalized) DO UPDATE SET data=excluded.data,expires=excluded.expires",[JSON.stringify({token})]);
  const processItem=async(item)=>{
   if(item.estimates?._scan_fitment==='pending')return;
   const previous=old.find(r=>r.id===item.id&&r.part_number===item.part_number&&r.vehicle===item.vehicle);
   const extract=r=>[...(r?.estimates?._enrichment?.offers||[]),...(r?.estimates?._enrichment?.unverified_offers||[]),...(r?.estimates?._comparables?.offers||[]),...(r?.estimates?._comparables?.unverified_offers||[])].map(o=>({...o,url:offerLink(o,r.sources||[]).url}));
   const blocked=(item.estimates?._price_audit_history||[]).flatMap(h=>h.offers||[]).map(o=>offerLink(o,item.sources||[]).url);
   const candidates=[...extract(item),...extract(previous)].filter(o=>o.url&&!blocked.includes(o.url));
   // Latest research wins per URL. Direct page verification can correct its amount.
   const checked=item.estimates?._enrichment?.price_policy==='hybrid-listing-v2'?{verified:item.estimates._enrichment.offers||[],unverified:item.estimates._enrichment.unverified_offers||[]}:await verifyListingOffers(candidates,item.part_number);
   const estimates=structuredClone(item.estimates),meta=estimates._enrichment||{};
   for(const key of ['EU_used','BIH_used','EU_new','BIH_new'])delete estimates[key];
   estimates._comparables={...(estimates._comparables||{}),offers:[],unverified_offers:[]};
   estimates._enrichment={...meta,offers:checked.verified,unverified_offers:checked.unverified,price_policy:'hybrid-listing-v2',updated_at:new Date().toISOString(),missing_prices:checked.verified.length===0,status:checked.verified.length&&meta.images?.length?'complete':'partial'};
   const update=await pool.query('UPDATE parts_app.items SET estimates=$2::jsonb WHERE id=$1 AND estimates=$3::jsonb AND part_number=$4 RETURNING id',[item.id,JSON.stringify(estimates),JSON.stringify(item.estimates),item.part_number]);
   const result={number:item.part_number,updated:!!update.rows.length,direct:checked.verified.filter(o=>o.price_verified===true).length,references:checked.verified.filter(o=>o.price_basis==='search_reference').length,excluded:checked.unverified.length,average:comparisons([],{...item,estimates}).salesAverage?.value||null};
   report.push(result);console.log(JSON.stringify({done:report.length,total:rows.length,...result}));
  };
  let next=0;
  await Promise.all(Array.from({length:3},async()=>{while(next<rows.length)await processItem(rows[next++]);}));
  const summary={total:report.length,updated:report.filter(r=>r.updated).length,withAverage:report.filter(r=>r.average).length,withDirectPrices:report.filter(r=>r.direct).length,withReferences:report.filter(r=>r.references).length};
  fs.writeFileSync(path.join('.market-audits',stamp+'-hybrid-report.json'),JSON.stringify({summary,items:report},null,2));console.log(JSON.stringify({finished:true,summary}));
 }finally{await pool.query("DELETE FROM parts_app.lookup_cache WHERE normalized='parts:background-enrichment-lease' AND data->>'token'=$1",[token]);await pool.end();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
