'use client';
import {useState,useEffect,useRef,useCallback} from 'react';
import {Search,Plus,ArrowUpRight,Package,SlidersHorizontal,ChevronLeft,ChevronRight,ChevronDown,X,Camera,Upload,ImageIcon,LogOut,Users,Check,ArrowRight,Box,TrendingUp,Wallet,Layers,Copy,Download,ZoomIn,ZoomOut,ExternalLink,LoaderCircle,ShieldCheck,Car,History,Settings2,FileSpreadsheet,Printer,Pencil,Trash2} from 'lucide-react';
import PartScanner from './part-scanner';
import CategoryInventory from './category-inventory';
import InstallApp from './install-app';
import ReferenceImage from './reference-image';
import PhotoViewer from './photo-viewer';
import {inventoryCategories as categories,money,formatPartNumber,accountRole,canChangePrice} from '@/lib/shared';
import {usedValue} from '@/lib/used-value';
import {priceComparison} from '@/lib/price-comparison';
import {itemOffers,usedOfferSummary,pricedListingOffers,selectedListingOffers,newOfferReference} from '@/lib/used-offer-summary';
import {offerLink} from '@/lib/offer-links';
import {marketAmount,marketMoney,approximateMoney,listingMoney,categoryLabel} from '@/lib/market-display';
type Row=Record<string,any>;
const vehicleLabel=(text:string)=>text.charAt(0).toLocaleUpperCase('bs')+text.slice(1).toLocaleLowerCase('bs');
async function api(path:string,data?:unknown){const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const value=await r.json();if(!r.ok)throw Error(value.error||'Zahtjev nije uspio.');return value;}
async function shrink(file:File){
 if(!file.type.startsWith('image/'))throw Error('Odaberite fotografiju.');
 if(file.size>20_000_000)throw Error('Izvorna slika je prevelika (maksimalno 20 MB).');
 // Small originals fit within the upload limit. The API handles JPEG conversion.
 if(file.size<=400_000)return file;
 const bitmap=await createImageBitmap(file);
 const canvas=document.createElement('canvas');
 try{
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));
  canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const context=canvas.getContext('2d',{alpha:false})!;
  context.fillStyle='#fff';
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
 }finally{bitmap.close();}
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(
  value=>value?resolve(value):reject(Error('Slika se ne može obraditi.')),'image/jpeg',0.86));
 return new File([blob],'fotografija.jpg',{type:'image/jpeg'});
}
async function upload(id:string,file:File){const form=new FormData();form.append('photo',file);const r=await fetch(`/api/items/${id}/photos`,{method:'POST',body:form});const out=await r.json();if(!r.ok)throw Error(out.error);return out;}
function Modal({title,subtitle,children,onClose,headerActions,wide=false}:{title:string,subtitle?:string,children:React.ReactNode,onClose:()=>void,headerActions?:React.ReactNode,wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const dialog=ref.current;
  dialog?.showModal();
  const first=dialog?.querySelector<HTMLInputElement>('[data-first-field]');
  first?.focus({preventScroll:true});
  return ()=>dialog?.close();
 },[]);
 return <dialog ref={ref} aria-label={title} className={wide?'modal modal-shell wide':'modal modal-shell'}
   onCancel={event=>{event.preventDefault();onClose();}}
   onClick={event=>{
    if(event.target!==event.currentTarget)return;
    const box=event.currentTarget.getBoundingClientRect();
    if(event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)onClose();
   }}>
   <div className="modal-head"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><div className="modal-head-actions">{headerActions}<button type="button" className="icon-button" aria-label="Zatvori" onClick={onClose}><X size={20}/></button></div></div>{children}
 </dialog>;
}
function Field({label,children}:{label:string,children:React.ReactNode}){return <label className="field"><span>{label}</span>{children}</label>;}
function Enrichment({item,onRetry,canRetry,busy=false}:{item:Row,onRetry:(confirmedOem?:string)=>void,canRetry:boolean,busy?:boolean}){
 const [local,setLocal]=useState<{key:string,data:Row}|null>(null);
 const params=new URLSearchParams({number:item.part_number||'',name:item.name||'',vehicle:item.vehicle||'',category:item.category||''});
 if(item.id && !item.quick_ready)params.set('id',item.id);
 params.set('market_updated',item.estimates?._comparables?.updated_at||item.estimates?._enrichment?.updated_at||'');
 const key=params.toString();
 const skipLocal=!item.part_number||item.part_number.trim().length<3||item.estimates?._scan_fitment==='pending'||(item.scan_entry&&!item.enrich_after_save);
 useEffect(()=>{
  if(skipLocal)return;
  const controller=new AbortController();
  const timer=setTimeout(async()=>{
   try{
    const response=await fetch('/api/valuation?'+key,{signal:controller.signal});
    if(response.ok){const data=await response.json();if(!controller.signal.aborted)setLocal({key,data});}
   }catch{/* The external valuation is independent of inventory history. */}
  },250);
  return ()=>{clearTimeout(timer);controller.abort();};
 },[key,skipLocal]);
 const comparison=!skipLocal&&local?.key===key?local.data:null;
 const confirmed=(region:string)=>item.estimates?.[region]?.basis==='verified_original_oem'?Number(item.estimates[region].value):0;
 const [confirmedNumber,setConfirmedNumber]=useState('');
 const meta=item.estimates?._enrichment;
 const offers=itemOffers(item);
 const visibleOffers=selectedListingOffers(offers);
 const summary=usedOfferSummary(item.estimates?._scan_fitment==='pending'?[]:offers);
 const euNew=newOfferReference(offers,'EU');
 const bihNew=newOfferReference(offers,'BIH');
 const estimate=summary.estimate||usedValue(item,comparison?.reference||null,confirmed('BIH_used')||comparison?.bih||0,confirmed('EU_used')||comparison?.eu||0);
 const pending=['pending','running'].includes(meta?.status);
 const stale=pending&&Date.now()-Date.parse(meta.updated_at)>120000;
 return <section className="enrichment-section" aria-label="Referentne slike i OEM cijene">
 {item.estimates?._scan_fitment==='pending'&&<><p className="info-box">Podaci sa skeniranja još nisu potvrđeni. Okvirna vrijednost koristi naziv i prodajnu cijenu; potvrđene OEM ponude vode se odvojeno. Podatke možete ispraviti kroz „Uredi podatke”.</p>{canRetry&&<><label className="field">OEM broj s fizičkog dijela<input value={confirmedNumber} onChange={e=>setConfirmedNumber(e.target.value)} maxLength={60}/></label><button type="button" className="secondary full" disabled={busy||confirmedNumber.trim().length<3} onClick={()=>onRetry(confirmedNumber.trim())}>Provjeri OEM broj i procijeni</button></>}</>}
 {item.estimates?._fitment_sources?.length>0&&<details className="sources"><summary>Izvori za model vozila · {item.part_number}</summary>{item.estimates._fitment_sources.map((s:Row)=><a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title}</a>)}</details>}
 {pending&&!stale&&<p className="info-box" role="status">Slike i OEM cijene se dopunjavaju u pozadini...</p>}
 {meta?.status==='partial'&&<p className="info-box">{summary.estimate?'Procjena vrijednosti je dopunjena.':euNew||bihNew?'Pronađene su cijene novih dijelova; uzorak cijene polovnog dijela još nije pronađen.':'Uzorak cijene još nije pronađen.'}{!meta.images?.length?' Referentna slika još nije pronađena.':''}</p>}
 {(meta?.status==='failed'||stale)&&<p className="info-box">{stale||meta?.reason==='timeout'?'Servis nije završio dopunu na vrijeme.':meta?.reason==='identity'?'Internet izvori nisu dovoljno potvrdili podudaranje za dopunu slika i cijena. Uneseni naziv i vozilo ostaju sačuvani.':meta?.reason==='rate'?'Servis je ograničio pretrage. Pokušajte kasnije.':meta?.reason==='provider'?'AI servis trenutno nije dostupan.':'Dopuna nije završena.'} Artikal je sačuvan.</p>}
 {meta?.images?.length>0&&<ReferenceImage key={meta.updated_at} urls={meta.images} name={item.name}/>}
 <div className="valuation-summary"><div className="estimate-grid">
 <div><span>EU polovno</span><strong>{summary.eu?approximateMoney(summary.eu.value,'EU'):'Nema podataka'}</strong>{summary.eu&&<small>{summary.eu.count===1?'1 ponuda · orijentir':'Prosjek '+summary.eu.count+' prikazane ponude'}</small>}</div>
 <div><span>BiH polovno</span><strong>{estimate?approximateMoney(estimate.value,'BIH'):'Nema podataka'}</strong>{estimate&&<small>{summary.bih&&!summary.bih.approximate?'Najskuplja pronađena ponuda':'Okvirna procjena'}</small>}</div>
 <div><span>EU novo</span><strong>{euNew?approximateMoney(euNew.value,'EU'):'Nema podataka'}</strong>{euNew&&<small>Orijentir za novi dio</small>}</div>
 <div><span>BiH novo</span><strong>{bihNew?approximateMoney(bihNew.value,'BIH'):'Nema podataka'}</strong>{bihNew&&<small>Orijentir za novi dio</small>}</div>
 </div>
 {estimate&&<div className="info-box valuation-note"><div className="valuation-copy"><span className="valuation-title">Procijenjena vrijednost polovnog dijela</span><strong className="valuation-amount">{approximateMoney(estimate.value,'BIH')}</strong><p title={estimate.reason}>{estimate.reason}</p></div></div>}</div>
 {visibleOffers.length>0&&<details className="sources found-offers" open><summary>Pronađene ponude ({visibleOffers.length})</summary><div className="offer-list">{visibleOffers.map((offer:Row,i:number)=><a className="offer-row" title={[offer.market,offer.condition==='new'?'Novo':'Polovno',offer.comparison?'Sličan dio':offer.verified_original_oem?'OEM':'OEM nepotvrđen',listingMoney(Number(offer.price),offer.currency),offer.link.site].filter(Boolean).join(' · ')} key={offer.link.url+i} href={offer.link.url} target="_blank" rel="noreferrer"><span className="offer-description"><span className="offer-label">{offer.market==='BIH'?'BiH':offer.market} · {offer.condition==='new'?'Novo':'Polovno'}{offer.comparison?' · Sličan dio':offer.verified_original_oem&&offer.price_verified!==false?' OEM':' · OEM nepotvrđen'}</span><span className="offer-price"> · {offer.price_basis==='search_reference'?'≈ ':''}{listingMoney(Number(offer.price),offer.currency)}</span></span><span className="offer-site" title={offer.link.site}><span className="offer-site-name">{offer.link.site}</span><ExternalLink size={13}/></span></a>)}</div></details>}
 {canRetry&&item.estimates?._scan_fitment!=='pending'&&(!item.part_number?.startsWith('INT-')||item.estimates?._scan_fitment==='manual')&&<button type="button" className="secondary full internet-search-button" disabled={busy||(pending&&!stale)} onClick={()=>onRetry()}>{busy||pending&&!stale?<LoaderCircle className="spin" size={16}/>:<Search size={16}/>}<span>{busy||pending&&!stale?'Pretraživanje...':'Pretraži Internet'}</span></button>}
 </section>;
}
export default function Home(){
 const [me,setMe]=useState<Row|null>(null),[initial,setInitial]=useState(true),[error,setError]=useState(''),[toast,setToast]=useState(''),[busy,setBusy]=useState(false);
 const [items,setItems]=useState<Row[]>([]),[total,setTotal]=useState(0),[stats,setStats]=useState<Row|null>(null),[users,setUsers]=useState<Row[]>([]),[activity,setActivity]=useState<Row[]>([]);
 const [make,setMake]=useState(''),[model,setModel]=useState('');
 const [vehicleOptions,setVehicleOptions]=useState<{make:string,models:string[]}[]>([]);
 const models=[...new Set(vehicleOptions.filter(v=>!make||v.make===make).flatMap(v=>v.models))].sort((a,b)=>a.localeCompare(b,'bs',{numeric:true}));
 const [status,setStatus]=useState('available'),[q,setQ]=useState(''),[query,setQuery]=useState(''),[category,setCategory]=useState(''),[owner,setOwner]=useState(''),[sort,setSort]=useState('newest'),[page,setPage]=useState(1),[pageSize,setPageSize]=useState(50),[loading,setLoading]=useState(false);
 const [categoryDetail,setCategoryDetail]=useState('');
 const [partNumber,setPartNumber]=useState(''),[draft,setDraft]=useState<Row|null>(null),[files,setFiles]=useState<File[]>([]),[fileUrls,setFileUrls]=useState<string[]>([]),[selected,setSelected]=useState<Row|null>(null),[photo,setPhoto]=useState<{item:Row,index:number}|null>(null),[sale,setSale]=useState<Row|null>(null),[showCosts,setShowCosts]=useState(false),[showUsers,setShowUsers]=useState(false),[passwordDialog,setPasswordDialog]=useState(false),[createdId,setCreatedId]=useState<string|null>(null);
 const [scanning,setScanning]=useState(false);
 const [photoVersions,setPhotoVersions]=useState<Record<string,number>>({});
 const photoUrl=(id:string,thumb=false)=>'/api/photos/'+id+'?v='+(photoVersions[id]||0)+(thumb?'&size=thumb':'');
 const draftUpload=useRef<HTMLInputElement>(null),draftCamera=useRef<HTMLInputElement>(null),photoUpload=useRef<HTMLInputElement>(null),photoCamera=useRef<HTMLInputElement>(null);
 const notify=(s:string)=>{setToast(s);setTimeout(()=>setToast(''),5000);};
 useEffect(()=>{api('me').then(setMe).catch(()=>{}).finally(()=>setInitial(false));},[]);
 useEffect(()=>{const timer=setTimeout(()=>{setQuery(q);setPage(1);},250);return()=>clearTimeout(timer);},[q]);
 useEffect(()=>{const urls=files.map(f=>URL.createObjectURL(f));setFileUrls(urls);return()=>urls.forEach(URL.revokeObjectURL);},[files]);
 const loadSummary=useCallback(async()=>{const [s,u,a]=await Promise.all([api('stats'),api('users'),api('activity')]);setStats(s);setUsers(u);setActivity(a);},[]);
 const loadItems=useCallback(async()=>{const result=await api('items?'+new URLSearchParams({q:query,status,category,owner,make,model,sort,page:String(page),page_size:String(pageSize)}));setItems(result.items);setVehicleOptions(result.vehicleOptions||[]);setSelected(current=>current?(result.items.find((i:Row)=>i.id===current.id)||current):null);setTotal(result.total);setPage(result.page);},[query,status,category,owner,make,model,sort,page,pageSize]);
 useEffect(()=>{if(!me||me.must_change)return;setLoading(true);let live=true;api('items?'+new URLSearchParams({q:query,status,category,owner,make,model,sort,page:String(page),page_size:String(pageSize)})).then(r=>{if(live){setItems(r.items);setVehicleOptions(r.vehicleOptions||[]);setTotal(r.total);setPage(r.page);}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[me,query,status,category,owner,make,model,sort,page,pageSize]);
 useEffect(()=>{if(me&&!me.must_change)loadSummary().catch(e=>setError(e.message));},[me,loadSummary]);
 const enriching=items.some(i=>['pending','running'].includes(i.estimates?._enrichment?.status));
 useEffect(()=>{if(!enriching)return;let active=true;const timer=setInterval(()=>{if(active&&document.visibilityState==='visible')Promise.all([loadItems(),loadSummary()]).catch(()=>{});},5000);return()=>{active=false;clearInterval(timer);};},[enriching,loadItems,loadSummary]);
 useEffect(()=>{
  if(!me||me.must_change)return;
  let active=true;
  const tick=()=>{if(active&&document.visibilityState==='visible')api('enrichment/next',{}).then(result=>{if(active&&result.status==='processed')return Promise.all([loadItems(),loadSummary()]);}).catch(()=>{});};
  const first=setTimeout(tick,15000),timer=setInterval(tick,60000);
  return()=>{active=false;clearTimeout(first);clearInterval(timer);};
 },[me,loadItems,loadSummary]);
 async function task(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();}catch(e:any){setError(e.message);}finally{setBusy(false);}}
 async function deletePhoto(){
  if(!photo||busy)return;
  const {item,index}=photo;
  const id=item.photos[index];
  if(!id||!window.confirm('Obrisati fotografiju '+(index+1)+' od '+item.photos.length+' za artikal „'+item.name+'”?'))return;
  await task(async()=>{
   await api('photos/'+id+'/delete',{item_id:item.id});
   const photos=item.photos.filter((value:string)=>value!==id);
   setPhoto({item:{...item,photos},index:Math.max(0,Math.min(index,photos.length-1))});
   setSelected(current=>current?.id===item.id?{...current,photos}:current);
   notify('Fotografija je obrisana.');
   await refresh();
  });
 }
 async function refresh(){await Promise.all([loadItems(),loadSummary()]);}
 function blank(){setError('');setDraft({part_number:formatPartNumber(partNumber),name:'',vehicle:'',category:categories[0],color:'',owner_id:me?.id,price:'',estimates:{},sources:[],message:'Ručni unos — provjerite OEM broj i kompatibilnost.'});setFiles([]);setCreatedId(null);}
 async function search(e:React.FormEvent){e.preventDefault();
  const term=partNumber.trim();
  if(!/\d/.test(term)||/(?:^|\s)\p{L}{3,}(?:\s|$)/u.test(term)&&!/^(?:[a-z]{2,4}[- ]*)?\d{4,}(?:[- ]*[a-z]{1,4})?$/i.test(term)){
   setQ(term);setQuery(term);setMake('');setModel('');setCategory('');setOwner('');setStatus('all');setPage(1);setError('');
   document.querySelector('.inventory')?.scrollIntoView({behavior:'smooth'});return;
  }
  await task(async()=>{const found=await api('lookup?mode=identity&number='+encodeURIComponent(partNumber));setDraft({...found,quick_ready:Boolean(found.name&&found.vehicle),part_number:formatPartNumber(partNumber),color:'',owner_id:me!.id,price:found.price??'',estimates:found.estimates||{}});setFiles([]);setCreatedId(null);});}
 async function refreshDraft(){if(!draft)return;await task(async()=>{
  if(draft.scan_entry){
   const found=await api('scan/research',{name:draft.name,vehicle:draft.vehicle,category:draft.category,number:draft.part_number,oem:!!draft.research_oem});
   setDraft({...draft,estimates:found.estimates||{},photo:found.photo,photos_reference:found.photos_reference||[],reference_offers:found.reference_offers||[],sources:[...(draft.sources||[]),...(found.sources||[])].filter((s,i,all)=>all.findIndex(x=>x.url===s.url)===i).slice(0,12),message:found.message||'Pretraga je završena. Provjerite pronađene reference.'});return;
  }
  const found=await api('lookup?number='+encodeURIComponent(draft.part_number)+'&refresh=1&mode=full');setDraft({...draft,...found,name:found.name||draft.name,vehicle:found.vehicle||draft.vehicle,part_number:draft.part_number,color:draft.color,owner_id:draft.owner_id,price:draft.price,enrich_after_save:true});});}
 async function addFiles(list:FileList|null){if(!list)return;await task(async()=>{if(files.length+list.length>3)throw Error('Možete dodati najviše 3 fotografije.');setFiles([...files,...await Promise.all(Array.from(list).map(shrink))]);});}
 async function publish(e:React.FormEvent){e.preventDefault();await task(async()=>{let id=createdId;if(!id){const result=await api('items',draft);id=result.id;setCreatedId(id);}let remaining=[...files];try{for(const file of files){await upload(id!,file);remaining=remaining.slice(1);setFiles(remaining);}}catch(e:any){await refresh();throw Error('Artikal je objavljen, ali neke slike nisu učitane. Pritisnite „Dovrši fotografije” za ponovni pokušaj. '+e.message);}setDraft(null);setCreatedId(null);setFiles([]);setPartNumber('');setStatus('available');setPage(1);await refresh();notify('Artikal je uspješno objavljen.');});}
 async function addPhotos(list:FileList|null){
  if(!list?.length||!photo||busy)return;
  const batch=Array.from(list),item=photo.item;
  await task(async()=>{
   const slots=3-item.photos.length;
   if(batch.length>slots)throw Error('Najviše 3 fotografije po artiklu. Slobodnih mjesta: '+slots+'.');
   const photos:string[]=[...item.photos];
   let added=0;
   try{
    for(const file of batch){
     const out=await upload(item.id,await shrink(file));
     photos.push(out.id);
     added++;
    }
   }catch(e){
    if(!added)throw e;
    throw Error('Dodano '+added+' od '+batch.length+' fotografija. '+(e instanceof Error?e.message:'Pokušajte ponovo.'));
   }finally{
    if(added){
     setPhoto({item:{...item,photos},index:photos.length-1});
     setSelected(current=>current?.id===item.id?{...current,photos}:current);
     await refresh();
    }
   }
   notify(added===1?'Fotografija je dodana.':'Dodane su '+added+' fotografije.');
  });
 }
 const [detailsEdit,setDetailsEdit]=useState<Row|null>(null);
 const [priceEdit,setPriceEdit]=useState<{id:string,previous:number}|null>(null);
 const canSell=Boolean(selected&&selected.owner_id===me?.id&&selected.status==='available');
 const canEditPrice=Boolean(selected&&me&&selected.status==='available'&&canChangePrice(me.username,me.id,selected.owner_id));
 const editingPrice=canEditPrice&&priceEdit?.id===selected?.id&&priceEdit!==null;
 const detailFields=(item:Row)=>({part_number:item.part_number,name:item.name,vehicle:item.vehicle,category:item.category,color:item.color||''});
 const canEditDetails=Boolean(selected&&me&&selected.status==='available'&&(canChangePrice(me.username,me.id,selected.owner_id)||selected.created_by===me.id));
 const editingDetails=Boolean(detailsEdit&&selected&&detailsEdit.id===selected.id);
 const editingItem=editingDetails||editingPrice;
 function cancelDetailEdit(){if(busy)return;setError('');setPriceEdit(null);setDetailsEdit(null);}
 async function saveDetails(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(!detailsEdit||!selected)return;
  const data=new FormData(e.currentTarget);
  const details={part_number:formatPartNumber(String(data.get('part_number'))),name:String(data.get('name')),vehicle:String(data.get('vehicle')),category:String(data.get('category')),color:String(data.get('color'))};
  await task(async()=>{const result=await api('items/'+selected.id+'/details',{details,expected:detailFields(detailsEdit),identity_confirmed:data.get('identity_confirmed')==='on'});setSelected({...selected,...result.item});setDetailsEdit(null);await refresh();notify('Podaci artikla su sačuvani.');});
 }
 function closeDetail(){
  if(busy)return;
  setError('');setPriceEdit(null);setDetailsEdit(null);
  setSelected(null);
 }
 async function changePrice(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(!selected||busy||!editingPrice||!priceEdit)return;
  const value=Number(new FormData(event.currentTarget).get('price'));
  const previous=priceEdit.previous;
  setBusy(true);setError('');
  try{
   const out=await api('items/'+selected.id+'/price',{price:value,expected_price:previous});
   setPriceEdit(null);setSelected(current=>current?.id===selected.id?{...current,price:out.price}:current);
   await refresh();notify('Prodajna cijena je sačuvana.');
  }catch(e:any){setError(e.message);await loadItems().catch(()=>{});}
  finally{setBusy(false);}
 }
 const selectedIndex=selected?items.findIndex(i=>i.id===selected.id):-1;
 const atFirst=!categoryDetail&&selectedIndex===0&&page===1;
 const atLast=!categoryDetail&&selectedIndex>=0&&(page-1)*pageSize+selectedIndex+1>=total;
 async function nextItem(){
  if(!selected||busy)return;
  setError('');
  if(categoryDetail){await task(async()=>{const result=await api('items?'+new URLSearchParams({status:'available',category:categoryDetail,sort:'newest',page_size:'30',after_id:selected.id}));const following=result.items?.find((i:Row)=>i.id===result.nextId);if(following)setSelected(following);else notify('Nema sljedećeg artikla u ovoj kategoriji.');});return;}
  if(selectedIndex>=0&&selectedIndex+1<items.length){setSelected(items[selectedIndex+1]);return;}
  await task(async()=>{
   const result=await api('items?'+new URLSearchParams({q:query,status,category,owner,make,model,sort,page_size:String(pageSize),after_id:selected.id}));
   const following=result.items?.find((i:Row)=>i.id===result.nextId);
   if(!following){notify('Nema sljedećeg artikla u ovom prikazu.');await loadItems();return;}
   setPage(result.page);setItems(result.items);setTotal(result.total);setSelected(following);
  });
 }
 async function previousItem(){
  if(!selected||busy)return;
  setError('');
  if(categoryDetail){await task(async()=>{const result=await api('items?'+new URLSearchParams({status:'available',category:categoryDetail,sort:'newest',page_size:'30',before_id:selected.id}));const following=result.items?.find((i:Row)=>i.id===result.previousId);if(following)setSelected(following);else notify('Nema prethodnog artikla u ovoj kategoriji.');});return;}
  if(selectedIndex>0){setSelected(items[selectedIndex-1]);return;}
  await task(async()=>{
   const result=await api('items?'+new URLSearchParams({q:query,status,category,owner,make,model,sort,page_size:String(pageSize),before_id:selected.id}));
   const following=result.items?.find((i:Row)=>i.id===result.previousId);
   if(!following){notify('Nema prethodnog artikla u ovom prikazu.');await loadItems();return;}
   setPage(result.page);setItems(result.items);setTotal(result.total);setSelected(following);
  });
 }
 async function downloadPdf(){
  const response=await fetch(exportUrl('print'),{credentials:'same-origin',cache:'no-store'});
  if(!response.ok){
   const details=await response.json().catch(()=>null);
   throw Error(details?.error||'Priprema PDF dokumenta nije uspjela.');
  }
  const url=URL.createObjectURL(await response.blob());
  const link=document.createElement('a');
  link.href=url;
  link.download='parts-skladiste-'+new Date().toISOString().slice(0,10)+'.pdf';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),60000);
 }
 const exportUrl=(format:string)=>'/api/items/export?'+new URLSearchParams({q:query,status,category,owner,make,model,sort,format});
 const resetDraft=()=>{if(busy)return;setDraft(null);setFiles([]);setCreatedId(null);};
 const onFilter=(setter:(v:string)=>void)=>(e:React.ChangeEvent<HTMLSelectElement>)=>{setter(e.target.value);setPage(1);};
 if(initial)return <div className="splash"><div className="brand-symbol"><Layers/></div><LoaderCircle className="spin"/></div>;
 if(!me)return <main className="login-page"><div className="login-story"><div className="brand"><div className="brand-symbol"><Layers size={25}/></div>parts<span className="brand-dot">.</span></div></div><section className="login-form"><div className="mobile-brand brand"><Layers/> parts.</div><h2>Prijava u Parts</h2><p>Unesite podatke za pristup skladištu.</p><form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);task(async()=>setMe(await api('login',{username:data.get('username'),password:data.get('password')})));}}><Field label="Korisničko ime"><input name="username" autoComplete="username" placeholder="npr. Adem" required maxLength={40}/></Field><Field label="Lozinka"><input name="password" type="password" autoComplete="current-password" placeholder="Vaša lozinka" required maxLength={128}/></Field>{error&&<div className="error" role="alert">{error}</div>}<button className="primary full" disabled={busy}>{busy?<LoaderCircle className="spin" size={18}/>:<>Prijavi se <ArrowRight size={18}/></>}</button></form><div className="login-note"><ShieldCheck size={18}/><span>Prijava ostaje zapamćena 30 dana. Pri prvom pristupu postavite svoju lozinku.</span></div><InstallApp/><small>Copyright @Simo Valencija & Biba Međed 2026</small></section></main>;
 if(me.must_change||passwordDialog)return <div className="password-screen"><section className="card"><ShieldCheck size={32} className="green"/><h2>{me.must_change?'Postavite svoju lozinku':'Promjena lozinke'}</h2><p>{me.username}, najmanje 6 znakova. Slova i brojevi su dovoljni, bez posebnih znakova.</p><form onSubmit={e=>{e.preventDefault();const form=new FormData(e.currentTarget);task(async()=>{if(form.get('password')!==form.get('repeat'))throw Error('Lozinke se ne podudaraju.');await api('password',{current:form.get('current'),password:form.get('password')});setMe(await api('me'));setPasswordDialog(false);});}}><Field label="Trenutna lozinka"><input name="current" type="password" autoComplete="current-password" required/></Field><Field label="Nova lozinka"><input name="password" type="password" autoComplete="new-password" minLength={6} maxLength={128} required/></Field><Field label="Ponovite novu lozinku"><input name="repeat" type="password" autoComplete="new-password" minLength={6} required/></Field>{error&&<p className="error">{error}</p>}<button className="primary full" disabled={busy}>Sačuvaj lozinku <ArrowRight size={18}/></button><button className="quiet full" type="button" onClick={()=>task(async()=>{if(me.must_change){await api('logout',{});setMe(null);}else setPasswordDialog(false);})}>{me.must_change?'Odjavi se':'Poništi'}</button></form></section><div className="password-footer"><InstallApp/><small>Copyright @Simo Valencija & Biba Međed 2026</small></div></div>;
 return <>
 <header className="topbar"><div className="topbar-inner"><a className="brand" href="/"><div className="brand-symbol"><Layers size={23}/></div>parts<span className="brand-dot">.</span></a><nav><button className="nav-active" onClick={()=>window.scrollTo({top:0,behavior:'smooth'})}><Package size={17}/> Skladište</button><button onClick={()=>document.getElementById('activity')?.scrollIntoView({behavior:'smooth'})}><History size={17}/> Aktivnost</button></nav><div className="account"><button className="icon-button" title="Korisnici" aria-label="Korisnici" onClick={()=>setShowUsers(true)}><Users size={19}/></button><span className="divider"/><button className="profile" onClick={()=>setPasswordDialog(true)}><span className="avatar">{me.username.slice(0,1)}</span><span>{me.username}<small>{accountRole(me.username)}</small></span></button><button className="icon-button" aria-label="Odjava" title="Odjava" onClick={()=>task(async()=>{await api('logout',{});setMe(null);})}><LogOut size={18}/></button></div></div></header>
 <main className="dashboard">
 <section className="page-heading"><div><div className="breadcrumb">RADNI PROSTOR <span>/</span> SKLADIŠTE</div><h1>Pregled skladišta<span className="heading-dot">.</span></h1></div><div className="live-label"><span/> Evidencija uživo</div></section>
 <section className="search-panel">
  <div className="search-description">
   <h2>Pronađi. Provjeri. Dodaj.</h2>
   <p>Unesi OEM broj dijela kako bi započeo pretragu.</p>
  </div>
  <form className="part-search-form" onSubmit={search}>
   <input aria-label="OEM broj dijela" value={partNumber} onChange={e=>setPartNumber(e.target.value)} placeholder="npr. 4G0807065" minLength={2} maxLength={60} required/>
   <div className="part-search-actions">
    <button type="submit" className="primary" disabled={busy}>{busy?<LoaderCircle aria-hidden="true" size={18} className="spin"/>:<Search aria-hidden="true" size={18}/>} Pretraži dio</button>
    <button type="button" className="secondary" onClick={()=>setScanning(true)} disabled={busy}><Camera aria-hidden="true" size={18}/> Skeniraj dio</button>
   </div>
  </form>
 </section>
 {error&&<div className="error page-error" role="alert">{error}<button className="icon-button" onClick={()=>setError('')} aria-label="Zatvori grešku"><X size={16}/></button></div>}
 <section className="inventory card"><div className="inventory-head"><div><h2>Artikli <span className="count-pill">{total}</span></h2></div><button className="secondary" onClick={blank}><Plus size={19}/> Dodaj</button></div><div className="inventory-export" aria-label="Izvoz skladišta"><a className="secondary" href={exportUrl('xlsx')} title="Excel datoteka — može se uvesti u Google Sheets"><FileSpreadsheet size={19}/><span>Excel</span></a><button type="button" className="secondary" onClick={()=>task(downloadPdf)} disabled={busy} title="Preuzmi PDF za štampu"><Printer size={19}/><span>PDF</span></button><a className="secondary" href={exportUrl('csv')} title="Preuzmi CSV za Excel / Google Sheets"><Download size={19}/><span>CSV</span></a></div><div className="table-toolbar"><div className="tabs">{[['available','Dostupno',stats?.available],['sold','Prodano',stats?.sold],['all','Sve',stats?Number(stats.available)+Number(stats.sold):null]].map(([v,label,count])=><button key={v} className={status===v?'active':''} onClick={()=>{setStatus(String(v));setPage(1);}}>{label}{count!=null&&<span>{count}</span>}</button>)}</div><div className="table-search"><Search size={16}/><input aria-label="Pretraži skladište" value={q} onChange={e=>setQ(e.target.value)} placeholder="Pretraži artikle..."/>{(q||query||category||owner||make||model||sort!=='newest'||status!=='available')&&<button type="button" className="clear-search" aria-label="Očisti pretragu i filtere" title="Očisti pretragu i filtere" onClick={()=>{setQ('');setQuery('');setCategory('');setOwner('');setMake('');setModel('');setSort('newest');setStatus('available');setPage(1);}}><X size={15} aria-hidden="true"/></button>}</div></div><div className="filters"><SlidersHorizontal size={16}/><select aria-label="Kategorija" className={category?'filter-active':''} value={category} onChange={onFilter(setCategory)}><option value="">Sve kategorije</option>{categories.map(c=><option key={c} value={c}>{categoryLabel(c)}</option>)}</select><select aria-label="Korisnik" className={owner?'filter-active':''} value={owner} onChange={onFilter(setOwner)}><option value="">Svi korisnici</option>{users.map(u=><option key={u.id} value={u.id}>{u.username}</option>)}</select></div>
 <div className="filters vehicle-filters">
  <select aria-label="Marka vozila" className={make?'filter-active':''} value={make} onChange={e=>{setMake(e.target.value);setModel('');setPage(1);}}>
   <option value="">Sve marke</option>{vehicleOptions.map(v=><option key={v.make} value={v.make}>{v.make}</option>)}
  </select>
  <select aria-label="Model vozila" className={model?'filter-active':''} value={model} onChange={onFilter(setModel)}>
   <option value="">Svi modeli</option>{models.map(m=><option key={m} value={m}>{make?m:vehicleOptions.filter(v=>v.models.includes(m)).map(v=>v.make+' '+m).join(' / ')}</option>)}
  </select>
  <div className="sort"><span>Sortiraj:</span><select aria-label="Sortiranje" className={sort!=='newest'?'filter-active':''} value={sort} onChange={onFilter(setSort)}><option value="newest">Najnovije prvo</option><option value="name">Naziv A–Ž</option><option value="number">Broj dijela</option><option value="price_asc">Cijena: niža prvo</option><option value="price_desc">Cijena: viša prvo</option><option value="sold">Datum prodaje</option></select></div>
 </div>
 <div className="table-wrap"><table><thead><tr><th>FOTO</th><th><button onClick={()=>setSort('name')}>ARTIKAL / VOZILO</button></th><th><button onClick={()=>setSort('number')}>BROJ DIJELA</button></th><th>BOJA</th><th>SKADIŠTI</th><th><button onClick={()=>setSort(sort==='price_asc'?'price_desc':'price_asc')}>CIJENA ↕</button></th><th title="Ostvarene prodaje ili označen okvirni orijentir iz oglasa">PROSJEČNA PRODAJNA (KM)</th><th>STATUS</th><th/></tr></thead><tbody>{items.map(item=><tr key={item.id} onClick={()=>{setCategoryDetail('');setSelected(item);}} tabIndex={0} onKeyDown={e=>{if(e.key==='Enter'){setCategoryDetail('');setSelected(item);}}}><td><button className="photo-thumb" aria-label={'Fotografije: '+item.name} onClick={e=>{e.stopPropagation();if(!item.photos.length&&item.estimates?._enrichment?.images?.length){setSelected(item);return;}setPhoto({item,index:0});}}>{item.photos.length?<img loading="lazy" decoding="async" src={photoUrl(item.photos[0],true)} alt={item.name}/>:<>{item.estimates?._enrichment?.images?.[0]?<img src={item.estimates._enrichment.images[0]} alt={item.name} referrerPolicy="no-referrer" onError={e=>{e.currentTarget.style.display='none';}}/>:<ImageIcon size={21}/>}</>}<span>{item.photos.length||'+'}</span></button></td><td><strong>{item.name}</strong><small>{item.estimates?._scan_fitment==='pending'&&item.estimates?._visual_vehicle?'Prema fotografiji · '+item.estimates._visual_vehicle:item.vehicle}</small>{['pending','running'].includes(item.estimates?._enrichment?.status)&&<small role="status">Slike i cijene se dopunjavaju...</small>}</td><td className="oem-cell">{item.part_number}</td><td><span className="color-dot"/>{item.color||'—'}</td><td><span className="owner-cell"><span className="mini-avatar">{item.owner[0]}</span>{item.owner}</span></td><td className="price-cell">{money(item.status==='sold'?item.sold_price:item.price)}{item.status==='sold'&&<small>Prodajna: {money(item.price)}</small>}</td><td className={'price-cell average-price '+priceComparison(item.sales_average?.value,item.price).tone} title={[item.sales_average?.reason||'Nema dovoljno ostvarenih prodaja za usporedbu',priceComparison(item.sales_average?.value,item.price).label].filter(Boolean).join(' · ')}>{item.sales_average?(['exact','similar','bih_offers'].includes(item.sales_average.basis)?money(item.sales_average.value):'≈ '+approximateMoney(item.sales_average.value,'BIH')):'—'}<small>{item.sales_average?item.sales_average.count+' · '+(({exact:'prodaja istog dijela',similar:'prodaja sličnih dijelova',bih_offers:'BiH oglasi',bih_reference:'BiH · okvirno',bih_similar:'BiH · slični dijelovi',eu_reference:'EU · okvirno'} as Record<string,string>)[item.sales_average.basis]||'okvirno'):'Nema uzorka'}</small></td><td><span className={'badge '+item.status}><span/>{item.status==='sold'?'Prodano':'Dostupno'}</span></td><td><ArrowUpRight size={18}/></td></tr>)}</tbody></table></div>
 {loading?<div className="loading-row"><LoaderCircle className="spin" size={18}/> Učitavanje artikala...</div>:items.length===0&&<div className="empty"><div className="empty-icon"><Box size={32}/></div><h3>{query||category||owner||make||model?'Nema rezultata pretrage':status==='sold'?'Još nema prodanih dijelova':'Skladište je spremno za prvi dio'}</h3><p>{query||category||owner||make||model?'Pokušajte s drugim pojmom ili uklonite filtere.':'Pretražite OEM broj ili dodajte artikal ručno.'}</p>{status!=='sold'&&<button className="quiet" onClick={blank}><Plus size={16}/> Dodaj prvi artikal</button>}</div>}
 <div className="pagination"><span className="pagination-summary"><label className="page-size">Po stranici <select aria-label="Artikala po stranici" value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);}}>{[30,50,100,200].map(n=><option key={n} value={n}>{n}</option>)}</select></label></span><div><button className="icon-button" disabled={page===1||loading} aria-label="Prethodna stranica" onClick={()=>setPage(p=>p-1)}><ChevronLeft size={18}/></button><span className="page-number"><span className="page-word">Stranica </span>{page} od {Math.max(1,Math.ceil(total/pageSize))}</span><button className="icon-button" disabled={page*pageSize>=total||loading} aria-label="Sljedeća stranica" onClick={()=>setPage(p=>p+1)}><ChevronRight size={18}/></button></div></div></section>
 <details className="finance-panel"><summary>Finansije i vrijednost artikala<ChevronDown size={18}/></summary><section className="stats-grid finance-grid"><div className="stat card"><div><span>Ukupna procijenjena vrijednost</span><Layers size={18}/></div>
 <strong>{stats&&(Number(stats.valued_count)>0||Number(stats.available)===0)?money(stats.inventory):'—'}</strong>
 {stats&&<p>Procijenjeno {stats.valued_count} od {stats.available} · {stats.missing} bez procjene</p>}
 <details className="valuation-method"><summary>Kako se procjenjuje?</summary><p>Ukupna vrijednost je zbir prikazanih procjena dostupnih artikala. BiH cijena novog dijela daje procjenu polovnog od 70%. Inače koristimo prikazane polovne ponude: BiH cijenu ili EU prosjek preračunat u KM. Završene procjene ostaju sačuvane; ponude se ponovo traže kada odaberete „Pretraži Internet”. Artikli bez uzorka dopunjavaju se u pozadini.</p></details></div>
 <div className="stat card"><div><span>Ukupna prodajna vrijednost</span><Package size={18}/></div><strong>{stats?money(stats.asking_total):'—'}</strong><p>Zbir upisanih prodajnih cijena svih dostupnih artikala</p></div><div className="stat card"><div><span>Ukupan promet</span><TrendingUp size={18}/></div><strong>{stats?money(stats.revenue):'—'}</strong><p>Stvarno ostvarena prodaja</p></div><button className="stat card profit" onClick={()=>setShowCosts(true)}><div><span>Dobit</span><ArrowUpRight size={19}/></div><strong>{stats?money(stats.profit):'—'}</strong><p><Settings2 size={13}/> Unesite trošak robe i transporta</p></button></section></details>
 <section className="bottom-grid"><div className="card categories"><div className="block-heading"><h2>Stanje po kategorijama</h2><span className="category-total" title="Ukupno dostupnih artikala"><b>{stats?.available??'—'}</b><Layers size={18} aria-hidden="true"/></span></div><CategoryInventory stats={stats} load={api} onOpen={(item,category)=>{setCategoryDetail(category);setSelected(item);}}/></div><div className="card activity" id="activity"><div className="block-heading"><h2>Nedavna aktivnost</h2><span className="subtle-pill">Posljednjih 50</span></div>{activity.length===0?<div className="activity-empty"><History size={25}/><p>Svaki unos i prodaja ostavljaju trag.<br/>Aktivnosti će se prikazati ovdje.</p></div>:<div className="activity-list">{activity.map(a=><div className="activity-row" key={a.id}><span className={'activity-icon '+(a.action==='sold'?'sold-icon':'')}>{a.action==='sold'?<Check size={16}/>:a.action==='created'?<Plus size={16}/>:<History size={16}/>}</span><div><p><b>{a.username}</b> {a.action==='created'?'je dodao artikal':a.action==='sold'?'je prodao artikal':a.action==='photo_deleted'?'je obrisao fotografiju':a.action==='photo_rotation'?'je rotirao fotografiju':a.action==='photo'?'je dodao fotografiju':a.action==='price'?`je promijenio prodajnu cijenu sa ${money(a.details.previous_price)} na ${money(a.details.price)}`:a.action==='details'?'je uredio podatke artikla':a.action==='owner'?'je preuzeo artikal kod sebe':a.action==='user'?`je dodao korisnika ${a.details.username}`:'je ažurirao troškove'}{['sold','created'].includes(a.action)&&<> za <b>{money(a.details.price)}</b></>}</p><small>{a.name||a.details.name||''}{(a.vehicle||a.details.current?.vehicle||a.details.vehicle)?' · '+(a.vehicle||a.details.current?.vehicle||a.details.vehicle):''}</small><time>{new Date(a.created_at).toLocaleString('bs-BA')}</time></div></div>)}</div>}</div></section>
 <InstallApp/><footer>Copyright @Simo Valencija & Biba Međed 2026</footer>
 </main>
 {toast&&<div className="toast" role="status"><Check size={18}/>{toast}</div>}
 {scanning&&<Modal title="Skeniraj dio" subtitle="Dodaj do 3 slike za prepoznavanje dijela, marke i modela vozila." onClose={()=>setScanning(false)}>
  <div className="modal-body"><PartScanner prepare={shrink} onAccept={({files:scanFiles,research,researchOem,reading,number,hasOem,identityConfirmed})=>{
   setScanning(false);setCreatedId(null);setError('');setFiles(scanFiles);
   setDraft({scan_entry:true,identity_confirmed:identityConfirmed,quick_ready:hasOem&&!!reading.name&&!!reading.vehicle,visual_vehicle:reading.visualVehicle,part_number:formatPartNumber(number),name:reading.name||'Dio nije prepoznat',vehicle:reading.vehicle||'Vozilo nije utvrđeno',category:reading.category,color:'',owner_id:me.id,
    price:'',research_oem:researchOem,estimates:research?.estimates||{},photo:research?.photo,photos_reference:research?.photos_reference||[],reference_offers:research?.reference_offers||[],sources:[...(reading.sources||[]),...(research?.sources||[])].filter((s,i,all)=>all.findIndex(x=>x.url===s.url)===i).slice(0,12),markings:reading.markings.map(m=>m.value),enrich_after_save:hasOem,
    message:'Provjerite očitani broj, naziv i vozilo prije objave.'});
  }}/></div></Modal>}
 {draft&&<Modal title={createdId?'Dovršite fotografije':'Dodaj artikal'} subtitle="Provjerite podatke i objavite dio u skladištu." wide onClose={resetDraft}><form onSubmit={publish}><div className="modal-body"><div className="lookup-notice"><Search size={18}/><p>{draft.message||'Podaci iz postojeće evidencije.'}</p>{draft.origin==='database'&&<span className="subtle-pill">Iz baze</span>}</div>{draft.scan_entry&&draft.visual_vehicle&&!draft.enrich_after_save&&<p>Prema fotografiji · {draft.visual_vehicle}</p>}{draft.name&&draft.vehicle&&<div className="quick-part-summary"><strong>{draft.name}</strong><span>{draft.vehicle}</span><small>{draft.part_number}</small></div>}<fieldset disabled={busy||!!createdId}><div className="price-entry"><Field label="Prodajna cijena (KM) *"><input data-first-field={draft.quick_ready||undefined} inputMode="decimal" type="number" min="0" max="99999999" step="0.01" required value={draft.price} placeholder="0,00" onChange={e=>setDraft({...draft,price:e.target.value})}/></Field><span>Cijena po kojoj nudite ovaj artikal.<br/>Stvarni iznos unosite pri prodaji.</span></div><details className="add-options" open={!draft.quick_ready} onInvalidCapture={e=>{e.currentTarget.open=true;}}><summary>Podaci o artiklu i korisnik</summary><div className="form-grid"><Field label="Broj dijela / OEM *"><input required minLength={3} maxLength={60} data-first-field={!draft.quick_ready||undefined} value={draft.part_number} onChange={e=>setDraft({...draft,part_number:e.target.value.toUpperCase(),...(draft.scan_entry?{enrich_after_save:false,identity_confirmed:false,research_oem:false,photo:null,photos_reference:[],reference_offers:[],sources:[],estimates:{}}:{})})}/></Field><Field label="Kategorija *"><select required value={categories.includes(draft.category)?draft.category:''} onChange={e=>setDraft({...draft,category:e.target.value})}><option value="" disabled>Odaberite kategoriju</option>{categories.map(c=><option key={c} value={c}>{categoryLabel(c)}</option>)}</select></Field><Field label="Naziv dijela *"><input required minLength={2} maxLength={180} placeholder="npr. Prednji branik Audi A6" value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})}/></Field><Field label="Marka, model / godište *"><input required minLength={2} maxLength={250} placeholder="npr. Audi A6 C7 · 2011–2014" value={draft.vehicle} onChange={e=>setDraft({...draft,vehicle:e.target.value})}/></Field><Field label="Boja"><input maxLength={60} placeholder="npr. Crna / LY9B" value={draft.color} onChange={e=>setDraft({...draft,color:e.target.value})}/></Field><Field label="Korisnik artikla *"><select required value={draft.owner_id} onChange={e=>setDraft({...draft,owner_id:e.target.value})}>{[me,...users.filter(u=>u.id!==me.id)].map(u=><option key={u.id} value={u.id}>{u.username}{u.id===me.id?" (kod mene)":""}</option>)}</select></Field></div>{draft.scan_entry&&<label><input type="checkbox" checked={!!draft.identity_confirmed} onChange={e=>setDraft({...draft,identity_confirmed:e.target.checked})}/> Provjerio/la sam naziv, marku i model vozila. Sačuvaj ove podatke kao ručno potvrđene.</label>}</details></fieldset><details className="add-options"><summary>Referentne slike i tržišne cijene (opcionalno)</summary><p className="muted">Dopunjavaju se nakon objave. Za dodavanje artikla nije potrebno čekati pretragu.</p>{!createdId&&<button type="button" className="secondary full internet-search-button" disabled={busy||draft.part_number.trim().length<3} onClick={refreshDraft}>{busy?<LoaderCircle className="spin" size={16}/>:<Search size={16}/>}<span>{busy?'Pretraživanje...':'Pretraži Internet'}</span></button>}{draft.photo&&<ReferenceImage key={draft.part_number+draft.photo} urls={[draft.photo,...(draft.photos_reference||[])]} name={draft.name}/>}<div className="form-section-title">Procjena tržišta</div><Enrichment item={{...draft,estimates:{...draft.estimates,_enrichment:{offers:draft.reference_offers||[]}}}} onRetry={()=>{}} canRetry={false}/></details><details className="add-options"><summary>Dodaj vlastite fotografije (opcionalno)</summary><div className="form-section-title">Fotografije artikla <small>{files.length}/3 fotografije</small></div><div className="upload-zone">{fileUrls.length>0&&<div className="upload-previews">{fileUrls.map((url,i)=><div key={url}><img src={url} alt={'Fotografija '+(i+1)}/><button type="button" aria-label="Ukloni fotografiju prije objave" disabled={busy} onClick={()=>setFiles(files.filter((_,j)=>j!==i))}><X size={14}/></button></div>)}</div>}<ImageIcon size={25}/><p>Dodajte vlastite fotografije dijela</p><small>Najviše 3 fotografije · automatski optimizovane</small><div className="button-row"><button type="button" className="secondary" disabled={busy||files.length>=3} onClick={()=>draftUpload.current?.click()}><Upload size={16}/> Dodaj slike</button><button type="button" className="secondary" disabled={busy||files.length>=3} onClick={()=>draftCamera.current?.click()}><Camera size={16}/> Uslikaj</button></div></div><input hidden ref={draftUpload} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>{addFiles(e.target.files);e.target.value='';}}/><input hidden ref={draftCamera} type="file" accept="image/*" capture="environment" onChange={e=>{addFiles(e.target.files);e.target.value='';}}/></details>{error&&<div className="error" role="alert">{error}</div>}</div><div className="modal-actions"><button type="button" className="secondary" onClick={resetDraft} disabled={busy}>{createdId?'Zatvori':'Poništi'}</button><button className="primary" disabled={busy}>{busy?<LoaderCircle className="spin" size={17}/>:<Check size={17}/>} {createdId?'Dovrši fotografije':'Objavi artikal'}</button></div></form></Modal>}
 {selected&&<Modal key={selected.id} title={selected.name} subtitle={selected.part_number+' · '+selected.vehicle} onClose={closeDetail} headerActions={canEditDetails&&<button type="button" className="icon-button detail-edit-toggle" title="Uredi podatke" aria-label="Uredi podatke" aria-pressed={editingDetails} disabled={busy||editingItem} onClick={()=>{setError('');setPriceEdit(null);setDetailsEdit({...selected});}}><Pencil size={18}/></button>}><div className="modal-body">
 {detailsEdit&&detailsEdit.id===selected.id&&<form id="item-details-form" onSubmit={saveDetails} className="form-grid details-editor">
 <Field label="Naziv dijela"><input name="name" autoFocus disabled={busy} required minLength={2} maxLength={180} defaultValue={detailsEdit.name}/></Field>
 <Field label="Marka, model / godište"><input name="vehicle" required minLength={2} maxLength={250} defaultValue={detailsEdit.vehicle}/></Field>
 <Field label="Broj dijela / OEM ili interna oznaka"><input name="part_number" required minLength={3} maxLength={60} defaultValue={detailsEdit.part_number} onChange={e=>{e.target.value=e.target.value.toUpperCase();}}/></Field>
 <Field label="Kategorija"><select name="category" defaultValue={detailsEdit.category}>{categories.map(c=><option key={c} value={c}>{categoryLabel(c)}</option>)}</select></Field>
 <Field label="Boja"><input name="color" maxLength={60} defaultValue={detailsEdit.color}/></Field>
 <label className="details-confirm"><input type="checkbox" name="identity_confirmed" disabled={busy}/> Potvrđujem naziv dijela, marku i model. Ovo nije potvrda OEM cijene.</label>
 <p className="muted">Promjena broja, naziva, vozila ili kategorije uklanja stare tržišne rezultate kako se ne bi koristile cijene drugog dijela.</p>
 </form>}<div className="detail-photos">{selected.photos.length?selected.photos.map((id:string,index:number)=><button key={id} onClick={()=>{setPhoto({item:selected,index});}}><img loading="eager" decoding="async" src={photoUrl(id)} alt={selected.name}/></button>):<button onClick={()=>{setPhoto({item:selected,index:0});}}><ImageIcon size={32}/> Dodajte fotografiju</button>}</div><Enrichment key={selected.id} item={selected} onRetry={confirmedOem=>task(async()=>{const result=await api('items/'+selected.id+'/enrich',{wait:true,confirmed_oem:confirmedOem});setSelected(current=>current?.id===result.item.id?{...current,...result.item}:current);await refresh();notify(result.item.estimates?._enrichment?.status==='complete'?'Internet pretraga je završena.':'Pretraga je završena. Pregledajte dostupne rezultate i status dopune.');})} busy={busy} canRetry={canChangePrice(me.username,me.id,selected.owner_id)||selected.created_by===me.id}/><div className="detail-grid"><div><span>Korisnik</span>{selected.status==='available'?<select aria-label="Korisnik objavljenog artikla" disabled={busy||editingItem} value={selected.owner_id} onChange={e=>{const owner_id=e.target.value;task(async()=>{const out=await api('items/'+selected.id+'/owner',{owner_id,expected_owner_id:selected.owner_id});setSelected({...selected,owner_id:out.owner_id,owner:out.owner});await refresh();notify('Artikal je sada kod vas.');});}}>{[...(selected.owner_id!==me.id?[{id:selected.owner_id,username:selected.owner}]:[]),me,...users.filter(u=>u.id!==me.id&&u.id!==selected.owner_id)].map(u=><option key={u.id} value={u.id} disabled={u.id!==me.id}>{u.username}{u.id===me.id?' (kod mene)':''}</option>)}</select>:<b>{selected.owner}</b>}</div><div><span>Boja</span><b>{selected.color||'Nije unesena'}</b></div><div><span>Kategorija</span><b>{categoryLabel(selected.category)}</b></div><div><span>Prodajna cijena</span>{editingPrice&&priceEdit?<form id="asking-price-form" className="price-editor" onSubmit={changePrice}>
 <input name="price" aria-label="Nova prodajna cijena (KM)" type="number" min="0" max="99999999" step="0.01" inputMode="decimal" required autoFocus disabled={busy} defaultValue={priceEdit.previous}/>
 </form>:<div className="asking-price-value"><b>{money(selected.price)}</b>{canEditPrice&&<button type="button" className="icon-button price-change" title="Uredi prodajnu cijenu" aria-label="Uredi prodajnu cijenu" disabled={busy||editingDetails} onClick={()=>{setError('');setPriceEdit({id:selected.id,previous:Number(selected.price)});}}><Pencil size={16} aria-hidden="true"/></button>}</div>}</div><div><span>Unio</span><b>{selected.creator}</b></div><div><span>Status</span><b>{selected.status==='sold'?'Prodano':'Dostupno'}</b></div>{selected.status==='sold'&&<><div><span>Prodano za</span><b>{money(selected.sold_price)}</b></div><div><span>Prodao</span><b>{selected.seller}</b></div></>}</div>{error&&<p className="error" role="alert">{error}</p>}</div><div className="modal-actions"><button type="button" className="secondary" disabled={busy||(!editingItem&&atFirst)} onClick={editingItem?cancelDetailEdit:previousItem}>{!editingItem&&<ChevronLeft size={18}/>} {editingItem?'Poništi':'Prethodni artikal'}</button>{!editingItem&&canSell&&<button type="button" className="primary" disabled={busy} onClick={()=>{setSale(selected);setSelected(null);}}><Check size={17}/> Prodaj artikal</button>}{editingItem?<button type="submit" form={editingDetails?'item-details-form':'asking-price-form'} className="primary next-item" disabled={busy}><Check size={17}/> Sačuvaj promjene</button>:<button type="button" className="secondary next-item" disabled={busy||atLast} onClick={nextItem}>Sljedeći artikal <ChevronRight size={18}/></button>}</div></Modal>}
 {sale&&<Modal title="Evidentiraj prodaju" subtitle={sale.name+' · '+sale.part_number} onClose={()=>{if(!busy)setSale(null);}}><form onSubmit={e=>{e.preventDefault();const data=new FormData(e.currentTarget);task(async()=>{await api('items/'+sale.id+'/sell',{price:data.get('price')});setSale(null);await refresh();notify('Prodaja je evidentirana.');});}}><div className="modal-body"><div className="info-box">Artikal prelazi u prodane artikle. Zapis o unosu i prodaji ostaje sačuvan.</div><Field label="Stvarna prodajna cijena (KM)"><input name="price" type="number" min="0" max="99999999" step="0.01" required defaultValue={sale.price} autoFocus/></Field><p className="muted">Dozvoljen je i iznos 0 KM.</p>{error&&<p className="error">{error}</p>}</div><div className="modal-actions"><button type="button" className="secondary" onClick={()=>setSale(null)} disabled={busy}>Poništi</button><button className="primary" disabled={busy}><Check size={17}/> Potvrdi prodaju</button></div></form></Modal>}
 {photo&&<Modal title="Fotografije artikla" subtitle={photo.item.name+' · '+photo.item.part_number} wide onClose={()=>{if(!busy)setPhoto(null);}}><div className="modal-body"><PhotoViewer busy={busy} ids={photo.item.photos} index={photo.index} name={photo.item.name} version={photoVersions[photo.item.photos[photo.index]]||0} onIndex={index=>setPhoto(current=>current?{...current,index}:null)} onSaved={id=>setPhotoVersions(current=>({...current,[id]:(current[id]||0)+1}))} onBusyChange={setBusy}/><div className="button-row wrap"><button className="secondary" disabled={!photo.item.photos.length} onClick={()=>task(async()=>{await navigator.clipboard.writeText(location.origin+'/api/photos/'+photo.item.photos[photo.index]);notify('Link je kopiran.');})}><Copy size={16}/> Kopiraj link</button>{photo.item.photos[photo.index]?<a className="secondary" download href={'/api/photos/'+photo.item.photos[photo.index]+'?download=1'}><Download size={16}/> Preuzmi</a>:<button type="button" className="secondary" disabled><Download size={16}/> Preuzmi</button>}<button className="secondary" disabled={busy||photo.item.photos.length>=3||photo.item.status==='sold'} onClick={()=>photoUpload.current?.click()}><Upload size={16}/> Dodaj slike</button><button className="secondary" disabled={busy||photo.item.photos.length>=3||photo.item.status==='sold'} onClick={()=>photoCamera.current?.click()}><Camera size={16}/> Uslikaj</button></div><input ref={photoUpload} multiple hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{addPhotos(e.target.files);e.target.value='';}}/><input ref={photoCamera} hidden type="file" accept="image/*" capture="environment" onChange={e=>{addPhotos(e.target.files);e.target.value='';}}/>{error&&<p className="error">{error}</p>}</div><div className="modal-actions photo-actions"><button className="secondary" disabled={busy} onClick={()=>setPhoto(null)}><X size={16} aria-hidden="true"/> Poništi</button><button type="button" className="secondary delete-photo" disabled={busy||!photo.item.photos[photo.index]||photo.item.status!=="available"||!(canChangePrice(me.username,me.id,photo.item.owner_id)||photo.item.created_by===me.id)} onClick={deletePhoto}><Trash2 size={16} aria-hidden="true"/> Obriši</button></div></Modal>}
 {showCosts&&<Modal title="Troškovi i dobit" subtitle="Dobit = ukupan promet − ukupna cijena robe − transport" onClose={()=>{if(!busy)setShowCosts(false);}}><form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);task(async()=>{await api('costs',{goods:f.get('goods'),transport:f.get('transport')});setShowCosts(false);await refresh();notify('Troškovi su sačuvani.');});}}><div className="modal-body"><Field label="Ukupna cijena robe (KM)"><input name="goods" type="number" min="0" max="99999999" step="0.01" required defaultValue={stats?.costs.goods||0}/></Field><Field label="Ukupni transport (KM)"><input name="transport" type="number" min="0" max="99999999" step="0.01" required defaultValue={stats?.costs.transport||0}/></Field><div className="info-box">Unesite ukupne troškove za svu robu. Prikazana dobit uključuje i nabavku robe koja još nije prodana.</div>{error&&<p className="error">{error}</p>}</div><div className="modal-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>setShowCosts(false)}>Poništi</button><button className="primary" disabled={busy}>Sačuvaj troškove</button></div></form></Modal>}
 {showUsers&&<Modal title="Korisnici" subtitle="Svaki korisnik prodaje samo artikle koji su kod njega." onClose={()=>{if(!busy)setShowUsers(false);}}><div className="modal-body"><div className="user-list">{users.map(u=><div key={u.id}><span className="avatar">{u.username[0]}</span><div><b>{u.username}</b><small>{u.role ?? accountRole(u.username)} {u.must_change?'· Čeka prvu prijavu':''}</small></div><ShieldCheck size={17}/></div>)}</div><form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const f=new FormData(form);task(async()=>{await api('users',{username:f.get('username')});form.reset();await loadSummary();notify('Korisnik je dodan.');});}}><Field label="Novi korisnik"><input name="username" placeholder="Korisničko ime" minLength={2} maxLength={40} required/></Field><p className="muted">Pri prvoj prijavi korisnik mora promijeniti početnu lozinku.</p>{error&&<p className="error">{error}</p>}<button className="primary full" disabled={busy}><Plus size={17}/> Dodaj korisnika</button></form></div></Modal>}
 </>;
}
