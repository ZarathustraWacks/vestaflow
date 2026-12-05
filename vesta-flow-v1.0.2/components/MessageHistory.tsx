'use client';
import {useEffect,useRef,useState} from 'react';
import type {Workspace} from '@/lib/appointment/engine';
import {readOutbox,queueMessage,recoveredMessages,type MessageEvidence,type MessageOutbox} from '@/lib/appointment/feedback';
export default function MessageHistory({scope,brokerId,leadId,ready,workspace,snapshot,onRestore}:{scope:string;brokerId?:number|null;leadId:string;ready:boolean;workspace:Workspace;snapshot:Omit<MessageEvidence,'id'|'createdAt'>|null;onRestore:(item:MessageEvidence)=>void}){
 const key='vesta:message-evidence:v1:'+scope;
 const [loaded,setLoaded]=useState(false),[pending,setPending]=useState(0),[error,setError]=useState(''),[items,setItems]=useState<MessageEvidence[]>([]),[historyError,setHistoryError]=useState(''),[before,setBefore]=useState<string|null>(null),[savedAt,setSavedAt]=useState('');
 const busy=useRef(false),paused=useRef(false),alive=useRef(true),timer=useRef<ReturnType<typeof setTimeout>|null>(null),recovery=useRef<MessageEvidence[]>([]),last=useRef('');
 const selectedLead=useRef(leadId);selectedLead.current=leadId;
 const run=useRef<()=>Promise<void>>(async()=>{});
 const endpoint=(lead:string)=>`/api/flow/message-feedback?brokerId=${brokerId}&leadId=${encodeURIComponent(lead)}`;
 async function mutate<T>(change:(box:MessageOutbox)=>{box:MessageOutbox;value:T}):Promise<T>{
  const apply=()=>{const result=change(readOutbox(localStorage.getItem(key)));localStorage.setItem(key,JSON.stringify(result.box));if(alive.current)setPending(result.box.pending.length);return result.value};
  return navigator.locks?.request?navigator.locks.request(key,apply):apply();
 }
 async function history(more=false){if(!brokerId||!leadId)return;const target=leadId;try{const r=await fetch(endpoint(target)+(more&&before?'&before='+encodeURIComponent(before):''),{cache:'no-store'});const data=await r.json();if(!r.ok||data.durable!==true||!Array.isArray(data.items))throw Error('Saved history could not be loaded.');if(alive.current&&selectedLead.current===target){setItems(old=>more?[...old,...data.items.filter((x:MessageEvidence)=>!old.some(y=>y.id===x.id))]:data.items);setBefore(data.nextBefore||null);setHistoryError('')}}catch{if(alive.current&&selectedLead.current===target)setHistoryError('Saved history is unavailable. Browser drafts are retained.')}}
 run.current=async()=>{
  if(busy.current||paused.current||!ready||!brokerId)return;busy.current=true;
  try{
   while(alive.current){
    const queued=await mutate(box=>{
     let migrated=0;while(migrated<recovery.current.length&&box.pending.length<100){box=queueMessage(box,recovery.current[migrated]);migrated++;}
     const row=box.pending.find(x=>!x.blocked);if(row)row.sending=true;
     return {box,value:{event:row?.event,migrated}};
    });
    recovery.current.splice(0,queued.migrated);const next=queued.event;
    if(!next)break;
    const r=await fetch(endpoint(String(next.context.leadId)),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(next)});
    let receipt:any;try{receipt=await r.json()}catch{throw Error('Central save was not confirmed.')}
    if(!r.ok){
     if([400,401,403,409,413,422].includes(r.status)){
      await mutate(box=>({box:{...box,pending:box.pending.map(x=>x.event.id===next.id?{...x,blocked:receipt.error||'This version needs review.'}:x)},value:null}));
      if(alive.current)setError('Some versions need review before central storage can accept them. Browser copies are retained.');continue;
     }
     throw Error('Central save is temporarily unavailable.');
    }
    if(receipt.durable!==true||receipt.id!==next.id)throw Error('Central save receipt did not match this version.');
    await mutate(box=>({box:{...box,pending:box.pending.filter(x=>x.event.id!==next.id)},value:null}));
    if(alive.current)setSavedAt(receipt.receivedAt||new Date().toISOString());
   }
  }catch(e){paused.current=true;if(alive.current)setError((e instanceof Error?e.message:'Central save failed.')+' Edits remain in this browser; retry to sync.');}
  finally{busy.current=false;}
 };
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;if(timer.current)clearTimeout(timer.current)}},[]);
 useEffect(()=>{if(!ready||!brokerId)return;try{const box=readOutbox(localStorage.getItem(key));setPending(box.pending.length);recovery.current=recoveredMessages(workspace);setLoaded(true);void run.current()}catch(e){setError(e instanceof Error?e.message:'Saved sync history needs recovery.')}},[ready,key,brokerId]);
 const encoded=snapshot?JSON.stringify(snapshot):'';
 useEffect(()=>{if(!loaded||!ready||!brokerId||!snapshot||!leadId||encoded===last.current)return;
  const event:MessageEvidence={...snapshot,id:crypto.randomUUID(),createdAt:new Date().toISOString()};
  void mutate(box=>({box:queueMessage(box,event),value:null})).then(()=>{last.current=encoded;if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>void run.current(),800)}).catch(e=>setError(e instanceof Error?e.message:'Message sync could not be queued.'));
 },[encoded,loaded,ready,brokerId,leadId]);
 useEffect(()=>{setItems([]);setBefore(null);setHistoryError('');if(ready&&brokerId&&leadId)void history()},[ready,brokerId,leadId]);
 useEffect(()=>{const online=()=>{paused.current=false;void run.current()};window.addEventListener('online',online);return()=>window.removeEventListener('online',online)},[]);
 const retry=async()=>{try{paused.current=false;setError('');await mutate(box=>({box:{...box,pending:box.pending.map(x=>({...x,blocked:undefined}))},value:null}));void run.current()}catch{setError('Central sync could not be restarted. Browser copies are retained.')}};
 return <div>
  {loaded&&<p role="status">{pending?`${pending} saved version${pending===1?'':'s'} awaiting central sync.`:savedAt?'Saved to Vesta for review.':'Message edits and settings will sync to Vesta.'} Training requires separate review.</p>}
  {error&&<div role="alert"><p>{error}</p><button onClick={()=>void retry()}>Retry central save</button></div>}
  {!!leadId&&<details><summary>Saved message history and recovery</summary><p>Read earlier wording and settings. Restoring creates a draft for review; it does not send a message or approve training.</p><button onClick={()=>void history()}>Refresh saved history</button>
   {historyError&&<p role="alert">{historyError}</p>}
   {!items.length&&!historyError&&<p>No central versions loaded yet. Older drafts still in this browser are recovered automatically.</p>}
   {items.map(item=><article key={item.id}><h4>{item.kind} · {item.createdAt==='1970-01-01T00:00:00.000Z'?'Original time not recorded':new Date(item.createdAt).toLocaleString()}</h4><p>{item.source==='browser-recovery'?'Recovered browser history':item.actorName||'Human message review'} · {item.context.channel}</p>{item.recoveryNote&&<p>{item.recoveryNote}</p>}
    <details><summary>Original suggestion and settings</summary><p style={{whiteSpace:'pre-wrap'}}>{item.originalBody??'No original suggestion was recorded.'}</p><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{JSON.stringify(item.context,null,2)}</pre></details>
    <p style={{whiteSpace:'pre-wrap'}}>{item.editedBody||'Settings-only version'}</p>{item.holdReason&&<p>Review feedback: {item.holdReason}</p>}<button disabled={!ready} onClick={()=>onRestore(item)}>Restore wording and settings for review</button>
   </article>)}
   {before&&<button onClick={()=>void history(true)}>Load older versions</button>}
  </details>}
 </div>;
}
