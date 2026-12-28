'use client';
import {useEffect,useState} from 'react';

type Proposal={comparisons?:{person:string;before:string;after:string;prompt:string;request:string}[];scope:string;category:string;instruction:string;contacts:number;revision:number;enabled:boolean};
type Counts=Record<string,number>;
type Group={scope:string;prompt:string;model:string;strategy:Record<string,string>;generated:number;matched:number;edited:number};
type Example={id:string;person:string;broker:number;original:string;flow:string[];sent?:string;state:string;changes:string[];source?:string;sentAt?:number;prompt:string;scope:string;outsideFlow:string[]};
type Report={groups:Group[];proposals:Proposal[];states:Counts;examples:Example[];truncated:boolean;workerConfigured:boolean};
const endpoint='/api/flow/message-improvements?mode=';
function description(g?:Group){if(!g)return 'Earlier approach';return Object.values(g.strategy).filter(Boolean).join(' · ')}
type TrialResult={state:string;decision?:string;body?:string;subject?:string;review?:string;warnings?:string[]};
function Trial({proposal,request}:{proposal:Proposal;request:string}){
 const [result,setResult]=useState<TrialResult>(),[busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 async function run(poll:boolean){
  const {scope,category,revision}=proposal;
  setError(false);setBusy(true);
  try{
   const response=await fetch(endpoint+'trial',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({scope,category,revision,request,poll})});
   if(!response.ok)throw Error();
   const receipt=await response.json();
   if(!receipt.ok)throw Error();
   setResult(receipt);
  }catch{setError(true)}finally{setBusy(false)}
 }
 const pending=result?.state==='submitted'||result?.state==='creating';
 useEffect(()=>{
  if(!pending||busy||error)return;
  const timer=setTimeout(()=>void run(true),3500);
  return ()=>clearTimeout(timer);
 },[result,busy,error,pending]);
 return <div>
  {!result&&<><p>Try the proposed instruction using saved citations and the plan. The full conversation may be unavailable. Each trial uses up to two paid sessions with a combined $0.10 budget. Nothing is sent or published.</p>
  <button type="button" disabled={busy} onClick={()=>void run(false)}>Test proposed wording · $0.10 budget</button></>}
  {error&&<p role="alert">Trial unavailable. Check this example and try again. {pending&&<button type="button" onClick={()=>void run(true)}>Resume trial</button>}</p>}
  {pending&&!error&&<p role="status">Checking the proposed wording…</p>}
  {result?.state==='error'&&<p role="alert">Trial stopped. No wording was approved.</p>}
  {result?.state==='complete'&&<><strong>Trial · {result.review||result.decision}</strong>
   {result.subject&&<p>{result.subject}</p>}<p>{result.body||'Held for review'}</p>
   {result.warnings?.map((w,i)=><p key={i}>{w}</p>)}
   <small>Compare with the saved draft and sent wording above. Wording can vary between runs.</small></>}
 </div>
}
export default function Tracking(){
 const [data,setData]=useState<Report>(),[busy,setBusy]=useState(false),[notice,setNotice]=useState('');
 async function load(change?:Proposal){
  setBusy(true);setNotice('');
  try{
   if(change){
    const {scope,category,revision,enabled}=change;
    const receipt=await fetch(endpoint+'refinement',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({scope,category,revision,enabled:!enabled})});
    if(!receipt.ok)throw Error('Refresh and review the current prompt decision before retrying.');
    setData(undefined);
   }
   const r=await fetch(endpoint+'tracking',{cache:'no-store'});
   if(!r.ok)throw Error('Tracking unavailable. Refresh to check the current revision.');
   const next=await r.json();
   if(!next.states||!Array.isArray(next.groups)||!Array.isArray(next.proposals)||!Array.isArray(next.examples))
    throw Error('This API version does not provide send tracking yet.');
   setData(next);
   if(change)setNotice('Saved for future drafts in this approach.');
  }catch(e){setNotice(e instanceof Error?e.message:'Refresh tracking.')}
  finally{setBusy(false)}
 }
 useEffect(()=>{void load()},[]);
 return <section aria-label="Sent messages and prompt review">
  <h2>Sent messages and prompt review</h2>
  <button type="button" disabled={busy} onClick={()=>void load()}>Refresh tracking</button>
  <p role="status">{busy?'Checking saved observations…':notice}</p>
  {data&&<>
   <p>All brokers · {data.truncated?'Latest 1,000 generations only':'All tracked generations'} · {Object.entries(data.states).map(([k,v])=>k+' '+v).join(' · ')||'Awaiting the first draft'}</p>
   {!data.workerConfigured&&<p role="alert">The FUB observer is disabled or lacks credentials.</p>}
   <p>Only a unique exact match to generated or edited wording counts. Possible edits and ambiguous matches are excluded. Change labels are estimates.</p>
   <h3>Prompt changes</h3>
   {!data.proposals.length&&<p>Suggestions appear after the same change pattern across three distinct customers. No changes are applied automatically.</p>}
   {data.proposals.map(p=><article key={p.scope+p.category}>
    <strong>{description(data.groups.find(g=>g.scope===p.scope))}</strong>
    <p>Scope {p.scope} · {p.category} · {p.contacts} customers · revision {p.revision}</p><p>{p.instruction}</p>
    {!!p.comparisons?.length&&<details><summary>Compare saved corrections before deciding</summary>
     {p.comparisons.map(c=><article key={c.request}><strong>Customer {c.person} · prompt {c.prompt}</strong>
     <p>Draft · {c.before}</p><p>Sent · {c.after}</p>{!p.enabled&&<Trial key={c.request+p.revision} proposal={p} request={c.request}/>}</article>)}
     <p>Only the instruction above is reused. The examples stay out of other customers’ prompts.</p></details>}
    <button type="button" disabled={busy} onClick={()=>void load(p)}>{p.enabled?'Remove from future drafts':'Approve for future drafts'}</button>
   </article>)}
   <h3>Recent comparisons</h3>
   {data.examples.map(e=><details key={e.id}>
    <summary>Customer {e.person} · broker {e.broker} · {e.state} · {e.changes.join(', ')}</summary>
    <p>Scope {e.scope} · prompt {e.prompt} · request {e.id}</p>
    <strong>Generated</strong><p>{e.original}</p>
    {e.flow.map((v,i)=><p key={i}>Flow version {i+1} · {v}</p>)}
    {e.sent&&<><strong>{e.state==='matched'?'FUB match':'Possible FUB match'} · {e.source}</strong><p>{e.sent}</p><p>{e.sentAt&&new Date(e.sentAt*1000).toLocaleString()} · Changes since last saved version {e.outsideFlow.join(', ')||'none detected'}</p></>}
   </details>)}
  </>}
 </section>
}
