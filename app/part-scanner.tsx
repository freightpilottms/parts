'use client';
import {useEffect,useRef,useState} from 'react';
import {Camera,Upload,ScanLine,LoaderCircle,X,Search} from 'lucide-react';
import {approximateMoney} from '@/lib/market-display';
import {itemOffers,usedOfferSummary} from '@/lib/used-offer-summary';
import {categories} from '@/lib/shared';
import type {VisualHints} from '@/lib/visual-search';

type Mark={kind:'OEM'|'Serijski broj'|'Druga oznaka',value:string};
function singleOem(marks:Mark[]){
 const distinct=new Map(marks.filter(mark=>mark.kind==='OEM').map(mark=>[mark.value.toUpperCase().replace(/[\s-]/g,''),mark]));
 return distinct.size===1?distinct.values().next().value:undefined;
}
type Source={title:string,url:string};
type Known={part_number:string,name:string,vehicle:string,category:typeof categories[number],origin:string,exact_number:boolean,conflict:boolean};
type Reading={review?:string,vehicleConfidence?:string,known?:Known[],name:string,vehicle:string,category:typeof categories[number],markings:Mark[],sources?:Source[],visual?:VisualHints,visualVehicle?:string};
type VisualMatch={vehicle:string,features:string,source:Source,image?:string};
type Match={name:string,vehicle:string,features?:string,sources:Source[],category?:Reading['category'],part_number?:string};
export type ScanDraft={files:File[],research?:any,researchOem:boolean,number:string,reading:Reading,hasOem:boolean,identityConfirmed:boolean};

export default function PartScanner({prepare,onAccept}:{prepare:(f:File)=>Promise<File>,onAccept:(draft:ScanDraft)=>void}){
 const camera=useRef<HTMLInputElement>(null),gallery=useRef<HTMLInputElement>(null);

 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[files,setFiles]=useState<File[]>([]);
 const [reading,setReading]=useState<Reading|null>(null),[number,setNumber]=useState(''),[hasOem,setHasOem]=useState(false);
 const [details,setDetails]=useState<File[]>([]);
 const file=files[0];
 const [previews,setPreviews]=useState<string[]>([]),[research,setResearch]=useState<any>(null);
 useEffect(()=>setResearch(null),[number]);
 const [detailFile,setDetailFile]=useState<File|null>(null),[match,setMatch]=useState<Match|null>(null);
 const [checking,setChecking]=useState(false),[checked,setChecked]=useState(false),[accepted,setAccepted]=useState(false);
 const [pages,setPages]=useState<Source[]>([]);
 const [visualMatch,setVisualMatch]=useState<VisualMatch|null>(null),[comparing,setComparing]=useState(false);
 const [visualError,setVisualError]=useState('');
 const [knownChoice,setKnownChoice]=useState<Known|null>(null),[knownConfirmed,setKnownConfirmed]=useState(false);
 const [visualRequested,setVisualRequested]=useState(false);
 const hints=reading?.visual;
 const exact=hasOem&&number.trim().length>=3?number.trim():'';
 const ready=Boolean(reading);
 useEffect(()=>{
  setMatch(null);setAccepted(false);setChecked(false);setChecking(false);
  if(!ready||!detailFile||!exact||reading?.known?.some(k=>k.exact_number&&!k.conflict))return;
  const controller=new AbortController();
  setChecking(true);
  const timer=setTimeout(async()=>{
   try{
    const res=await fetch('/api/lookup?mode=scan&number='+encodeURIComponent(exact),{signal:controller.signal});
    if(!res.ok)throw Error();
    const data=await res.json();
    const result=exact&&data.verified?data:null;
    if(!controller.signal.aborted){
     setMatch(result);
     setAccepted(false);
    }
   }catch{/* The first visual reading remains available. */}
   finally{if(!controller.signal.aborted){setChecking(false);setChecked(true);}}
  },exact?300:0);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[ready,detailFile,exact,reading?.known]);
 useEffect(()=>{
  setVisualMatch(null);setPages([]);setComparing(false);setVisualError('');
  if(!detailFile||!hints||!visualRequested)return;
  const controller=new AbortController();
  const query=new URLSearchParams({mode:'visual',part:hints.part,side:hints.side});
  hints.models.forEach(model=>query.append('model',model));
  setComparing(true);
  async function compare(){
   try{
    const response=await fetch('/api/scan?'+query,{method:'POST',body:detailFile,signal:controller.signal});
    if(!response.ok)throw Error();
    const data=await response.json();
    if(!controller.signal.aborted){setPages(data.pages||[]);setVisualMatch(data.match||null);}
   }catch{if(!controller.signal.aborted)setVisualError('Poređenje s kataloškim fotografijama trenutno nije dostupno.');}
   finally{if(!controller.signal.aborted)setComparing(false);}
  }
  void compare();return ()=>controller.abort();
 },[detailFile,hints,exact,reading?.known,visualRequested]);
 useEffect(()=>{
  const urls=files.map(file=>URL.createObjectURL(file));setPreviews(urls);return ()=>urls.forEach(url=>URL.revokeObjectURL(url));
 },[files]);
 function resetReading(){setReading(null);setResearch(null);setDetailFile(null);setKnownChoice(null);setKnownConfirmed(false);setVisualRequested(false);setNumber('');setHasOem(false);}
 async function addPhotos(input:HTMLInputElement){
  const incoming=Array.from(input.files||[]);input.value='';if(!incoming.length)return;
  if(files.length+incoming.length>3){setError('Možete dodati najviše 3 fotografije.');return;}
  setBusy(true);setError('');
  try{const prepared=await Promise.all(incoming.map(prepare));setFiles(current=>[...current,...prepared]);setDetails(current=>[...current,...incoming.map((source,i)=>source.size<=3_000_000&&['image/jpeg','image/png','image/webp'].includes(source.type)?source:prepared[i])]);resetReading();}
  catch(e){setError(e instanceof Error?e.message:'Slike nije moguće dodati.');}finally{setBusy(false);}
 }
 async function scan(){
  if(!files.length)return;setError('');setBusy(true);resetReading();
  try{
   const form=new FormData();details.forEach(file=>form.append('photos',file));
   const response=await fetch('/api/scan',{method:'POST',body:form});const result=await response.json();
   if(!response.ok)throw Error(result.error||'Očitavanje nije uspjelo.');
   const oem=singleOem(result.markings);setDetailFile(details[0]);setReading(result);setNumber(oem?.value||'');setHasOem(Boolean(oem));
  }catch(e){setError(e instanceof Error?e.message:'Očitavanje nije uspjelo.');}finally{setBusy(false);}
 }
 async function searchInternet(){
  if(!reading)return;setBusy(true);setError('');
  try{const response=await fetch('/api/scan/research',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:knownChoice?.name||reading.name,vehicle:knownChoice?.vehicle||visualMatch?.vehicle||reading.vehicle,category:knownChoice?.category||reading.category,number,oem:hasOem||knownConfirmed})});const data=await response.json();if(!response.ok)throw Error(data.error||'Pretraga nije uspjela.');setResearch(data);}
  catch(e){setError(e instanceof Error?e.message:'Pretraga nije uspjela.');}finally{setBusy(false);}
 }
 const foundOffers=itemOffers({estimates:{_enrichment:{offers:research?.reference_offers||[]}},sources:research?.sources||[]});
 const prices=usedOfferSummary(foundOffers);
 function accept(){
  if(!file)return;
  const useMatch=Boolean(accepted&&match&&exact&&match.part_number===exact.toUpperCase().replace(/[^A-Z0-9]/g,''));
  const useKnown=knownConfirmed&&knownChoice&&!knownChoice.conflict&&knownChoice.part_number===number.trim();
  const identity=useKnown?knownChoice:useMatch?match:null;
  onAccept({files,research,researchOem:hasOem||knownConfirmed,identityConfirmed:Boolean(useKnown),number:number.trim()||'INT-'+crypto.randomUUID().slice(0,13).toUpperCase(),
   hasOem:useMatch||Boolean(useKnown),reading:reading?{...reading,visualVehicle:visualMatch?.vehicle||reading.vehicle,vehicle:identity?identity.vehicle:visualMatch?.vehicle||reading.vehicle,
    name:identity?identity.name:reading.name,category:identity?.category||reading.category,
    sources:useMatch&&match?match.sources:[]}:{name:'',vehicle:'',category:'Ostali dijelovi',markings:[]}});
 }
 return <div className="part-scanner">
  <p className="muted">Dodajte najviše 3 fotografije: cijeli dio s jedne strane, cijeli dio s druge strane i etiketu ili utisnuti broj dijela, ako postoji. Možete pokrenuti prepoznavanje i sa samo jednom slikom.</p>
  <div className="scan-actions"><button type="button" className="secondary" disabled={busy||files.length>=3} onClick={()=>camera.current?.click()}><Camera size={17}/>{files.length?'Uslikaj još jednu':'Uslikaj dio'}</button><button type="button" className="secondary" disabled={busy||files.length>=3} onClick={()=>gallery.current?.click()}><Upload size={17}/>Dodaj slike</button></div>
  <input ref={camera} type="file" hidden accept="image/*" capture="environment" onChange={e=>void addPhotos(e.currentTarget)}/>
  <input ref={gallery} type="file" hidden multiple accept="image/*" onChange={e=>void addPhotos(e.currentTarget)}/>
  {!!previews.length&&<div className="scan-thumbnails">{previews.map((url,i)=><div key={url}><img src={url} alt={'Fotografija dijela '+(i+1)}/><button type="button" className="icon-button" aria-label={'Ukloni fotografiju '+(i+1)} disabled={busy} onClick={()=>{setFiles(files.filter((_,index)=>index!==i));setDetails(details.filter((_,index)=>index!==i));resetReading();}}><X size={16}/></button></div>)}</div>}
  {!!files.length&&!reading&&<button type="button" className="primary full" disabled={busy} onClick={()=>void scan()}><ScanLine size={17}/>{files.length===1?'Prepoznaj iz jedne slike':'Prepoznaj iz '+files.length+' slike'}</button>}
  {busy&&<p role="status"><LoaderCircle size={16} className="spin"/> Obrada fotografija i podataka…</p>}
  {error&&<p role="alert" className="error">{error}</p>}
  {reading&&!busy&&<><div className="scan-match"><strong>{knownChoice?.name||reading.name||'Dio nije prepoznat'}</strong><span>{knownChoice?.vehicle||reading.vehicle||'Vozilo još nije pouzdano utvrđeno'}</span><span>Broj: {number||'Nije očitan — možete dodati fotografiju oznake'}</span><small>{reading.review}</small></div>
    {!!reading.known?.length&&<div className="scan-match"><strong>Poznati dijelovi iz skladišta i kataloga</strong><p>Prijedlozi prema očitanom broju ili vozilu i kategoriji. Uporedite stranu, godište, otvore i izvedbu; sličan izgled sam ne potvrđuje OEM.</p>{reading.known.map((known,i)=><button type="button" className="secondary" key={known.part_number+known.vehicle+i} disabled={known.conflict} onClick={()=>{setKnownChoice(known);setKnownConfirmed(false);setNumber(known.part_number);setHasOem(false);}}>{known.name} · {known.vehicle} · {known.part_number}{known.conflict?' — druga strana, tip ili izvedba':known.exact_number?' — očitani broj':''}</button>)}{knownChoice&&<button type="button" className="secondary" onClick={()=>{setKnownChoice(null);setKnownConfirmed(false);setNumber('');setHasOem(false);}}>Nastavi bez ove reference</button>}{knownChoice&&<label><input type="checkbox" checked={knownConfirmed} onChange={e=>setKnownConfirmed(e.target.checked)}/> Provjerio/la sam da je ovo isti dio i varijanta. Preuzmi poznati broj, naziv i vozilo.</label>}</div>}
    <p className="muted">Prvo provjerite marku, model i naziv dijela. Slike i cijene dopunjavaju se nakon spremanja ili ih možete potražiti odmah.</p>
    <button type="button" className="secondary full" disabled={busy||!(knownChoice?.vehicle||visualMatch?.vehicle||reading.vehicle)} onClick={()=>void searchInternet()}><Search size={17}/>Pretraži internet</button>
    {research&&<div className="scan-match"><strong>Rezultati internet pretrage</strong>{research.photos_reference?.length>0&&<div className="scan-thumbnails">{research.photos_reference.slice(0,3).map((url:string)=><a key={url} href={url} target="_blank" rel="noreferrer"><img src={url} alt="Referentna slika dijela"/></a>)}</div>}{prices.eu&&<p>EU polovno · {approximateMoney(prices.eu.value,'EU')}</p>}{prices.bih&&<p>BiH polovno · {approximateMoney(prices.bih.value,'BIH')}</p>}{foundOffers.map((o:any)=><a key={o.link.url} href={o.link.url} target="_blank" rel="noreferrer">{o.link.site} · {o.condition==='used'?'Polovno':'Novo'} · {o.price} {o.currency}</a>)}{!foundOffers.length&&!research.photos_reference?.length&&<p>Nema potvrđenih slika ili cijena za ovaj dio.</p>}</div>}
    {checking&&<p role="status">Provjeravam OEM broj…</p>}
    {!comparing&&hints&&!visualMatch&&<button type="button" className="secondary" onClick={()=>setVisualRequested(true)}>Dodatno provjeri model prema obliku</button>}
    {comparing&&<p role="status">Poredim oblik dijela s kataloškim fotografijama…</p>}
    {visualError&&<p role="status">{visualError}</p>}
    {visualMatch&&<div className="scan-match"><strong>Vozilo prema fotografiji · {visualMatch.vehicle}</strong>
     <p>{visualMatch.features}</p>
     <a href={visualMatch.source.url} target="_blank" rel="noreferrer">{visualMatch.image&&<img src={visualMatch.image} alt="Dio na referentnoj fotografiji" width={160} style={{maxWidth:'100%',height:'auto'}}/>}Uporedi s oglasom</a></div>}
    {!visualMatch&&Boolean(hints?.models.length)&&<p><strong>Mogući modeli po izgledu</strong><br/>{hints?.models.join(' · ')}</p>}
    {hints&&!exact&&!reading.known?.length&&!comparing&&!visualMatch&&!visualError&&<p>Nema dovoljno jasnog podudaranja. Pokušaj fotografijom cijelog dijela iz drugog ugla.</p>}
    {pages.length>0&&<div className="scan-match"><strong>Stranice s podudarnim fotografijama</strong>
     {pages.map(s=><a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}</div>}
    {exact&&match?.part_number===exact.toUpperCase().replace(/[^A-Z0-9]/g,'')&&match&&<div className="scan-match"><strong>Model iz kataloga</strong>
     <p>{match.name} · {match.vehicle}</p>
     {match.sources.map(s=><a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}
     <label><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/> Oznaka na ovom dijelu odgovara broju {exact} i prikazanom dijelu</label></div>}
    {checked&&!match&&<p>Katalog nije potvrdio OEM. Provjerite prijedloge iz skladišta, dodajte fotografiju oznake ili nastavite s okvirnom procjenom.</p>}
    {reading.markings.length>0&&<p>Provjeri oznake sa slike. Odaberi broj pod kojim želiš voditi artikal.</p>}
    {reading.markings.map((mark,i)=><div className="scan-mark" key={i}>
     <button type="button" aria-pressed={number===mark.value} onClick={()=>{setKnownChoice(null);setKnownConfirmed(false);setNumber(mark.value);setHasOem(mark.kind==='OEM');}}>{mark.kind} · {mark.value}</button>
     <button type="button" aria-label={'Ukloni oznaku '+mark.value} onClick={()=>{setReading({...reading,markings:reading.markings.filter((_,j)=>j!==i)});if(number===mark.value){setNumber('');setHasOem(false);}}}>Ukloni</button>
    </div>)}
    <label className="field"><span>Broj za evidenciju</span><input value={number} minLength={3} maxLength={60} placeholder="Bez broja dodjeljuje se interna oznaka" onChange={e=>{setKnownChoice(null);setKnownConfirmed(false);setNumber(e.target.value);setHasOem(false);}}/></label>
    {number&&<label><input type="checkbox" checked={hasOem} onChange={e=>setHasOem(e.target.checked)}/> Potvrđujem da je ovo OEM broj</label>}
  </>}
  {file&&!busy&&<button type="button" className="primary full" disabled={Boolean(knownChoice&&!knownConfirmed)||Boolean(number.trim())&&number.trim().replace(/[^a-z0-9]/gi,'').length<3} onClick={accept}><ScanLine size={17}/> {reading?'Nastavi na unos':'Nastavi ručno sa slikom'}</button>}
 </div>;
}
