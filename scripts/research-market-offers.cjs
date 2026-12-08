// Explicit bulk research. Sends only part identity and optional part photos, never owners/prices.
const fs=require('fs'),path=require('path'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
if(!process.argv.includes('--apply'))throw Error('Use --apply');
fs.mkdirSync('.market-audits',{recursive:true});
(async()=>{
 const {pool}=await import('../lib/storage.mjs');
 const {searchExpandedMarket}=require('../lib/market-research.ts');
 const {marketComparable}=require('../lib/comparable-market.ts');
 const {offerLink}=require('../lib/offer-links.ts');
 const {pricedListingOffers,itemOffers}=require('../lib/used-offer-summary.ts');
 const number=process.argv.find(s=>s.startsWith('--number='))?.slice(9);
 const resume=process.argv.find(s=>s.startsWith('--resume='))?.slice(9);
 const pendingFile=process.argv.find(s=>s.startsWith('--pending='))?.slice(10);
 const pendingIds=pendingFile?new Set(JSON.parse(fs.readFileSync(pendingFile,'utf8')).map(r=>r.id)):null;
 const completed=new Set(resume?fs.readFileSync(resume,'utf8').trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line)).filter(r=>r.updated&&r.regions?.every(s=>s.status==='researched')).map(r=>r.id||r.number):[]);
 let halted=false;
 const stamp=new Date().toISOString().replace(/[:.]/g,'-'),token='expanded-'+stamp,report=[];
 try{
  const all=(await pool.query('SELECT id,part_number,name,vehicle,category,estimates,sources FROM parts_app.items ORDER BY created_at')).rows;
  const rows=all.filter(r=>(!number||r.part_number===number)&&(!pendingIds||pendingIds.has(r.id))&&!completed.has(r.id)&&!completed.has(r.part_number));
  fs.writeFileSync(path.join('.market-audits',stamp+'-expanded-before.json'),JSON.stringify(rows,null,2));
  await pool.query("INSERT INTO parts_app.lookup_cache(normalized,data,expires) VALUES('parts:background-enrichment-lease',$1,now()+interval '3 hours') ON CONFLICT(normalized) DO UPDATE SET data=excluded.data,expires=excluded.expires",[JSON.stringify({token})]);
  const processItem=async item=>{
   const descriptive=item.part_number.startsWith('INT-')||item.part_number.replace(/[^a-z0-9]/gi,'').length<6;
   const photos=descriptive?(await pool.query('SELECT bytes FROM parts_app.photos WHERE item_id=$1 ORDER BY created_at LIMIT 2',[item.id])).rows.map(p=>p.bytes):[];
   const found=await searchExpandedMarket(item,marketComparable,photos,true);
   if(!found)throw Error('Configured market research unavailable');
   if(found.regions.some(r=>String(r.reason||'').includes('HTTP 429')))halted=true;
   const estimates=structuredClone(item.estimates),old=estimates._enrichment||{};
   const rejected=new Set(found.unverified_offers.filter(o=>['mismatch','not_found'].includes(o.link_status)).map(o=>offerLink(o).url));
   const prior=[...(old.offers||[]),...(estimates._comparables?.offers||[])].filter(o=>(!descriptive||o.comparison)&&!rejected.has(offerLink(o).url));
   const offers=[...found.offers,...prior].filter((o,i,list)=>list.findIndex(x=>offerLink(x).url===offerLink(o).url)===i);
   for(const key of ['EU_used','BIH_used','EU_new','BIH_new'])delete estimates[key];
   estimates._comparables={...found,offers:[],unverified_offers:[]};
   estimates._enrichment={...old,offers,unverified_offers:found.unverified_offers,status:offers.length&&old.images?.length?'complete':'partial',missing_prices:!offers.length,updated_at:new Date().toISOString(),price_policy:'expanded-regions-v4'};
   const changed=await pool.query('UPDATE parts_app.items SET estimates=$2::jsonb WHERE id=$1 AND estimates=$3::jsonb AND part_number=$4 RETURNING id',[item.id,JSON.stringify(estimates),JSON.stringify(item.estimates),item.part_number]);
   const visible=pricedListingOffers(itemOffers({...item,estimates}));
   const row={id:item.id,number:item.part_number,updated:!!changed.rows.length,newOffers:found.offers.length,regions:found.regions,EU:visible.filter(o=>o.market==='EU').length,BIH:visible.filter(o=>o.market==='BIH').length,new:visible.filter(o=>o.condition==='new').length,used:visible.filter(o=>o.condition==='used').length};
   report.push(row);fs.appendFileSync(path.join('.market-audits',stamp+'-expanded.jsonl'),JSON.stringify(row)+'\n');console.log(JSON.stringify({done:report.length,total:rows.length,...row}));
  };
  let next=0;while(next<rows.length&&!halted)await processItem(rows[next++]);
  fs.writeFileSync(path.join('.market-audits',stamp+'-expanded-pending.json'),JSON.stringify(rows.filter(r=>!report.some(p=>p.id===r.id&&p.updated&&p.regions.every(s=>s.status==='researched'))).map(r=>({id:r.id,number:r.part_number})),null,2));
  const summary={items:report.length,updated:report.filter(r=>r.updated).length,withEU:report.filter(r=>r.EU>0).length,withBIH:report.filter(r=>r.BIH>0).length,EUatLeast3:report.filter(r=>r.EU>=3).length,BIHatLeast3:report.filter(r=>r.BIH>=3).length};
  fs.writeFileSync(path.join('.market-audits',stamp+'-expanded-report.json'),JSON.stringify({summary,items:report},null,2));console.log(JSON.stringify({finished:true,summary}));
 }finally{await pool.query("DELETE FROM parts_app.lookup_cache WHERE normalized='parts:background-enrichment-lease' AND data->>'token'=$1",[token]);await pool.end();}
})().catch(e=>{console.error(e.message);process.exitCode=1;});

