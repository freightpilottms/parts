'use client';
import {useEffect,useState} from 'react';
import {ChevronDown,ChevronRight,ImageIcon} from 'lucide-react';
import {inventoryCategories as categories,money} from '@/lib/shared';
import {categoryLabel} from '@/lib/market-display';
type Row=Record<string,any>;
export default function CategoryInventory({stats,load,onOpen}:{stats:Row|null,load:(path:string)=>Promise<any>,onOpen:(item:Row,category:string)=>void}){
 const [expanded,setExpanded]=useState(''),[page,setPage]=useState(1),[rows,setRows]=useState<Row[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState(''),[retry,setRetry]=useState(0);
 useEffect(()=>{
  if(!expanded)return;let live=true;setLoading(true);setError('');
  load('items?'+new URLSearchParams({status:'available',category:expanded,sort:'newest',page:String(page),page_size:'30'})).then(result=>{if(live){setRows(result.items);setTotal(result.total);setPage(result.page);}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false;};
 },[expanded,page,stats,load,retry]);
 return <>{categories.map((category,index)=>{const count=Number(stats?.categories?.find((r:Row)=>r.category===category)?.count||0),open=expanded===category;return <div key={category} className="category-group">
  <button type="button" className="category-row" aria-expanded={open} aria-controls={'category-items-'+index} onClick={()=>{setExpanded(open?'':category);setPage(1);setRows([]);}}><span>{categoryLabel(category)}</span><div className="bar-track"><div style={{width:`${stats?.available?count/Number(stats.available)*100:0}%`}}/></div><b>{count}</b><ChevronDown size={14} className={open?'category-chevron open':'category-chevron'}/></button>
  {open&&<div id={'category-items-'+index} className="category-items" aria-busy={loading}>
   {loading?<p role="status">Učitavanje artikala...</p>:error?<div role="alert"><p>{error}</p><button type="button" className="quiet" onClick={()=>setRetry(n=>n+1)}>Pokušaj ponovo</button></div>:<>{rows.length===0?<p>Nema dostupnih artikala.</p>:<ul>{rows.map(item=><li key={item.id}><button type="button" className="category-item" onClick={()=>onOpen(item,category)}>{item.photos?.[0]?<img loading="lazy" src={'/api/photos/'+item.photos[0]+'?size=thumb'} alt=""/>:<ImageIcon size={24}/>}<span><b>{item.name}</b><small>{item.vehicle}</small><small>{item.part_number}</small></span><span className="category-item-price">{money(item.price)}</span><ChevronRight size={16}/></button></li>)}</ul>}{total>30&&<div className="category-pages"><button type="button" className="quiet" disabled={page===1} onClick={()=>setPage(p=>p-1)}>Prethodna</button><span>{page} od {Math.ceil(total/30)}</span><button type="button" className="quiet" disabled={page*30>=total} onClick={()=>setPage(p=>p+1)}>Sljedeća</button></div>}</>}
  </div>}
 </div>;})}</>;
}
