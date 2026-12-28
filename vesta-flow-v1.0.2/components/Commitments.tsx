'use client';
import {useEffect,useState} from 'react';

type Item={person:string;source:string;name:string;body:string;occurred:number};
const base=(process.env.NEXT_PUBLIC_FUB_WEB_BASE_URL||'https://app.followupboss.com/2/people/view').replace(/\/+$/,'');
export default function Commitments({broker,tasks}:{broker:number;tasks:boolean}){
 const [items,setItems]=useState<Item[]>([]),[canClose,setCanClose]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(false),[reload,refresh]=useState(0);
 const url='/api/flow/commitments?brokerId='+broker;
 useEffect(()=>{
  const ctrl=new AbortController();
  async function load(){
   try{
    const res=await fetch(url,{cache:'no-store',signal:ctrl.signal});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(!ctrl.signal.aborted){setItems(data.items);setCanClose(data.canClose);setError(false)}
   }catch{if(!ctrl.signal.aborted)setError(true)}
  }
  void load();const timer=setInterval(load,120000);
  return ()=>{ctrl.abort();clearInterval(timer)}
 },[url,reload]);
 async function resolve(item:Item,decision:string){
  setBusy(true);
  try{
   const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source:item.source,person:item.person,decision})});
   if(!r.ok)throw Error();
   setItems(old=>old.filter(x=>x.source!==item.source));refresh(x=>x+1);
  }catch{setError(true)}finally{setBusy(false)}
 }
 if(!items.length&&!error)return null;
 return <section className="flowPromises" aria-label="Open broker commitments">
  <h2>Promises to follow up on · {items.length}</h2>
  <p>From sent messages in FUB. Confirm what is still open. These reminders stay in Flow.</p>
  {error&&<p role="alert">Couldn’t confirm the latest reminders. <button onClick={()=>refresh(x=>x+1)}>Refresh</button></p>}
  {items.slice(0,tasks?items.length:3).map(x=><article key={x.source}>
   <strong>{x.name}</strong> · {new Date(x.occurred*1000).toLocaleDateString()}
   <p>{x.body}</p>
   <a href={base+'/'+encodeURIComponent(x.person)} target="_blank" rel="noopener noreferrer">Open in FUB ↗</a>
   {canClose&&<><button disabled={busy||error} onClick={()=>resolve(x,'fulfilled')}>Mark fulfilled</button>
   <button disabled={busy||error} onClick={()=>resolve(x,'dismissed')}>Not a promise</button></>}
  </article>)}
  {!tasks&&items.length>3&&<p>See all commitments in My Tasks.</p>}
 </section>
}
