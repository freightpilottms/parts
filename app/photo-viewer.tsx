'use client';
import {useEffect,useRef,useState} from 'react';
import {RotateCcw,RotateCw,ZoomIn,ZoomOut,X,ImageIcon} from 'lucide-react';

function ImageStage({src,name,zoom,onZoom,onOpen,onSwipe}:{src:string,name:string,zoom:number,onZoom:(value:number)=>void,onOpen?:()=>void,onSwipe:(step:number)=>void}){
 const start=useRef<{id:number,x:number,y:number}|null>(null);
 const [offset,setOffset]=useState({x:0,y:0});
 const points=useRef(new Map<number,{x:number,y:number}>()),moved=useRef(false),scale=useRef(zoom);
 useEffect(()=>{scale.current=zoom;if(zoom===1)setOffset({x:0,y:0});},[zoom]);
 useEffect(()=>{setOffset({x:0,y:0});points.current.clear();start.current=null;},[src]);
 function change(value:number){const next=Math.max(1,Math.min(5,value));scale.current=next;onZoom(next);}
 return <div className="photo-stage" role={onOpen?'button':'img'} tabIndex={onOpen?0:undefined} aria-label={onOpen?'Otvori veliki pregled fotografije':name}
  onKeyDown={e=>{if(onOpen&&(e.key==='Enter'||e.key===' ')){e.preventDefault();onOpen();}}}
  onClick={()=>{if(!moved.current)onOpen?.();}} onDoubleClick={()=>{if(!onOpen)change(zoom>1?1:2);}}
  onWheel={e=>change(scale.current+(e.deltaY<0?.25:-.25))}
  onPointerDown={e=>{
   moved.current=points.current.size>0;
   start.current=!points.current.size&&scale.current===1?{id:e.pointerId,x:e.clientX,y:e.clientY}:null;
   e.currentTarget.setPointerCapture(e.pointerId);
   points.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
  }}
  onPointerMove={e=>{
   const old=points.current.get(e.pointerId);if(!old)return;
   const other=[...points.current.entries()].find(([id])=>id!==e.pointerId)?.[1];
   if(Math.hypot(e.clientX-old.x,e.clientY-old.y)>2)moved.current=true;
   if(other){moved.current=true;const before=Math.hypot(old.x-other.x,old.y-other.y);if(before>0)change(scale.current*Math.hypot(e.clientX-other.x,e.clientY-other.y)/before);}
   else if(scale.current>1){const box=e.currentTarget.getBoundingClientRect(),maxX=box.width*(scale.current-1)/2,maxY=box.height*(scale.current-1)/2;setOffset(p=>({x:Math.max(-maxX,Math.min(maxX,p.x+e.clientX-old.x)),y:Math.max(-maxY,Math.min(maxY,p.y+e.clientY-old.y))}));}
   points.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
  }} onPointerUp={e=>{
   points.current.delete(e.pointerId);
   const origin=start.current;
   start.current=null;
   if(!origin||origin.id!==e.pointerId||scale.current!==1)return;
   const dx=e.clientX-origin.x,dy=e.clientY-origin.y;
   if(Math.hypot(dx,dy)>8)moved.current=true;
   if(Math.abs(dx)>=40&&Math.abs(dx)>Math.abs(dy)*1.5)onSwipe(dx<0?1:-1);
  }} onPointerCancel={()=>{start.current=null;points.current.clear();}} onLostPointerCapture={e=>{points.current.delete(e.pointerId);if(start.current?.id===e.pointerId)start.current=null;}}>
  <img src={src} alt={name} draggable={false} style={{transform:`translate(${offset.x}px,${offset.y}px) scale(${zoom})`}}/>
 </div>;
}

export default function PhotoViewer({busy,ids,index,name,version,onIndex,onSaved,onBusyChange}:{busy:boolean,ids:string[],index:number,name:string,version:number,onIndex:(index:number)=>void,onSaved:(id:string)=>void,onBusyChange:(busy:boolean)=>void}){
 const id=ids[index];
 const [zoom,setZoom]=useState(1),[open,setOpen]=useState(false),[rotation,setRotation]=useState<number|null>(null),[allowed,setAllowed]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{setZoom(1);setRotation(null);setAllowed(false);setError('');if(!id)return;const controller=new AbortController();
  fetch('/api/photos/'+id+'/rotation',{signal:controller.signal,cache:'no-store'}).then(async r=>{const out=await r.json();if(!r.ok)throw Error(out.error);if(!controller.signal.aborted){setRotation(out.rotation);setAllowed(out.can_rotate);}}).catch(e=>{if(!controller.signal.aborted)setError(e.message||'Fotografija nije dostupna.');});return()=>controller.abort();
 },[id]);
 useEffect(()=>{if(open)dialog.current?.showModal();else dialog.current?.close();},[open]);
 async function rotate(direction:'left'|'right'){
  if(!id||saving||rotation===null||!allowed)return;
  setSaving(true);onBusyChange(true);setError('');
  try{const r=await fetch('/api/photos/'+id+'/rotation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({direction,expected_rotation:rotation})});const out=await r.json();if(!r.ok){if(r.status===409){const current=await fetch('/api/photos/'+id+'/rotation',{cache:'no-store'}).then(r=>r.json());setRotation(current.rotation);onSaved(id);}throw Error(out.error||'Rotacija nije sačuvana.');}setRotation(out.rotation);setZoom(1);onSaved(id);}
  catch(e){setError(e instanceof Error?e.message:'Rotacija nije sačuvana.');}
  finally{setSaving(false);onBusyChange(false);}
 }
 const src='/api/photos/'+id+'?v='+version;
 function swipe(step:number){
  const next=index+step;
  if(!busy&&!saving&&next>=0&&next<ids.length)onIndex(next);
 }
 const toolbar=()=> <div className="photo-toolbar" aria-label="Rotacija, zoom i fotografije">
  <button type="button" className="icon-button" title="Rotiraj lijevo" aria-label="Rotiraj lijevo" disabled={busy||saving||!allowed||rotation===null} onClick={()=>void rotate('left')}><RotateCcw size={18}/></button>
  <button type="button" className="icon-button" title="Rotiraj desno" aria-label="Rotiraj desno" disabled={busy||saving||!allowed||rotation===null} onClick={()=>void rotate('right')}><RotateCw size={18}/></button>
  <button type="button" className="icon-button" aria-label="Smanji sliku" disabled={zoom<=1} onClick={()=>setZoom(v=>Math.max(1,v-.25))}><ZoomOut size={18}/></button><output>{Math.round(zoom*100)}%</output>
  <button type="button" className="icon-button" aria-label="Uvećaj sliku" disabled={zoom>=5} onClick={()=>setZoom(v=>Math.min(5,v+.25))}><ZoomIn size={18}/></button>
  {ids.slice(0,3).map((photoId,i)=><button type="button" key={photoId} className={'image-dot '+(index===i?'active':'')} aria-label={'Fotografija '+(i+1)} aria-pressed={index===i} disabled={busy||saving} onClick={()=>onIndex(i)}>{i+1}</button>)}
 </div>;
 if(!id)return <div className="photo-placeholder"><ImageIcon size={45}/><p>Artikal još nema fotografija.</p></div>;
 return <div className="photo-viewer">
  <ImageStage src={src} name={name} zoom={zoom} onZoom={setZoom} onSwipe={swipe} onOpen={()=>setOpen(true)}/>{!open&&toolbar()}
  {!open&&error&&<p className="error" role="alert">{error}</p>}
  <dialog ref={dialog} className="photo-lightbox" aria-label="Veliki pregled fotografije" onCancel={e=>{e.preventDefault();e.stopPropagation();if(!saving)setOpen(false);}}>
   <div className="photo-lightbox-head"><span>{name}</span><button type="button" className="icon-button" aria-label="Zatvori veliki pregled" disabled={saving} onClick={()=>setOpen(false)}><X size={22}/></button></div>
   {open&&<ImageStage src={src} name={name} zoom={zoom} onZoom={setZoom} onSwipe={swipe}/>}{toolbar()}
   {error&&<p className="error" role="alert">{error}</p>}
  </dialog>
 </div>;
}
