import {selectedListingOffers,itemOffers,usedOfferSummary} from './used-offer-summary';
import {IMAGE_POLICY,referenceMatchesItem} from './reference-images';
import {db} from './db';
import {sameScanVehicle} from './scan-identity';
import {lookup} from './lookup';
import {searchComparableMarket} from './comparable-market';
import {rate} from './auth';
import {randomUUID} from 'node:crypto';
import {verifyListingOffers} from './verified-offers';
import {offerLink} from './offer-links';

export const needsMarketResearch=(item:any)=>!usedOfferSummary(itemOffers(item)).estimate;

// A shared expiring lease prevents multiple tabs/servers from running background jobs together.
export async function enrichNext(){
 const token=randomUUID(),key='parts:background-enrichment-lease';
 const lease=await db.query("INSERT INTO parts_app.lookup_cache(normalized,data,expires) VALUES($1,$2,now()+interval '2 minutes') ON CONFLICT(normalized) DO UPDATE SET data=excluded.data,expires=excluded.expires WHERE parts_app.lookup_cache.expires<now() RETURNING normalized",[key,JSON.stringify({token})]);
 if(!lease.rows.length)return {status:'busy'};
 try{
  if(!process.env.GEMINI_API_KEY&&!process.env.OPENAI_API_KEY)return {status:'unconfigured'};
  const candidates=(await db.query(`SELECT id,estimates,part_number FROM parts_app.items WHERE status='available'
   AND COALESCE(estimates->>'_scan_fitment','')<>'pending'
   AND ((estimates->'_enrichment'->>'image_policy' IS DISTINCT FROM 'exact-product-v1' AND estimates->'_enrichment'->>'image_review_at' IS NULL AND COALESCE(estimates->'_enrichment'->>'status','') NOT IN ('pending','running')) OR estimates->'_enrichment'->>'updated_at' IS NULL OR (estimates->'_comparables'->>'updated_at' IS NULL AND COALESCE(estimates->'_enrichment'->>'status','') NOT IN ('pending','running')) OR
    (estimates->'_enrichment'->>'updated_at')::timestamptz<now() - CASE WHEN estimates->'_enrichment'->>'status' IN ('pending','running') THEN interval '2 minutes' ELSE interval '24 hours' END)
   ORDER BY COALESCE((estimates->'_enrichment'->>'updated_at')::timestamptz,created_at),id`)).rows;
  const candidate=candidates.find((item:any)=>needsMarketResearch(item));
  if(!candidate)return {status:'idle'};
  const queued=await db.query("UPDATE parts_app.items SET estimates=jsonb_set(estimates,'{_enrichment}',COALESCE(estimates->'_enrichment','{}'::jsonb)||$2::jsonb) WHERE id=$1 AND estimates=$3::jsonb AND part_number=$4 RETURNING id",[candidate.id,JSON.stringify({status:'pending',updated_at:new Date().toISOString()}),JSON.stringify(candidate.estimates),candidate.part_number]);
  if(!queued.rows.length)return {status:'changed'};
  await enrichItem(candidate.id,true);
  return {status:'processed',id:candidate.id};
 }finally{
  await db.query("DELETE FROM parts_app.lookup_cache WHERE normalized=$1 AND data->>'token'=$2",[key,token]);
 }
}

// Persist the job before responding; Next after keeps server work alive after response.
// An atomic claim prevents two callbacks from enriching the same item concurrently.
export async function enrichItem(id:string,refresh=false){
 const claimed=await db.query("UPDATE parts_app.items SET estimates=jsonb_set(estimates,'{_enrichment}',COALESCE(estimates->'_enrichment','{}'::jsonb)||jsonb_build_object('status','running','image_review_at',now())) WHERE id=$1 AND COALESCE(estimates->>'_scan_fitment','')<>'pending' AND estimates->'_enrichment'->>'status'='pending' RETURNING part_number,name,category,vehicle,estimates,created_by",[id]);
 if(!claimed.rows[0])return;
 let comparable:any=null;
 try{
  const item=claimed.rows[0];
  await rate('market-minute:'+item.created_by,20,60);
  const internal=item.part_number.startsWith('INT-')||item.part_number.replace(/[^a-z0-9]/gi,'').length<6;
  const [exactResult,comparisonResult]=await Promise.allSettled([
   internal?Promise.resolve({name:item.name,vehicle:item.vehicle,estimates:{},sources:[]}):lookup(item.part_number,refresh,false,true),
   searchComparableMarket(item)
  ]);
  comparable=comparisonResult.status==='fulfilled'&&comparisonResult.value?comparisonResult.value:{version:1,updated_at:new Date().toISOString(),offers:[],status:comparisonResult.status==='rejected'?'failed':'unconfigured'};
  if(exactResult.status==='rejected')throw exactResult.reason;
  const found=exactResult.value;
  if(!found.name||!found.vehicle)throw Object.assign(Error('Identity not confirmed'),{reason:'identity'});
  if(['verified','manual'].includes(item.estimates?._scan_fitment)){
   if(!sameScanVehicle(item.vehicle,found.vehicle)||(found.category&&found.category!==item.category))throw Object.assign(Error('Market model differs from catalogue'),{reason:'identity'});
  }
  const previous=claimed.rows[0].estimates?._enrichment||{};
  const referenceImages=[...(found.image_policy===IMAGE_POLICY?found.reference_images||[]:[]),...(previous.image_policy===IMAGE_POLICY?previous.reference_images||[]:[])]
   .filter((ref:any,index:number,all:any[])=>referenceMatchesItem(ref,item)&&all.findIndex(r=>r.url===ref.url)===index).slice(0,3);
  const images=referenceImages.map((ref:any)=>ref.url).slice(0,3);
  const priorComparison=internal?await verifyListingOffers(previous.offers||[],item.part_number,[],item):null;
  const rejected=new Set([...(found.unverified_offers||[]),...(comparable.unverified_offers||[])].filter((o:any)=>['not_found','mismatch'].includes(o.link_status)).map((o:any)=>offerLink(o).url));
  const freshOffers=[...(found.reference_offers||[]),...(comparable.offers||[]),...(priorComparison?.verified||[])];
  const referenceOffers=[...freshOffers,...(previous.offers||[]).filter((o:any)=>(!internal||o.comparison)&&!rejected.has(offerLink(o).url))].filter((o:any,i:number,all:any[])=>all.findIndex(x=>offerLink(x).url===offerLink(o).url)===i);
  const hasPrices=selectedListingOffers([...(item.estimates?._manual_market_offers||[]),...referenceOffers]).length>0;
  const estimates={...found.estimates,_comparables:comparable,_enrichment:{engine:'market-rows-1',image_policy:IMAGE_POLICY,reference_images:referenceImages,status:images.length&&hasPrices?'complete':'partial',missing_images:!images.length,missing_prices:!hasPrices,updated_at:new Date().toISOString(),images,offers:referenceOffers,unverified_offers:found.unverified_offers||[],price_policy:'checked-links-v3'}};
  // Never overwrite user-entered identity, ownership, sale price, status or photos.
  await db.query("UPDATE parts_app.items SET estimates=(estimates - 'EU_new' - 'EU_used' - 'BIH_new' - 'BIH_used') || $2::jsonb,sources=$3::jsonb WHERE id=$1 AND estimates=$4::jsonb",[id,JSON.stringify(estimates),JSON.stringify(found.sources||[]),JSON.stringify(claimed.rows[0].estimates)]);
 }catch(error:any){
  if(comparable)await db.query("UPDATE parts_app.items SET estimates=estimates || jsonb_build_object('_comparables',$2::jsonb) WHERE id=$1 AND estimates=$3::jsonb",[id,JSON.stringify(comparable),JSON.stringify(claimed.rows[0].estimates)]);
  if(comparable)claimed.rows[0].estimates={...claimed.rows[0].estimates,_comparables:comparable};
  await db.query("UPDATE parts_app.items SET estimates=jsonb_set(estimates,'{_enrichment}', COALESCE(estimates->'_enrichment','{}'::jsonb) || $2::jsonb) WHERE id=$1 AND estimates=$3::jsonb",[id,JSON.stringify({status:'failed',reason:error.reason|| (error.status===429?'rate':error.status===504?'timeout':error.status===502?'provider':'unavailable'),updated_at:new Date().toISOString()}),JSON.stringify(claimed.rows[0].estimates)]);
 }
}
