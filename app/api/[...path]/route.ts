import {formatItemLabels} from '@/lib/label-format';
import {searchComparableMarket} from '@/lib/comparable-market';
import {knownScanCandidates} from '@/lib/scan-identity';
import {comparisons,usedValue} from '@/lib/used-value';
import {vehicleCatalog} from '@/lib/vehicle-filters';
import {cachedScanFitment,scanFitment} from '@/lib/scan-fitment';
import {scanPart} from '@/lib/scan-part';
import {visualHints} from '@/lib/visual-search';
import {inventoryTerms} from '@/lib/inventory-search';
import {NextRequest,NextResponse,after} from 'next/server';
import {cookies} from 'next/headers';
import {z} from 'zod';
import sharp from 'sharp';
import {db,transaction} from '@/lib/db';
import {user,session,verify,hash,digest,rate} from '@/lib/auth';
import {inventoryCategories,categories,normalize,formatPartNumber,accountRole,canChangePrice} from '@/lib/shared';
import {enrichItem,enrichNext} from '@/lib/enrichment';
import {lookup} from '@/lib/lookup';
import {inventoryCsv,inventoryXlsx,inventoryPrint} from '@/lib/inventory-export';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=120;
const amount=z.coerce.number().finite().min(0).max(99999999);
const uuid=z.string().uuid();
const safeLink=z.url().refine(v=>v.startsWith('https://'));
const offerSchema=z.object({market:z.enum(['EU','BIH']),condition:z.enum(['new','used']),price:amount,currency:z.enum(['EUR','BAM']),url:safeLink});
const valuationFields=`id,normalized,status,name,category,vehicle,price,sold_price,
 estimates->'BIH_used' AS local_market,estimates->'EU_used' AS eu_market,(COALESCE(estimates->'_manual_market_offers','[]'::jsonb)||COALESCE(estimates->'_enrichment'->'offers','[]'::jsonb)||COALESCE(estimates->'_comparables'->'offers','[]'::jsonb)) AS market_offers,sources,estimates->'_enrichment'->>'updated_at' AS market_date,estimates->'_enrichment'->>'status' AS market_status,
 jsonb_build_object('_scan_fitment',estimates->>'_scan_fitment') AS estimates,
 COALESCE(estimates->>'_scan_fitment','')<>'pending' AS eligible,
 coalesce(sold_at,created_at)>now()-interval '1 year' AS recent,
 CASE WHEN estimates->'EU_new'->>'basis'='verified_original_oem' AND jsonb_typeof(estimates->'EU_new'->'value')='number' THEN (estimates->'EU_new'->>'value')::numeric END AS new_eu,
 CASE WHEN estimates->'BIH_new'->>'basis'='verified_original_oem' AND jsonb_typeof(estimates->'BIH_new'->'value')='number' THEN (estimates->'BIH_new'->>'value')::numeric END AS new_bih,
 CASE WHEN estimates->'BIH_used'->>'basis'='verified_original_oem' AND jsonb_typeof(estimates->'BIH_used'->'value')='number' THEN (estimates->'BIH_used'->>'value')::numeric END AS bih,
 CASE WHEN estimates->'EU_used'->>'basis'='verified_original_oem' AND jsonb_typeof(estimates->'EU_used'->'value')='number' THEN (estimates->'EU_used'->>'value')::numeric END AS eu`;
const partSchema=z.object({identity_confirmed:z.boolean().default(false),visual_vehicle:z.string().trim().max(80).optional(),scan_entry:z.boolean().default(false),markings:z.array(z.string().trim().min(1).max(60)).max(15).default([]),enrich_after_save:z.boolean().default(false),part_number:z.string().trim().min(3).max(60).refine(v=>normalize(v).length>=3).transform(formatPartNumber),name:z.string().trim().min(2).max(180),vehicle:z.string().trim().min(2).max(250),category:z.enum(inventoryCategories),color:z.string().trim().max(60),owner_id:uuid,price:amount,estimates:z.partialRecord(z.enum(['EU_new','EU_used','BIH_new','BIH_used']),z.object({value:amount,count:z.number().int().min(0).max(1000),offers:z.array(offerSchema).max(100).optional(),basis:z.literal('verified_original_oem').optional(),confidence:z.enum(['single_offer','sample_average']).optional(),warning:z.string().max(200).optional()}).optional()).default({}),sources:z.array(z.object({title:z.string().max(200),url:safeLink})).max(12).default([])});
function makeThumbnail(bytes:Buffer){
 return sharp(bytes).resize(240,240,{fit:'inside',withoutEnlargement:true})
  .flatten({background:'#ffffff'}).jpeg({quality:75}).toBuffer();
}
function fail(message:string,status=400):never{throw Object.assign(Error(message),{status});}
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'no-store'}});
async function bounded(req:NextRequest,limit:number){if(Number(req.headers.get('content-length'))>limit)fail('Zahtjev je prevelik.',413);const reader=req.body?.getReader();if(!reader)return Buffer.alloc(0);let size=0;const chunks:Uint8Array[]=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();fail('Zahtjev je prevelik.',413);}chunks.push(value);}return Buffer.concat(chunks);}
async function body(req:NextRequest){const bytes=await bounded(req,50000);try{return JSON.parse(bytes.toString('utf8'));}catch{fail('Neispravan zahtjev.');}}
async function handle(req:NextRequest,{params}:{params:Promise<{path:string[]}>}){
 try{
 const {path}=await params;const route=path.join('/');const method=req.method;
 if(method!=='GET'){
 const origin=req.headers.get('origin');const expected=new URL(process.env.APP_ORIGIN||req.url).origin;
 if(!origin||origin!==expected)fail('Zahtjev nije dozvoljen s ove adrese.',403);
 if(route!=='scan'&&!route.endsWith('/photos')&&!req.headers.get('content-type')?.startsWith('application/json'))fail('Očekivan JSON zahtjev.',415);
 }
 if(route==='health'&&method==='GET'){await db.query('SELECT 1');return json({ok:true,lookup_version:'parts-scan-1',mode:process.env.PARTS_LOCAL_PREVIEW==='1'?'local-preview':'supabase'});}
 if(route==='login'&&method==='POST'){
 const input=z.object({username:z.string().trim().min(1).max(50),password:z.string().min(1).max(128)}).parse(await body(req));
 await rate('login-user:'+input.username.toLowerCase(),8,900);
 const {rows}=await db.query('SELECT * FROM parts_app.users WHERE active AND lower(username)=lower($1)',[input.username]);
 if(!rows[0]||!verify(input.password,rows[0].password))fail('Korisničko ime ili lozinka nisu ispravni.',401);
 await session(rows[0].id);return json({id:rows[0].id,username:rows[0].username,must_change:rows[0].must_change});
 }
 const me=await user();if(!me)fail('Prijavite se za nastavak.',401);
 if(route==='me'&&method==='GET')return json(me);
 if(route==='logout'&&method==='POST'){const cookie=(await cookies()).get('parts_session')?.value;if(cookie)await db.query('DELETE FROM parts_app.sessions WHERE token=$1',[digest(cookie)]);(await cookies()).delete('parts_session');return json({ok:true});}
 if(route==='password'&&method==='POST'){
 const {password,current}=z.object({password:z.string().min(6).max(128),current:z.string().max(128)}).parse(await body(req));
 await rate('password:'+me.id,8,900);
 const {rows}=await db.query('SELECT password FROM parts_app.users WHERE id=$1',[me.id]);if(!verify(current,rows[0].password))fail('Trenutna lozinka nije ispravna.',403);
 await transaction(async c=>{await c.query('UPDATE parts_app.users SET password=$1,must_change=false WHERE id=$2',[hash(password),me.id]);await c.query('DELETE FROM parts_app.sessions WHERE user_id=$1',[me.id]);});await session(me.id);return json({ok:true});
 }
 if(me.must_change)fail('Prvo promijenite početnu lozinku.',403);
 if(route==='users'&&method==='GET'){return json((await db.query("SELECT id,username,must_change FROM parts_app.users WHERE active AND lower(username)<>'administrator' ORDER BY lower(username)")).rows.map(row=>({...row,role:accountRole(row.username)})));}
 if(route==='users'&&method==='POST'){
 const {username}=z.object({username:z.string().trim().min(2).max(40).regex(/^[\p{L}\p{N} _.-]+$/u)}).parse(await body(req));
 if(accountRole(username)==='System Admin'&&accountRole(me.username)!=='System Admin')fail('Samo sistemski administrator može dodati administratorski račun.',403);
 if(['juso','almin'].includes(username.toLowerCase()))fail('Ovo korisničko ime je povučeno.',400);
 const row=await transaction(async c=>{const r=await c.query('INSERT INTO parts_app.users(username,password) VALUES($1,$2) RETURNING id,username',[username,hash(({irnes:'Irnes',alen:'Alen'} as Record<string,string>)[username.toLowerCase()]?.concat('1234')||'1234')]);await c.query("INSERT INTO parts_app.activity(user_id,action,details) VALUES($1,'user',$2)",[me.id,JSON.stringify({username})]);return r.rows[0];});return json(row,201);
 }
 if(route==='enrichment/next'&&method==='POST'){
  await rate('background-enrich:'+me.id,4,60);
  return json(await enrichNext());
 }
 if(route==='scan'&&method==='POST'){
  const visual=req.nextUrl.searchParams.get('mode')==='visual';
  await rate((visual?'visual-minute:':'scan-minute:')+me.id,15,60);
  const query=req.nextUrl.searchParams;
  const hints=visual&&query.has('part')?visualHints.parse({models:query.getAll('model'),part:query.get('part'),side:query.get('side')||'unknown'}):undefined;
  let input:Buffer|Buffer[];
  if(req.headers.get('content-type')?.startsWith('multipart/form-data')){
   const payload=await bounded(req,9_100_000);
   const form=await new Response(new Uint8Array(payload),{headers:{'Content-Type':req.headers.get('content-type')!}}).formData();
   const photos=form.getAll('photos');
   if(photos.length<1||photos.length>3||photos.some(p=>typeof p==='string'||p.size>3_000_000||!p.type.startsWith('image/')))fail('Dodajte od 1 do 3 slike, do 3 MB po slici.',400);
   input=await Promise.all((photos as File[]).map(async p=>Buffer.from(await p.arrayBuffer())));
  }else input=await bounded(req,3_000_000);
  const result=await scanPart(input,visual,hints);
  if(visual)return json(result);
  const reading=result as any;
  return json({...reading,known:await knownScanCandidates(reading)});
 }
 if(route==='scan/research'&&method==='POST'){
  const input=z.object({name:z.string().trim().min(2).max(180),vehicle:z.string().trim().min(2).max(250),category:z.enum(categories),number:z.string().max(60).default(''),oem:z.boolean().default(false)}).parse(await body(req));
  await rate('scan-research:'+me.id,10,60);
  if(input.oem&&normalize(input.number).length>=3&&!input.number.startsWith('INT-'))return json(await lookup(input.number,true,false,true));
  const comparable=await searchComparableMarket(input);
  return json({estimates:{},reference_offers:comparable?.offers||[],photos_reference:[],sources:[],message:'Pronađene ponude sličnih dijelova; OEM nije potvrđen.'});
 }
 if(route==='valuation'&&method==='GET'){

  const params=req.nextUrl.searchParams;
  const number=normalize(z.string().min(3).max(60).parse(params.get('number')));
  const id=params.get('id')?uuid.parse(params.get('id')):null;
  const name=(params.get('name')||'').trim().slice(0,180), vehicle=(params.get('vehicle')||'').trim().slice(0,250);
  const category=(params.get('category')||'').slice(0,100);
  const samples=await db.query(`SELECT ${valuationFields} FROM parts_app.items WHERE
    normalized=$1 OR (status='sold' AND category=$2)`,[number,category]);
  return json(comparisons(samples.rows,{id,normalized:number,category,name,vehicle}));
 }
 if(route==='lookup'&&method==='GET'){const number=z.string().trim().min(3).max(60).parse(req.nextUrl.searchParams.get('number'));if(req.nextUrl.searchParams.get('mode')==='scan')return json(await scanFitment(number,()=>rate('lookup-minute:'+me.id,20,60)));return json(await lookup(number,req.nextUrl.searchParams.get('refresh')==='1',req.nextUrl.searchParams.get('mode')!=='full',false,()=>rate('lookup-minute:'+me.id,20,60)));}
 if((route==='items'||route==='items/export')&&method==='GET'){
 const exporting=route==='items/export';
 const format=req.nextUrl.searchParams.get('format')||'xlsx';
 if(exporting&&!['xlsx','csv','print'].includes(format))fail('Nepoznat format izvoza.');
 const q=(req.nextUrl.searchParams.get('q')||'').slice(0,100);const status=req.nextUrl.searchParams.get('status')||'available';const cat=req.nextUrl.searchParams.get('category')||'';const owner=req.nextUrl.searchParams.get('owner')||'';if(owner)uuid.parse(owner);
 let page=Math.max(1,Math.min(100000,Math.floor(Number(req.nextUrl.searchParams.get('page'))||1)));
 const pageSize=z.coerce.number().refine(n=>[30,50,100,200].includes(n)).parse(req.nextUrl.searchParams.get('page_size')||30);
 const sort:Record<string,string>={newest:'i.created_at DESC',name:'i.name ASC',price_asc:'i.price ASC',price_desc:'i.price DESC',number:'i.part_number ASC',sold:'i.sold_at DESC NULLS LAST'};
 const make=(req.nextUrl.searchParams.get('make')||'').slice(0,100);
 const model=(req.nextUrl.searchParams.get('model')||'').slice(0,100);
 const vehicles=(!exporting||make||model)?(await db.query("SELECT DISTINCT vehicle FROM parts_app.items WHERE vehicle<>''")).rows:[];
 const catalog=vehicleCatalog(vehicles.map((v:{vehicle:string})=>v.vehicle),make,model);
 const terms=inventoryTerms(q);
 const haystack="replace(translate(lower(concat_ws(' ',i.name,i.vehicle,i.category,i.color,i.normalized,i.estimates->>'_markings')),'čćšž','ccsz'),'đ','dj')";
 const where="WHERE ($1='' OR (length($2)>0 AND (strpos(i.normalized,$2)>0 OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(i.estimates->'_markings')='array' THEN i.estimates->'_markings' ELSE '[]'::jsonb END) mark WHERE strpos(regexp_replace(upper(mark),'[^A-Z0-9]','','g'),$2)>0))) OR (cardinality($6::text[])>0 AND NOT EXISTS (SELECT 1 FROM unnest($6::text[]) term WHERE NOT ("+haystack+" ~ term)))) AND ($3='all' OR i.status=$3) AND ($4='' OR i.category=$4) AND ($5='' OR i.owner_id::text=$5) AND ($7::text[] IS NULL OR i.vehicle=ANY($7::text[]))";
 const vals=[q,normalize(q),status,cat,owner,terms.map(group=>group.join('|')),make||model?catalog.matching:null];
 const requestedSort=req.nextUrl.searchParams.get('sort')||'newest';
 const order=(Object.hasOwn(sort,requestedSort)?sort[requestedSort]:sort.newest)+',i.id';
 const afterId=req.nextUrl.searchParams.get('after_id');
 const beforeId=req.nextUrl.searchParams.get('before_id');
 let nextId:string|null=null,previousId:string|null=null;
 if(afterId&&!exporting){
  const position=await db.query(`SELECT next_id,position FROM (
   SELECT i.id,lead(i.id) OVER w AS next_id,row_number() OVER w AS position
   FROM parts_app.items i ${where} WINDOW w AS (ORDER BY ${order})
  ) ranked WHERE id=$8`,[...vals,uuid.parse(afterId)]);
  nextId=position.rows[0]?.next_id??null;
  if(!nextId)return json({nextId:null});
  page=Math.floor(Number(position.rows[0].position)/pageSize)+1;
 }
 if(beforeId&&!exporting){
  const position=await db.query(`SELECT previous_id,position FROM (
   SELECT i.id,lag(i.id) OVER w AS previous_id,row_number() OVER w AS position
   FROM parts_app.items i ${where} WINDOW w AS (ORDER BY ${order})
  ) ranked WHERE id=$8`,[...vals,uuid.parse(beforeId)]);
  previousId=position.rows[0]?.previous_id??null;
  if(!previousId)return json({previousId:null});
  page=Math.floor((Number(position.rows[0].position)-2)/pageSize)+1;
 }
 const count=await db.query(`SELECT count(*) FROM parts_app.items i ${where}`,vals);
 if(!exporting)page=Math.min(page,Math.max(1,Math.ceil(Number(count.rows[0].count)/pageSize)));
 const rows=await db.query(`SELECT i.*,CASE WHEN lower(u.username)='administrator' THEN 'Interno' WHEN NOT u.active THEN 'Bivši korisnik' ELSE u.username END owner,CASE WHEN lower(cb.username)='administrator' THEN NULL WHEN NOT cb.active THEN 'Bivši korisnik' ELSE cb.username END creator,CASE WHEN lower(sb.username)='administrator' THEN NULL WHEN NOT sb.active THEN 'Bivši korisnik' ELSE sb.username END seller,COALESCE((SELECT json_agg(p.id ORDER BY p.created_at) FROM parts_app.photos p WHERE p.item_id=i.id),'[]') photos FROM parts_app.items i JOIN parts_app.users u ON u.id=i.owner_id JOIN parts_app.users cb ON cb.id=i.created_by LEFT JOIN parts_app.users sb ON sb.id=i.sold_by ${where} ORDER BY ${order} LIMIT ${exporting?20001:pageSize} OFFSET $8`,[...vals,exporting?0:(page-1)*pageSize]);
 if(exporting){
 if(rows.rows.length>20000)fail('Izvoz je ograničen na 20.000 artikala. Suzite filtere.',413);
 const filename='parts-skladiste-'+new Date().toISOString().slice(0,10);
 const scope=[status==='all'?'Svi artikli':status==='sold'?'Prodani artikli':'Dostupni artikli',cat,make,model,q?'Pretraga: '+q:'',owner?'Korisnik: '+(rows.rows[0]?.owner||'odabrani'):'Svi korisnici'].filter(Boolean).join(' / ');
 const content=format==='xlsx'?new Uint8Array(inventoryXlsx(rows.rows)):format==='csv'?inventoryCsv(rows.rows):inventoryPrint(rows.rows,scope);
 return new NextResponse(content,{headers:{'Content-Type':format==='xlsx'?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':format==='csv'?'text/csv; charset=utf-8':'application/pdf','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`attachment; filename="${filename}.${format==='print'?'pdf':format}"`}});
 }
 const samples=rows.rows.length?(await db.query(`SELECT ${valuationFields} FROM parts_app.items WHERE category=ANY($1::text[])`,[[...new Set(rows.rows.map((r:any)=>r.category))]])).rows:[];
 for(const item of rows.rows)item.sales_average=comparisons(samples,item).salesAverage;
 return json({items:rows.rows,total:Number(count.rows[0].count),page,pageSize,nextId,previousId,vehicleOptions:catalog.options});
 }
 if(route==='items'&&method==='POST'){
 const input=partSchema.parse(await body(req));
 let scanStatus:string|undefined;
 if(input.scan_entry){
  const evidence=input.enrich_after_save?await cachedScanFitment(input.part_number):null;
  const verified=evidence?.verified&&evidence.vehicle===input.vehicle&&evidence.name===input.name&&evidence.category===input.category;
  scanStatus=verified?'verified':input.identity_confirmed?'manual':'pending';
  if(input.identity_confirmed&&(!input.vehicle||input.vehicle==='Vozilo nije utvrđeno'))fail('Unesite vozilo prije potvrde.');
  input.enrich_after_save=Boolean(verified||(input.identity_confirmed&&input.enrich_after_save&&!input.part_number.startsWith('INT-')));
  input.estimates={};input.sources=verified?evidence.sources:[];
 }

 const recipient=await db.query("SELECT id FROM parts_app.users WHERE active AND id=$1 AND (lower(username)<>'administrator' OR id=$2)",[input.owner_id,me.id]);
 if(!recipient.rows[0])fail('Odabrani korisnik nije dostupan.',400);
 Object.assign(input,formatItemLabels(input));
 const row=await transaction(async c=>{const r=await c.query('INSERT INTO parts_app.items(part_number,normalized,name,vehicle,color,category,owner_id,price,estimates,sources,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *',[input.part_number,normalize(input.part_number),input.name,input.vehicle,input.color,input.category,input.owner_id,input.price,JSON.stringify({...input.estimates,...(scanStatus?{_scan_fitment:scanStatus}:{}),...(scanStatus==='manual'?{_identity_confirmation:{user_id:me.id,at:new Date().toISOString()}}:{}),...(scanStatus==='pending'&&input.visual_vehicle?{_visual_vehicle:input.visual_vehicle}:{}),...(scanStatus==='verified'?{_fitment_sources:input.sources}:{}),...(input.markings.length?{_markings:input.markings}:{}),...(input.enrich_after_save?{_enrichment:{status:'pending',updated_at:new Date().toISOString()}}:{})}),JSON.stringify(input.sources),me.id]);await c.query("INSERT INTO parts_app.activity(user_id,item_id,action,details) VALUES($1,$2,'created',$3)",[me.id,r.rows[0].id,JSON.stringify({name:input.name,part_number:input.part_number,price:input.price})]);return r.rows[0];});if(input.enrich_after_save)after(()=>enrichItem(row.id));return json(row,201);
 }
 if(path.length===3&&path[0]==='items'&&path[2]==='enrich'&&method==='POST'){
 const id=uuid.parse(path[1]);const options=z.object({wait:z.boolean().default(false),confirmed_oem:z.string().trim().min(3).max(60).transform(formatPartNumber).optional()}).parse(await body(req));await rate('manual-enrich-minute:'+me.id,15,60);
 const admin=accountRole(me.username)==='System Admin';
 const existing=(await db.query('SELECT estimates,category,status,part_number FROM parts_app.items WHERE id=$1 AND (owner_id=$2 OR created_by=$2 OR $3::boolean)',[id,me.id,admin])).rows[0];
 if(!existing)fail('Obrada je već u toku ili artikal nije kod vas.',409);
 if(existing.part_number.startsWith('INT-')&&!options.confirmed_oem&&existing.estimates?._scan_fitment!=='manual')fail('Za pretragu prvo potvrdite naziv i vozilo u podacima artikla.',409);
 if(existing.estimates?._scan_fitment==='pending'||(existing.part_number.startsWith('INT-')&&options.confirmed_oem)){
  if(!options.confirmed_oem||normalize(options.confirmed_oem).length<3)fail('Za procjenu prvo potvrdi OEM broj na dijelu.',409);
  const proof=await scanFitment(options.confirmed_oem!,()=>rate('lookup-minute:'+me.id,20,60));
  if(!proof.verified)fail('Katalog nije potvrdio model za taj OEM broj.',422);
  if(existing.category!=='Ostali dijelovi'&&existing.category!==proof.category)fail('Kategorija u katalogu se razlikuje od evidentiranog dijela. Provjeri oznaku i stranu.',409);
  const promoted=await db.query("UPDATE parts_app.items SET vehicle=$2,part_number=$3,normalized=$4,sources=$5::jsonb,estimates=estimates || $6::jsonb,name=$8,category=$9 WHERE id=$1 AND (estimates->>'_scan_fitment'='pending' OR part_number LIKE 'INT-%') AND (owner_id=$7 OR created_by=$7 OR $10::boolean) RETURNING id",[id,proof.vehicle,options.confirmed_oem,normalize(options.confirmed_oem!),JSON.stringify(proof.sources),JSON.stringify({_scan_fitment:'verified',_fitment_sources:proof.sources}),me.id,proof.name,proof.category,admin]);
  if(!promoted.rows.length)fail('Artikal je izmijenjen. Osvježi prikaz.',409);
 }
 const r=await db.query("UPDATE parts_app.items SET estimates=jsonb_set(estimates,'{_enrichment}', COALESCE(estimates->'_enrichment','{}'::jsonb) || $2::jsonb) WHERE id=$1 AND (owner_id=$3 OR created_by=$3 OR $4::boolean) AND (COALESCE(estimates->'_enrichment'->>'status','') NOT IN ('pending','running') OR (estimates->'_enrichment'->>'updated_at')::timestamptz < now()-interval '2 minutes') RETURNING id",[id,JSON.stringify({status:'pending',updated_at:new Date().toISOString()}),me.id,admin]);
 if(!r.rows[0])fail('Obrada je već u toku ili artikal nije kod vas.',409);
 if(options.wait){await enrichItem(id,true);const item=(await db.query('SELECT id,name,category,vehicle,part_number,estimates,sources FROM parts_app.items WHERE id=$1',[id])).rows[0];return json({ok:true,item});}
 after(()=>enrichItem(id,true));return json({ok:true},202);
 }
 if(path.length===3&&path[0]==='items'&&path[2]==='details'&&method==='POST'){
  const id=uuid.parse(path[1]);
  const fields=partSchema.pick({part_number:true,name:true,vehicle:true,category:true,color:true});
  const input=z.object({details:fields,expected:fields,identity_confirmed:z.boolean().default(false)}).parse(await body(req));
  Object.assign(input.details,formatItemLabels(input.details));
  const result=await transaction(async c=>{
   const item=(await c.query('SELECT * FROM parts_app.items WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!item)fail('Artikal ne postoji.',404);
   if(!canChangePrice(me.username,me.id,item.owner_id)&&item.created_by!==me.id)fail('Podatke može urediti administrator, autor ili korisnik artikla.',403);
   if(item.status!=='available')fail('Podaci prodanog artikla se ne mijenjaju.',409);
   const keys=Object.keys(input.details) as (keyof typeof input.details)[];
   if(keys.some(key=>item[key]!==input.expected[key]))fail('Podaci su u međuvremenu promijenjeni. Otvorite artikal ponovo.',409);
   const identityChanged=keys.some(key=>key!=='color'&&item[key]!==input.details[key]);
   const estimates={...item.estimates};
   if(identityChanged){
    for(const key of ['EU_new','EU_used','BIH_new','BIH_used','_enrichment','_fitment_sources','_visual_vehicle','_comparables'])delete estimates[key];
    estimates._scan_fitment='pending';
   }
   if(input.identity_confirmed){
    if(input.details.vehicle==='Vozilo nije utvrđeno')fail('Unesite marku i model prije potvrde.');
    estimates._scan_fitment='manual';
    estimates._identity_confirmation={user_id:me.id,at:new Date().toISOString()};
   }
   const d=input.details;
   const saved=(await c.query('UPDATE parts_app.items SET part_number=$2,normalized=$3,name=$4,vehicle=$5,category=$6,color=$7,estimates=$8::jsonb,sources=$9::jsonb WHERE id=$1 RETURNING *',[id,d.part_number,normalize(d.part_number),d.name,d.vehicle,d.category,d.color,JSON.stringify(estimates),JSON.stringify(identityChanged?[]:item.sources)])).rows[0];
   await c.query("INSERT INTO parts_app.activity(user_id,item_id,action,details) VALUES($1,$2,'details',$3)",[me.id,id,JSON.stringify({previous:input.expected,current:d,identity_confirmed:input.identity_confirmed})]);
   return saved;
  });return json({item:result});
 }
 if(path.length===3&&path[0]==='items'&&path[2]==='price'&&method==='POST'){
  const id=uuid.parse(path[1]);
  const priceValue=z.number().finite().min(0).max(99999999).multipleOf(0.01);
  const input=z.object({price:priceValue,expected_price:priceValue}).parse(await body(req));
  await transaction(async c=>{
   const item=(await c.query('SELECT price,status,owner_id FROM parts_app.items WHERE id=$1 FOR UPDATE',[id])).rows[0];
   if(!item)fail('Artikal ne postoji.',404);
   if(!canChangePrice(me.username,me.id,item.owner_id))fail('Cijenu može promijeniti sistemski administrator ili korisnik kod kojeg je artikal.',403);
   if(item.status!=='available')fail('Artikal je već prodan.',409);
   if(Number(item.price)===input.price)return;
   if(Number(item.price)!==input.expected_price)fail('Cijena se u međuvremenu promijenila. Provjerite trenutni iznos.',409);
   await c.query('UPDATE parts_app.items SET price=$1 WHERE id=$2',[input.price,id]);
   await c.query("INSERT INTO parts_app.activity(user_id,item_id,action,details) VALUES($1,$2,'price',$3)",[me.id,id,JSON.stringify({previous_price:Number(item.price),price:input.price})]);
  });
  return json({price:input.price});
 }
 if(path.length===3&&path[0]==='items'&&path[2]==='owner'&&method==='POST'){
 const id=uuid.parse(path[1]);const input=z.object({owner_id:uuid,expected_owner_id:uuid}).parse(await body(req));
 if(input.owner_id!==me.id)fail('Objavljeni artikal možete označiti samo kod sebe.',403);
 await transaction(async c=>{
 const previous=(await c.query('SELECT owner_id,status FROM parts_app.items WHERE id=$1 FOR UPDATE',[id])).rows[0];
 if(!previous)fail('Artikal ne postoji.',404);
 if(previous.status!=='available')fail('Korisnik prodanog artikla se ne mijenja.',409);
 if(previous.owner_id===me.id)return;
 if(previous.owner_id!==input.expected_owner_id)fail('Korisnik artikla je u medjuvremenu promijenjen. Osvjezite listu.',409);
 await c.query('UPDATE parts_app.items SET owner_id=$1 WHERE id=$2',[me.id,id]);
 await c.query("INSERT INTO parts_app.activity(user_id,item_id,action,details) VALUES($1,$2,'owner',$3)",[me.id,id,JSON.stringify({previous_owner_id:previous.owner_id,owner_id:me.id})]);
 });return json({ok:true,owner_id:me.id,owner:me.username});
 }
 if(path[0]==='items'&&path[2]==='sell'&&method==='POST'){
 const id=uuid.parse(path[1]);const {price}=z.object({price:amount}).parse(await body(req));
 await transaction(async c=>{const r=await c.query("UPDATE parts_app.items SET status='sold',sold_price=$1,sold_by=$2,sold_at=now() WHERE id=$3 AND owner_id=$2 AND status='available' RETURNING name,part_number",[price,me.id,id]);if(!r.rows[0])fail('Dio je već prodan ili ne postoji.',409);await c.query("INSERT INTO parts_app.activity(user_id,item_id,action,details) VALUES($1,$2,'sold',$3)",[me.id,id,JSON.stringify({...r.rows[0],price})]);});return json({ok:true});
 }
 if(path[0]==='items'&&path[2]==='photos'&&method==='POST'){
 const id=uuid.parse(path[1]);if(Number(req.headers.get('content-length'))>4_000_000)fail('Fotografija je prevelika. Maksimalno 3 MB.',413);
 const bytesIn=await bounded(req,4_000_000);const parsedRequest=new Request(req.url,{method:'POST',headers:{'Content-Type':req.headers.get('content-type')||''},body:new Uint8Array(bytesIn)});const form=await parsedRequest.formData();const file=form.get('photo');if(!(file instanceof File)||file.size>3_000_000)fail('Odaberite sliku do 3 MB.');
 let bytes:Buffer, thumbnail:Buffer;
 try {
  bytes=await sharp(Buffer.from(await file.arrayBuffer()),{limitInputPixels:40_000_000})
   .rotate().resize(1600,1600,{fit:'inside',withoutEnlargement:true})
   .flatten({background:'#ffffff'}).jpeg({quality:86}).toBuffer();
  thumbnail=await makeThumbnail(bytes);
 } catch {fail('Format slike nije podržan. Koristite JPG, PNG ili WebP.');}
 const result=await transaction(async c=>{const item=await c.query('SELECT status FROM parts_app.items WHERE id=$1 FOR UPDATE',[id]);if(!item.rows[0])fail('Artikal ne postoji.',404);if(item.rows[0].status!=='available')fail('Fotografije prodanog artikla se ne mijenjaju.',409);const count=await c.query('SELECT count(*) FROM parts_app.photos WHERE item_id=$1',[id]);if(Number(count.rows[0].count)>=3)fail('Dozvoljene su najviše 3 fotografije.',409);const r=await c.query('INSERT INTO parts_app.photos(item_id,bytes,mime,thumbnail) VALUES($1,$2,$3,$4) RETURNING id',[id,bytes!,'image/jpeg',thumbnail!]);await c.query("INSERT INTO parts_app.activity(user_id,item_id,action) VALUES($1,$2,'photo')",[me.id,id]);return r.rows[0];});return json(result,201);
 }
 if(path.length===3&&path[0]==='photos'&&path[2]==='delete'&&method==='POST'){
  const photoId=uuid.parse(path[1]);
  const {item_id}=z.object({item_id:uuid}).parse(await body(req));
  await transaction(async c=>{
   const item=(await c.query('SELECT status,owner_id,created_by FROM parts_app.items WHERE id=$1 FOR UPDATE',[item_id])).rows[0];
   if(!item)fail('Artikal ne postoji.',404);
   if(!canChangePrice(me.username,me.id,item.owner_id)&&item.created_by!==me.id)fail('Nemate pravo obrisati ovu fotografiju.',403);
   if(item.status!=='available')fail('Fotografije prodanog artikla se ne mijenjaju.',409);
   const deleted=await c.query('DELETE FROM parts_app.photos WHERE id=$1 AND item_id=$2 RETURNING id',[photoId,item_id]);
   if(!deleted.rows.length)fail('Fotografija nije pronađena.',404);
   await c.query("INSERT INTO parts_app.activity(user_id,item_id,action,details) VALUES($1,$2,'photo_deleted',$3)",[me.id,item_id,JSON.stringify({photo_id:photoId})]);
  });
  return json({ok:true});
 }
 if(path.length===3&&path[0]==='photos'&&path[2]==='rotation'){
  const id=uuid.parse(path[1]);
  if(method==='GET'){
   const row=(await db.query('SELECT p.rotation,i.owner_id,i.created_by FROM parts_app.photos p JOIN parts_app.items i ON i.id=p.item_id WHERE p.id=$1',[id])).rows[0];
   if(!row)fail('Slika nije pronađena.',404);
   return json({rotation:row.rotation,can_rotate:canChangePrice(me.username,me.id,row.owner_id)||row.created_by===me.id});
  }
  if(method==='POST'){
   const input=z.object({direction:z.enum(['left','right']),expected_rotation:z.number().refine(n=>[0,90,180,270].includes(n))}).parse(await body(req));
   const rotation=await transaction(async c=>{
    const row=(await c.query('SELECT p.rotation,p.item_id,i.owner_id,i.created_by FROM parts_app.photos p JOIN parts_app.items i ON i.id=p.item_id WHERE p.id=$1 FOR UPDATE OF p',[id])).rows[0];
    if(!row)fail('Slika nije pronađena.',404);
    if(!canChangePrice(me.username,me.id,row.owner_id)&&row.created_by!==me.id)fail('Nemate pravo mijenjati ovu fotografiju.',403);
    if(row.rotation!==input.expected_rotation)fail('Slika je već rotirana. Osvježite prikaz i pokušajte ponovo.',409);
    const rotation=(row.rotation+(input.direction==='right'?90:270))%360;
    await c.query('UPDATE parts_app.photos SET rotation=$2 WHERE id=$1',[id,rotation]);
    await c.query("INSERT INTO parts_app.activity(user_id,item_id,action,details) VALUES($1,$2,'photo_rotation',$3)",[me.id,row.item_id,JSON.stringify({photo_id:id,rotation})]);
    return rotation;
   });return json({rotation});
  }
 }
 if(path.length===2&&path[0]==='photos'&&method==='GET'){
 const id=uuid.parse(path[1]);
 const download=req.nextUrl.searchParams.has('download');
 const thumb=!download&&req.nextUrl.searchParams.get('size')==='thumb';
 const result=thumb
  ? await db.query('SELECT thumbnail AS bytes,rotation FROM parts_app.photos WHERE id=$1',[id])
  : await db.query('SELECT bytes,mime,rotation FROM parts_app.photos WHERE id=$1',[id]);
 const photo=result.rows[0];
 if(!photo)fail('Slika nije pronađena.',404);
 const etag='"photo-v2-'+id+'-r'+photo.rotation+(thumb?'-thumb':'-full')+'"';
 const headers={'Cache-Control':'private, no-cache',ETag:etag,'X-Content-Type-Options':'nosniff'};
 if(req.headers.get('if-none-match')===etag)return new NextResponse(null,{status:304,headers});
 if(thumb&&!photo.bytes){
  const legacy=await db.query('SELECT bytes FROM parts_app.photos WHERE id=$1',[id]);
  photo.bytes=await makeThumbnail(legacy.rows[0].bytes);
  await db.query('UPDATE parts_app.photos SET thumbnail=$2 WHERE id=$1 AND thumbnail IS NULL',[id,photo.bytes]);
 }
 const mime=thumb?'image/jpeg':photo.mime;
 const extension=mime==='image/jpeg'?'jpg':'webp';
 if(photo.rotation)photo.bytes=await sharp(photo.bytes).rotate(photo.rotation).toBuffer();
 return new NextResponse(photo.bytes,{headers:{...headers,'Content-Type':mime,'Content-Disposition':download?'attachment; filename="dio-'+id+'.'+extension+'"':'inline'}});
 }
 if(route==='stats'&&method==='GET'){
 // Market estimates are stored in KM for both regions. Each available physical item contributes once.
 const {rows}=await db.query(`SELECT ${valuationFields} FROM parts_app.items`);
 const byNumber=new Map<string,typeof rows>(),byDescription=new Map<string,typeof rows>();
 const description=(r:Record<string,any>)=>r.category;
 for(const row of rows){
  if(!row.eligible)continue;
  if(!byNumber.has(row.normalized))byNumber.set(row.normalized,[]);
  byNumber.get(row.normalized)!.push(row);
  if(row.recent&&row.status==='sold'&&Number(row.sold_price)>0){
   const key=description(row);
   if(!byDescription.has(key))byDescription.set(key,[]);
   byDescription.get(key)!.push(row);
  }
 }
 const totals={available:0,sold:0,revenue:0,asking_total:0,inventory:0,valued_count:0,missing:0};
 for(const row of rows){
  if(row.status==='sold'){totals.sold++;totals.revenue+=Number(row.sold_price);continue;}
  totals.available++;totals.asking_total+=Number(row.price);
  const peers=[...(byNumber.get(row.normalized)||[]),...(byDescription.get(description(row))||[]).filter(r=>r.normalized!==row.normalized)];
  const comparison=comparisons(peers,row);
  const estimated=comparison.salesAverage||usedValue(row,comparison.reference,Number(row.bih)||comparison.bih,Number(row.eu)||comparison.eu);
  const displayed=estimated?(['exact','similar','bih_offers'].includes(comparison.salesAverage?.basis||'')?estimated.value:Math.round(estimated.value/10)*10):0;
  if(estimated){totals.inventory+=Math.round(displayed*100);totals.valued_count++;}else totals.missing++;
 }
 totals.inventory/=100;
 const cats=await db.query("SELECT category,count(*) FROM parts_app.items WHERE status='available' GROUP BY category ORDER BY category");const costs=(await db.query('SELECT goods,transport FROM parts_app.costs WHERE id=1')).rows[0];return json({...totals,categories:cats.rows,costs,profit:totals.revenue-Number(costs.goods)-Number(costs.transport)});
 }
 if(route==='costs'&&method==='POST'){
 const input=z.object({goods:amount,transport:amount}).parse(await body(req));await transaction(async c=>{await c.query('UPDATE parts_app.costs SET goods=$1,transport=$2 WHERE id=1',[input.goods,input.transport]);await c.query("INSERT INTO parts_app.activity(user_id,action,details) VALUES($1,'costs',$2)",[me.id,JSON.stringify(input)]);});return json({ok:true});
 }
 if(route==='activity'&&method==='GET')return json((await db.query(`SELECT a.*,u.username,i.name,i.part_number,i.vehicle FROM parts_app.activity a JOIN parts_app.users u ON u.id=a.user_id LEFT JOIN parts_app.items i ON i.id=a.item_id WHERE u.active AND lower(u.username)<>'administrator' AND NOT EXISTS (SELECT 1 FROM parts_app.users retired WHERE NOT retired.active AND lower(retired.username)=lower(a.details->>'username')) ORDER BY a.created_at DESC LIMIT 50`)).rows);
 fail('Nije pronađeno.',404);
 }catch(e:any){if(e instanceof z.ZodError)return json({error:'Provjerite unesene podatke. Obavezna polja, cijene i format moraju biti ispravni.'},400);if(e.code==='23505')return json({error:'Korisničko ime već postoji.'},409);if(e.code==='23503')return json({error:'Odabrani korisnik ili artikal ne postoji.'},400);if(e.status)return json({error:e.message},e.status);console.error('Parts API error:',e.code||e.name);return json({error:'Veza s bazom ili servisom trenutno nije dostupna. Pokušajte ponovo.'},503);}
}
export {handle as GET,handle as POST};

