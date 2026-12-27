'use client';
import {useEffect,useState} from 'react';

type Proposal={scope:string;category:string;instruction:string;contacts:number;revision:number;enabled:boolean};
type Counts=Record<string,number>;
type Group={scope:string;prompt:string;model:string;strategy:Record<string,string>;generated:number;matched:number;edited:number;windows:Record<string,Counts>};
type Example={id:string;person:string;broker:number;original:string;flow:string[];sent?:string;state:string;changes:string[];source?:string;sentAt?:number;prompt:string;scope:string;outsideFlow:string[]};
type Report={groups:Group[];proposals:Proposal[];states:Counts;examples:Example[];truncated:boolean;workerConfigured:boolean};
const endpoint='/api/flow/message-improvements?mode=';
const rate=(n:number,d:number)=>d?(n||0)+' / '+d:'—';
function description(g?:Group){if(!g)return 'Earlier approach';return Object.values(g.strategy).filter(Boolean).join(' · ')}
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
   <p>Only a unique exact match to generated or edited wording counts. Possible edits and ambiguous matches are excluded. Change labels are estimates. Replies stop counting after another message interrupts the exchange.</p>
   <h3>Prompt changes</h3>
   {!data.proposals.length&&<p>Suggestions appear after the same change pattern across three distinct customers. No changes are applied automatically.</p>}
   {data.proposals.map(p=><article key={p.scope+p.category}>
    <strong>{description(data.groups.find(g=>g.scope===p.scope))}</strong>
    <p>Scope {p.scope} · {p.category} · {p.contacts} customers · revision {p.revision}</p><p>{p.instruction}</p>
    <button type="button" disabled={busy} onClick={()=>void load(p)}>{p.enabled?'Remove from future drafts':'Approve for future drafts'}</button>
   </article>)}
   <h3>Strategy outcomes</h3>
   <p>Windows start at the observed send. Replies and appointments show counts over covered observations. Stage changes and closings are associated observations. Multiple messages may precede one event.</p>
   {data.groups.map(g=><details key={g.scope+g.prompt+g.model}>
    <summary>{description(g)} · {g.matched} matched of {g.generated} · {g.edited} edited</summary>
    <p>{g.model} · prompt {g.prompt}</p>
    <div style={{overflowX:'auto'}}><table><thead><tr>{['Window','Mature','Replies','Interrupted','Appointments','Stage changes','Contracts','Closed'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{Object.entries(g.windows).map(([h,w])=><tr key={h}><td>{Number(h)<168?h+'h':Number(h)/24+'d'}</td><td>{w.mature||0}</td><td>{rate(w.replies,w.comparable)}</td><td>{w.interrupted||0}</td><td>{rate(w.appointments,w.appointmentCoverage)}</td><td>{w.stageChanges||0}</td><td>{w.contracts||0}</td><td>{w.closed||0}</td></tr>)}</tbody></table></div>
   </details>)}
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
