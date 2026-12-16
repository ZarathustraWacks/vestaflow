import {nurturePacket} from './nurture/connection';
import {situationApproaches} from './nurture/detail-hooks';
import {hookSources,recommendApproach,relevantSources,automaticEvidence} from './nurture/evidence-matching';
import {libraryComposition,suggestedFields} from './nurture/context-compose';
import {hiddenEvidenceText} from './evidence-text';
/** Customer-scoped evidence for review-only composition; summaries never outrank dialogue. */
export const COMPOSE_VERSION='transcript-situations-v4';
export type ComposeSource={reviewOnly?:boolean;cues?:string[];id:string;kind:string;topic:string;text:string;at:string;rank:number;usable:boolean;reason:string;references:{id:string;quote:string;speaker?:string;at?:string}[]};
export type ComposePacket={version:string;personId:string;revision:string;sources:ComposeSource[];warnings:string[];coverage:Record<string,boolean>;omitted:number;sourceCounts:Record<string,number>;contactPreferenceReview:boolean;timingHold:boolean;delivery:{ownerId:string;brokerName:string;coverageComplete:boolean;cadenceDue:boolean;pendingReplyAt?:string;conversations:any[];outbound:{id:string;body:string;at:string;brokerId:string;channel:string}[]}};
export type ComposeSelection={templateId:string;sourceIds:string[];reference:string;reviewed:boolean;revision:string;phase?:'opening'|'follow-up'|'alternate-angle';values?:Record<string,string>;bindings?:Record<string,string>;hookMode?:'noted'|'check'|'none';reviewedAt?:string};
export const composeTemplates=situationApproaches;
const clean=(v:unknown,max=420)=>String(v??'').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const time=(v:any)=>{const s=String(v||'');return Number.isFinite(Date.parse(s))?s:''};
const fingerprint=(value:string)=>{let a=2166136261,b=5381;for(let i=0;i<value.length;i++){a=Math.imul(a^value.charCodeAt(i),16777619);b=Math.imul(b,33)^value.charCodeAt(i)}return (a>>>0).toString(16)+(b>>>0).toString(16)};
const contactStop=(text:string)=>/\b(?:do not contact|don.t (?:text|call|contact)|stop (?:contacting|texting|calling|messaging)|wrong number)\b/i.test(text)||/^(?:please )?stop[.!\s]*$/i.test(text.trim());
const pauseRequest=(text:string)=>/\b(?:not ready|please wait|check back|pause (?:the|my|our)|contact me (?:later|next)|reach out (?:later|next))\b/i.test(text);
const topic=(s:string)=>/fha|financ|mortgage|lender|approval|loan/i.test(s)?'financing':/daughter|son\b|family|sister|brother|parent/i.test(s)?'family':/budget|price|\$|afford/i.test(s)?'budget':/timing|wait|ready|month|year|later/i.test(s)?'timing':/building|condo|unit|property|duplex|home/i.test(s)?'property':'needs';
export function composePacket(detail:any,transcripts:any,shilo:any,now=Date.now()):ComposePacket{
 const personId=String(detail.lead.id),sources:ComposeSource[]=[],warnings:string[]=[];
 const coverage:Record<string,boolean>={transcripts:transcripts?.ok===true&&String(transcripts.personId)===personId,summaries:shilo?.ok===true&&shilo.status?.stale!==true,...Object.fromEntries(['notes','calls','textMessages','events','appointments','tasks'].map(k=>[k,detail.availability?.[k]?.ok===true]))};
 const add=(source:ComposeSource)=>{if(!source.text||sources.some(s=>s.id===source.id))return;if(hiddenEvidenceText(source.text)||source.references.some(r=>hiddenEvidenceText(r.quote))){warnings.push('Some source bodies are unavailable. Privacy placeholders were excluded from wording and evidence; available archived call passages remain separate context.');return}if(source.at&&Date.parse(source.at)>now){warnings.push('Future-dated evidence was withheld.');return}sources.push(source)};
 if(coverage.transcripts){
  const facts=new Map<string,any>();for(const f of [...(transcripts.facts||[]),...(transcripts.confirmed||[])])facts.set(f.id,f);
  for(const f of facts.values()){
   const refs=(f.evidence||[]).filter((e:any)=>e.callId&&e.digest&&e.quote).slice(0,2).map((e:any)=>({id:`call:${e.callId}:${e.digest}:${e.segment}`,quote:String(e.quote).trim().slice(0,240)+(String(e.quote).trim().length>240||e.quoteTruncated?' [passage truncated]':''),speaker:clean(e.speakerName||e.speaker,80),at:time(e.timestamp||f.sourceAt)}));
   const usable=['confirmed','proposed'].includes(f.status)&&!f.newerEvidenceNeedsReview&&!transcripts.coverage?.currentCheckUnavailable&&refs.length>0;
   add({id:`transcript:${f.id}:${f.revision}`,kind:f.status==='confirmed'?'confirmed-transcript':'transcript-finding',topic:f.topic||topic(f.text),text:clean(f.text,1200),reviewOnly:String(f.text).length>420||/^(?:Broker-stated|Broker commitment)/i.test(f.text),cues:/spot approval|(?:unit|condo|building).*(?:approv|eligib)/i.test(f.text)?['unit-approval']:[],at:time(f.sourceAt),rank:f.status==='confirmed'?100:95,usable,reason:!usable?'Resolved, superseded, conflicting, or not currently verifiable.':f.basis==='reviewer-clarification'?'Human clarification linked to these passages; its wording is not verbatim dialogue. Check current relevance.':f.status==='confirmed'?'Confirmed detail; verify it is still appropriate to reference.':'Proposed detail; check the dialogue and meaning before using it.',references:refs});
  }
  if(transcripts.coverage?.pendingExtraction)warnings.push('Transcript extraction is still catching up.');
  if(transcripts.coverage?.partial)warnings.push('The transcript view is bounded; additional passages may exist.');
  if(transcripts.coverage?.currentCheckUnavailable)warnings.push('Current transcript identity and review state could not be checked.');
  if(transcripts.coverage?.archiveLastCaptureAt&&now-Date.parse(transcripts.coverage.archiveLastCaptureAt)>3600000)warnings.push('The latest archive capture is over an hour old; recent calls may be missing.');
 }else warnings.push('Transcript details are unavailable for this customer.');
 for(const key of ['textMessages','notes','calls','events','appointments','tasks']){
  const rows=key==='tasks'?(detail.tasks||[]):detail.collections?.[key]||[];
  for(const r of rows){
   if(r.personId!=null&&String(r.personId)!==personId||Array.isArray(r.personIds)&&!r.personIds.map(String).includes(personId))continue;
   const text=clean(r.body||r.message||r.note||r.description||r.name||r.title||r.outcome);if(!text||!r.id)continue;
   const incoming=key==='textMessages'&&(/^(?:inbound|incoming)\b/i.test(r.direction||r.type||'')||r.isIncoming===true);
   const kind=incoming?'customer-message':key==='textMessages'?'broker-message':key==='events'?'property-activity':key==='tasks'?'task':key==='appointments'?'appointment':key==='calls'?'call-record':'crm-note';
   add({id:`fub:${key}:${r.id}`,kind,topic:topic(text),text,at:time(r.sent||r.startedAt||r.created||r.createdAt||r.dueAt||r.start),rank:incoming?90:key==='notes'?80:key==='tasks'||key==='appointments'?75:key==='events'?40:65,usable:!['broker-message','property-activity','call-record'].includes(kind),reason:incoming?'Direct customer message; review its latest meaning.':kind==='property-activity'?'Activity is context, not proof of a preference or current availability.':kind==='broker-message'?'Prior broker wording is context, not a customer statement.':'Recorded context; review who said it and whether it is current.',references:[{id:`fub:${key}:${r.id}`,quote:text.slice(0,240)}]});
  }
 }
 const recordText=clean([detail.lead.stage?`CRM stage: ${detail.lead.stage}`:'',detail.lead.source?`Lead source: ${detail.lead.source}`:'',detail.lead.timeframeStatus?`Recorded timeframe: ${detail.lead.timeframeStatus}`:''].filter(Boolean).join('. '));
 if(recordText)add({id:`crm:record:${personId}`,kind:'crm-record',topic:'context',text:recordText,at:'',rank:30,usable:false,reason:'Current record context; a stage or source does not establish customer intent.',references:[]});
 const recorded=detail.lead.contactContext;if(recorded?.condition||recorded?.outcome)add({id:`crm:context:${personId}`,kind:'crm-context',topic:topic(recorded.condition||recorded.outcome),text:clean(recorded.condition||recorded.outcome),at:time(recorded.at),rank:80,usable:true,reason:'Recorded customer context; confirm the current condition.',references:[]});
 for(const c of (coverage.summaries?shilo?.calls||[]:[])){
  if(String(c.contactId)!==personId||c.identityVerified!==true||!c.analysisComplete)continue;
  const signals=clean([...(c.outcomes||[]),...(c.objections||[])].filter((x:any)=>typeof x==='string').join('; '));if(signals)add({id:`shilo:${c.id}:signals`,kind:'analysis-signal',topic:topic(signals),text:signals,at:time(c.analysisAt||c.at),rank:45,usable:false,reason:'Analysis-derived outcomes and objections support review; reconcile them with the dialogue.',references:[{id:`shilo:${c.id}`,quote:signals.slice(0,240)}]});
  const text=clean(c.summary);if(!text)continue;
  const t=topic(text),primary=sources.some(s=>s.kind.includes('transcript')&&topic(s.text)===t);
  add({id:`shilo:${c.id}:${c.analysisAt||c.at||''}`,kind:'summary',topic:t,text,at:time(c.analysisAt||c.at),rank:50,usable:!primary,reason:primary?'Supporting summary only; direct transcript evidence takes precedence.':'AI summary; corroborate its meaning before referencing a detail.',references:[{id:`shilo:${c.id}`,quote:text.slice(0,240)}]});
 }
 if(!coverage.summaries)warnings.push('Shilo summaries are unavailable.');
 if(shilo?.sample?.mayBeTruncated)warnings.push('The summary history reached its retrieval limit.');
 if(transcripts?.coverage?.identityConflictsWithheld)warnings.push('Some transcript evidence was withheld because customer identity conflicts need review.');
 if(Object.entries(coverage).some(([k,v])=>!['transcripts','summaries'].includes(k)&&!v))warnings.push('Some CRM collections are unavailable or partial.');
 for(const s of sources.filter(s=>s.usable&&s.kind.includes('transcript'))){if(sources.some(n=>n.kind==='customer-message'&&topic(n.text)===topic(s.text)&&Date.parse(n.at)>Date.parse(s.at)&&/actually|instead|no longer|changed|approved|not (?:needed|ready)|don.t/i.test(n.text))){s.usable=false;s.reason='A newer customer message may change this detail. Review the newer evidence first.'}}
 if(sources.some(s=>s.cues?.includes('unit-approval'))&&!sources.some(s=>s.cues?.includes('unit-approval')&&automaticEvidence(s)))warnings.push('Unit-specific approval evidence needs review. Borrower preapproval does not establish approval for the unit.');
 sources.sort((a,b)=>b.rank-a.rank||Date.parse(b.at||'1970')-Date.parse(a.at||'1970')||a.id.localeCompare(b.id));
 const counts:Record<string,number>={},selected:ComposeSource[]=[];for(const source of sources){const group=source.kind.includes('transcript')?'transcript':source.kind;counts[group]=(counts[group]||0)+1;const limit=group==='transcript'?24:group==='customer-message'||group==='crm-note'?6:3;if(selected.filter(s=>(s.kind.includes('transcript')?'transcript':s.kind)===group).length<limit)selected.push(source)}
 const latest=sources.filter(s=>s.kind==='customer-message').sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))[0];
 const activeFacts=coverage.transcripts?[...(transcripts.facts||[]),...(transcripts.confirmed||[])].filter((f:any)=>['proposed','confirmed'].includes(f.status)):[];
 const contactPreferenceReview=!!latest&&contactStop(latest.text)||activeFacts.some((f:any)=>contactStop(clean(f.text)));
 const timingHold=!!latest&&pauseRequest(latest.text)||activeFacts.some((f:any)=>f.status==='confirmed'&&pauseRequest(clean(f.text)));
 const omitted=sources.length-selected.length;
 const nurture=nurturePacket(detail.lead,detail.collections,detail.availability,true);
 const delivery={ownerId:nurture.ownerId,brokerName:nurture.brokerName,coverageComplete:nurture.coverageComplete,cadenceDue:nurture.cadenceDue,pendingReplyAt:nurture.pendingReplyAt,conversations:nurture.sources.filter(s=>s.connected&&s.brokerId===nurture.ownerId).map(s=>({personId,sourceId:s.id,at:s.at,senderBrokerId:nurture.ownerId,participants:[nurture.ownerId],channel:'call',personal:true,connected:true,verified:true})),outbound:(detail.collections?.textMessages||[]).filter((r:any)=>(r.personId==null||String(r.personId)===personId)&&(/^(?:outbound|outgoing)\b/i.test(r.direction||r.type||'')||r.isIncoming===false)).map((r:any)=>({id:'fub:textMessages:'+r.id,body:hiddenEvidenceText(r.body||r.message)?'':String(r.body||r.message||'').slice(0,1800),at:time(r.sent||r.created||r.createdAt),brokerId:String(r.userId||r.createdById||''),channel:'sms'})).filter((r:any)=>r.at&&Date.parse(r.at)<=now).sort((a:any,b:any)=>Date.parse(b.at)-Date.parse(a.at)).slice(0,10)};
 const packet={delivery,allEvidenceKey:fingerprint(JSON.stringify(sources)),version:COMPOSE_VERSION,personId,sources:selected,warnings:[...new Set(warnings)],coverage,omitted,sourceCounts:counts,contactPreferenceReview,timingHold};
 return {...packet,revision:fingerprint(JSON.stringify(packet))};
}
export function referenceFor(source:ComposeSource|undefined,name:string){
 if(!source||hiddenEvidenceText(source.text))return '';
 let text=source.text.split(/\s*Next step:/i)[0].trim().replace(/[.!?]+$/,'').replace(/^(?:the )?(?:customer|client)[’']s /i,'your ');
 for(const label of [name,name.split(/\s+/)[0]].filter(Boolean)){if(text.toLowerCase().startsWith(label.toLowerCase()+"'s " )||text.toLowerCase().startsWith(label.toLowerCase()+'’s ')){text='your '+text.slice(label.length+3);break}}
 for(const label of [name,name.split(/\s+/)[0],'The customer','Customer','The client','Client'].filter(Boolean)){
  if(text.toLowerCase().startsWith(label.toLowerCase()+' ')){text='you '+text.slice(label.length+1);break;}
 }
 text=text.replace(/^you is\b/i,'you are').replace(/^you has\b/i,'you have').replace(/^you needs\b/i,'you need').replace(/^you wants\b/i,'you want').replace(/^you lives\b/i,'you live').replace(/^you prefers\b/i,'you prefer');
 if(/^you\b/i.test(text))text=text.replace(/\b(?:her|his|their) (daughter|son|family|budget|search|unit|home|building|timeline|lender)\b/gi,'your $1');
 return text.length<=220?text:(text.match(/^.{1,219}[.!?](?:\s|$)/)?.[0].trim()||'');
}
export function selectionForApproach(packet:ComposePacket,name:string,templateId:string,channel:'sms'|'email'='sms',phase:ComposeSelection['phase']='opening'):ComposeSelection{
 const hooks=hookSources(templateId,packet.sources),parts=hooks.map(s=>({source:s,text:referenceFor(s,name)}));
 const included:typeof parts=[];let reference='';
 for(const part of parts){if(!part.text)continue;const next=[reference,part.text].filter(Boolean).join('; ');if(next.length<=220){reference=next;included.push(part)}}
 const suggested=suggestedFields(templateId,packet.sources,channel,phase);
 return {templateId,phase,hookMode:included.length?(included.some(p=>p.source.kind!=='confirmed-transcript')?'check':'noted'):'none',sourceIds:included.map(p=>p.source.id),reference,values:suggested.values,bindings:suggested.bindings,reviewed:false,revision:packet.revision};
}
export function defaultComposeSelection(packet:ComposePacket,name:string,waiting=false):ComposeSelection{
 const templateId=waiting||packet.timingHold?'OUT-060-B':packet.delivery.pendingReplyAt?'OUT-041-B':recommendApproach(packet.sources);
 return selectionForApproach(packet,name,templateId);
}
export function composeReceipt(packet:ComposePacket,selection?:ComposeSelection){return {version:packet.version,personId:packet.personId,revision:packet.revision,coverage:packet.coverage,warnings:packet.warnings,omitted:packet.omitted,sourceCounts:packet.sourceCounts,situation:selection?{approachId:selection.templateId,phase:selection.phase||'opening',hookMode:selection.hookMode||'noted',bindings:selection.bindings}:null,consideredSourceIds:packet.sources.map(s=>s.id),selectedSources:packet.sources.filter(s=>selection?.sourceIds.includes(s.id)||Object.values(selection?.bindings||{}).includes(s.id))};}
export function composeProposal(input:{leadId:string;name:string;channel:'sms'|'email';packet:ComposePacket;selection:ComposeSelection;waiting:boolean;variant?:number;now?:Date;drafts?:any[];history?:any[]}){
 const {packet,selection}=input;
 if(hiddenEvidenceText(selection.reference)||Object.values(selection.values||{}).some(hiddenEvidenceText))throw Error('A selected detail contains unavailable source wording. Refresh the evidence and review an available passage.');
 if(packet.personId!==input.leadId||selection.revision!==packet.revision)throw Error('Customer evidence changed. Review the details before preparing a message.');
 if(packet.contactPreferenceReview)throw Error('The latest customer evidence needs a contact-preference review before outreach.');
 if((input.waiting||packet.timingHold)&&!['OUT-060-B','OUT-060-C'].includes(selection.templateId))throw Error('The customer’s timing requires a permission-based check-in approach.');
 const refs=packet.sources.filter(s=>selection.sourceIds.includes(s.id));
 if(!selection.reviewed||refs.length!==new Set(selection.sourceIds).size||refs.some(s=>!s.usable)||(selection.hookMode!=='none'&&(!refs.length||!selection.reference.trim()))||selection.reference.length>220)throw Error('Choose supporting evidence and review the customer detail before preparing this situation.');
 if(selection.hookMode!=='none'){const allowed=new Set([...relevantSources(selection.templateId,packet.sources),...hookSources(selection.templateId,packet.sources)].map(s=>s.id));if(refs.some(s=>!automaticEvidence(s)||!allowed.has(s.id)))throw Error('Choose customer evidence relevant to this situation before using a detail hook.');}

 return {...libraryComposition(input),receipt:composeReceipt(packet,selection)};
}
