'use client';
import React,{useEffect,useRef,useState} from 'react';
type Result={reviewPlan?:{kind:'stop'|'timing'|'history'|'review';next:string;outline?:string};brief?:{goal:string;why:string;unknowns:string[];checks:string[];facts:{label:string;quote:string;at:string;speaker:string}[]};status:'draft'|'hold';message:string;subject:string;strategy:string;evidence:{id:string;quote:string;speaker:string;at:string;kind?:string;scope?:string}[];conversation?:{primary?:{contactAt:string;clockBasis:string}|null;recentMessages:number;unavailableMessages:number;archivePartial:boolean;evidenceOmitted:boolean};warnings:string[];evidenceAsOf:string;generatedAt:string;requiresReview:true;sent:false;version:string};
type Props={onReady?:(result:Result,id:string)=>boolean;choices?:unknown;personId:string;channel:'sms'|'email';pathId?:string;outcomeId?:string;previousDraft?:string;disabled?:boolean;onUse?:(result:Result,edited:string,requestId:string)=>Promise<void>|void};
export default function GenerateMessage({onReady,choices,personId,channel,pathId='',outcomeId='',previousDraft='',disabled=false,onUse}:Props){
 const readyRef=useRef(onReady);readyRef.current=onReady;
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[instructions,setInstructions]=useState(''),[result,setResult]=useState<Result|null>(null),[edited,setEdited]=useState(''),[pending,setPending]=useState(''),[reviewed,setReviewed]=useState(false),[notice,setNotice]=useState('');
 const [revise,setRevise]=useState(false);
 const request=useRef<any>(null),active=useRef(true),attempt=useRef(0),scope=JSON.stringify([personId,channel,pathId,outcomeId]),scopeRef=useRef(scope);scopeRef.current=scope;
 const storage='vesta:message-agent:'+scope;
 const choiceVersion=JSON.stringify(choices||{}).split('').reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619),2166136261);
 useEffect(()=>{active.current=true;try{const saved=sessionStorage.getItem(storage);if(saved){const parsed=JSON.parse(saved);if(parsed.id&&(parsed.choiceVersion===choiceVersion||(!choices&&!parsed.choiceVersion))&&Date.now()-parsed.at<600000){request.current={id:parsed.id};setPending(parsed.id)}}}catch{}return()=>{active.current=false}},[storage]);
 const keep=(id:string)=>{setPending(id);try{sessionStorage.setItem(storage,JSON.stringify({id,choiceVersion,at:Date.now()}))}catch{}};
 const clear=()=>{setPending('');try{sessionStorage.removeItem(storage)}catch{}};
 const [phase,setPhase]=useState('');
 const [historyWarning,setHistoryWarning]=useState('');
 const run=async(resume=false)=>{
  if(disabled)return;const ticket=++attempt.current;setBusy(true);setPhase(resume?'Reconnecting to your draft…':'Checking contact history…');setError('');setNotice('');setReviewed(false);const startedScope=scope;
  if(resume)setHistoryWarning('Resumed request. Check the latest FUB history and restrictions before use.');
  const valid=()=>ticket===attempt.current&&active.current&&scopeRef.current===startedScope;
  try{
   let id=request.current?.id;
   if(!resume){setHistoryWarning('');id=crypto.randomUUID();request.current={id};keep(id);setResult(null);
    const response=await fetch('/api/message-agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,requestedAt:new Date().toISOString(),personId,channel,pathId,outcomeId,instructions,choices,previousDraft:revise?(edited||previousDraft):''}),signal:AbortSignal.timeout(60000)});const data=await response.json();
    if(!valid())return;
    if(data.historyWarning)setHistoryWarning(data.historyWarning);
    if(!response.ok){if(response.status<500||data.retryableRequest===false){clear();request.current=null}throw Error(data.error||data.detail||'Generation could not start.')}
   }
   if(!id)throw Error('No request to resume.');
   const until=Date.now()+120000;
   let transient=0;
   setPhase('Checking draft progress…');
   for(let i=0;i<60&&Date.now()<until;i++){
    if(!valid())return;
    let response:Response,data:any;
    try{
     response=await fetch('/api/message-agent?'+new URLSearchParams({id,personId}),{cache:'no-store',signal:AbortSignal.timeout(12000)});
     if([502,503,504].includes(response.status))throw Error('Status temporarily unavailable.');
     data=await response.json();
    }catch{
     if(!valid())return;
     setPhase('Reconnecting to the same draft…');if(++transient>2)throw Error('Status unavailable. Resume this request to check for your draft.');
     await new Promise(resolve=>setTimeout(resolve,1000*transient));
     continue;
    }
    if(!valid())return;
    if(response.status===404||response.status===410){clear();request.current=null;throw Error('This request is no longer available. Check the current conversation before generating again.')}
    if(!response.ok)throw Error(data.error||data.detail||'Status could not be checked. Resume this same request.');
    if(data.id!==id||data.personId!==personId||(data.channel&&data.channel!==channel)||data.sent!==false)throw Error('Generation receipt did not match this contact.');
    transient=0;
    const stage=data.phase||data.status;
    setPhase(stage==='preparing'?'Reading messages and call evidence…':stage==='reviewing'?'Checking the draft against the conversation…':stage==='creating'?'Starting the writer…':'Writing your draft…');
    if(data.status==='error'){clear();request.current=null;throw Error(data.error||'Generation stopped. No message was sent.')}
    if(data.status==='complete'){
     if(!valid())return;const r=data.result;if(!r||r.requiresReview!==true||r.sent!==false||!['draft','hold'].includes(r.status))throw Error('Draft needs verification.');
     setResult(r);setEdited(r.message);clear();if(r.status==='draft'&&readyRef.current?.(r,id)){setNotice('Draft added to Your message above. Review and edit there. Nothing has been sent.');return}setNotice(r.status==='hold'?'Review the evidence before drafting. Nothing has been sent.':'Draft ready for your review. Nothing has been sent.');return;
    }
    await new Promise(resolve=>setTimeout(resolve,i<6?2000:4000));
   }
   throw Error('Still preparing. Resume this request without paying for another generation.');
  }catch(e){if(valid())setError(e instanceof Error?e.message:'Generation is unavailable.')}finally{if(valid())setBusy(false)}
 };
 const use=async()=>{if(!result||!reviewed||busy||disabled||result.status!=='draft')return;setBusy(true);setError('');try{const r=await fetch('/api/message-agent?'+new URLSearchParams({id:request.current.id,personId}),{cache:'no-store'});if(!r.ok)throw Error('Contact access changed. Refresh before using this draft.');
  const receipt=await r.json();
  if(!active.current||scopeRef.current!==scope||receipt.id!==request.current.id||receipt.personId!==personId||(receipt.channel&&receipt.channel!==channel)||receipt.sent!==false||receipt.status!=='complete'||receipt.result?.generatedAt!==result.generatedAt||receipt.result?.status!=='draft')throw Error('The draft changed. Review the current conversation before using it.');
  if(onUse)await onUse(result,edited,request.current.id);else await navigator.clipboard.writeText(edited);setNotice(onUse?'Added to your editable message. Review it before copying.':'Copied. Send only after checking the current contact in FUB.')}catch(e){setError(e instanceof Error?e.message:'Draft could not be used.')}finally{setBusy(false)}};
 return <section aria-label="On-demand message generator" style={{border:'1px solid #ccd5df',borderRadius:10,padding:14,margin:'12px 0'}}>
  <p><b>Generate from current evidence</b><br/><small>Each click starts a new draft. The latest request is shown. Uses available conversation evidence and your selected approach.</small></p>
  <label>Adjust the approach (optional)<textarea aria-label="Message generation instructions" value={instructions} maxLength={1000} rows={2} disabled={busy} onChange={e=>setInstructions(e.target.value)} placeholder="For example: warmer, shorter, focus on their latest question"/></label>
  {(previousDraft||edited)&&<button type="button" aria-pressed={revise} disabled={busy||Boolean(pending)} onClick={()=>setRevise(!revise)}>{revise?'Revising existing wording · switch to fresh draft':'Start fresh · use existing wording instead'}</button>}
  <button disabled={busy||disabled} aria-busy={busy} style={busy?{background:'#e5e7eb',color:'#374151',cursor:'progress'}:undefined} onClick={()=>void run(false)}>{busy?<><svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" style={{verticalAlign:'middle',marginRight:8}}><circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="2" strokeDasharray="36 15" fill="none"><animateTransform attributeName="transform" type="rotate" from="0 10 10" to="360 10 10" dur="0.9s" repeatCount="indefinite"/></circle></svg>Generating…</>:result?'Generate another message':'Generate message'}</button>
  {busy&&<small role="status"> {phase}</small>}
  {pending&&!busy&&<button disabled={disabled} onClick={()=>void run(true)}>Resume generation</button>}
  {pending&&!busy&&<small> This request is retained briefly so retries do not start another paid run.</small>}
  {historyWarning&&<p role="status">{historyWarning}</p>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {result?.status==='hold'&&result.reviewPlan&&<section role="status" aria-label="Review before outreach" style={{padding:12,border:'1px solid currentColor',borderRadius:8,marginTop:10}}>
   <strong>{{stop:'Contact restriction',timing:'Wait before contacting',history:'Check missing history',review:'Review evidence'}[result.reviewPlan.kind]}</strong>
   <p>{result.reviewPlan.next}</p>
   <a href={`https://vestapreferred.followupboss.com/2/people/view/${encodeURIComponent(personId)}`} target="_blank" rel="noopener noreferrer">Check conversation in FUB ↗</a>
   {['history','timing'].includes(result.reviewPlan.kind)&&result.reviewPlan.outline&&<label>Planning draft only · Do not send
    <textarea key={result.generatedAt} aria-label="Planning draft only" rows={3} defaultValue={result.reviewPlan.outline}/>
    <small>Private scratch text. Edits are temporary and cannot be transferred to the outgoing message.</small>
   </label>}
  </section>}
  {result&&<div><p>{result.strategy}</p>
   {result.brief&&<section aria-label="Customer briefing"><strong>{result.brief.goal}</strong><p>{result.brief.why}</p>
    {result.brief.facts.map((f,i)=><blockquote key={i}><b>{f.label}</b> · {f.speaker} · {f.at?new Date(f.at).toLocaleDateString():'Date unknown'}<br/>{f.quote}</blockquote>)}
    {result.brief.unknowns.length>0&&<p>Check before use · {result.brief.unknowns.join(' · ')}</p>}
    <small>{result.brief.checks.join(' · ')}. Edits still require human review.</small></section>}
   {result.conversation&&<p><b>Conversation used</b><br/>
    {result.conversation.primary?<span>Latest verified call · {new Date(result.conversation.primary.contactAt).toLocaleString()}{result.conversation.primary.clockBasis==='call-record-created'?' (record time)':''}</span>:<span>No verified primary call</span>}
    <br/>{result.conversation.recentMessages} {result.conversation.primary?'messages since the call':'recent messages'} included
    {result.conversation.unavailableMessages>0&&<> · {result.conversation.unavailableMessages} unavailable or unverified</>}
   </p>}{result.warnings?.length>0&&<ul>{result.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>}
   {result.status==='draft'?<><label>Generated message · editable<textarea aria-label="Generated message" rows={5} maxLength={channel==='sms'?600:1800} value={edited} disabled={busy} onChange={e=>{setEdited(e.target.value);setReviewed(false)}}/></label>{result.subject&&channel==='email'&&<p>Suggested subject: {result.subject}</p>}
   <label><input type="checkbox" checked={reviewed} disabled={busy} onChange={e=>setReviewed(e.target.checked)}/> I reviewed the evidence, wording, recipient and channel permission.{historyWarning?' I also checked earlier FUB records for restrictions.':''}</label><button disabled={!reviewed||!edited.trim()||busy||disabled} onClick={()=>void use()}>{onUse?'Use this draft':'Copy reviewed message'}</button></>:<p><b>Review needed before drafting.</b></p>}
   <details><summary>Evidence used · {new Date(result.evidenceAsOf).toLocaleString()}</summary>{result.evidence.map((e,i)=><blockquote key={i}>{e.quote}<small> — {e.speaker} · {e.kind||'evidence'} · {e.scope?.replaceAll('-',' ')} · {e.at?new Date(e.at).toLocaleString():'time unknown'}</small></blockquote>)}<p>Evidence may be incomplete. A draft is not proof of delivery or a completed action.</p></details>
  </div>}
 </section>;
}
