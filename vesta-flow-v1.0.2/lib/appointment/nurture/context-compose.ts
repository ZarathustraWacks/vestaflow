import {library,propose,normalize,type Context as LibraryContext,type Fact,type Proposal} from './engine';
import {situationApproaches,hookPlan} from './detail-hooks';
import {propertyTechniqueBlocked} from './connection';
import {automaticEvidence,supportsField,manualField,policyField} from './evidence-matching';
import type {ComposePacket,ComposeSelection,ComposeSource} from '../composition';
export function situationFields(selection:ComposeSelection,channel:'sms'|'email'){
 const a=situationApproaches.find(a=>a.id===selection.templateId),t=library.techniques.find(t=>t.id===a?.techniqueId),m=library.messages.find(m=>m.approachId===a?.id&&m.phase===(selection.phase||'opening')&&m.channel===channel);
 return [...new Set([...(t?.requiredFacts||[]),...(m?.requiredSlots||[]).filter(k=>k!=='broker_name')])];
}
export function suggestedFields(approachId:string,input:ComposeSource|ComposeSource[]|undefined,channel:'sms'|'email',phase:ComposeSelection['phase']='opening'){
 const sources=Array.isArray(input)?input:input?[input]:[],fields=situationFields({templateId:approachId,phase} as ComposeSelection,channel),values:Record<string,string>={},bindings:Record<string,string>={};
 for(const k of fields){
  const unitConcern=approachId.startsWith('OUT-033-')&&k==='customer_concern'&&sources.some(s=>s.cues?.includes('unit-approval'));
  const source=sources.find(s=>automaticEvidence(s)&&(!unitConcern||s.cues?.includes('unit-approval'))&&supportsField(k,s))||(policyField(k)?sources.find(s=>s.kind==='crm-record'):undefined);
  const value=k==='supported_channels'?(channel==='sms'?'text messages':'email'):k==='inquiry_event_at'?source?.at||'':source&&!manualField(k)?source.text:'';
  values[k]=value;bindings[k]=value?source?.id||'':'';
 }
 return {values,bindings};
}
function anchored(value:string,source:ComposeSource){const needle=normalize(value);return !!needle&&[source.text,source.at,...source.references.flatMap(r=>[r.quote,r.id,r.at||''])].some(s=>normalize(s).includes(needle));}
export function libraryComposition(input:{leadId:string;name:string;channel:'sms'|'email';packet:ComposePacket;selection:ComposeSelection;waiting:boolean;variant?:number;now?:Date;drafts?:any[];history?:any[]}){
 const {packet,selection}=input,entry=situationApproaches.find(a=>a.id===selection.templateId),now=input.now||new Date(),delivery=packet.delivery;
 if(!entry)throw Error('Choose one of the 180 catalog approaches and review its required evidence.');
 if(!selection.reviewedAt||!Number.isFinite(Date.parse(selection.reviewedAt))||Date.parse(selection.reviewedAt)>now.getTime()||now.getTime()-Date.parse(selection.reviewedAt)>24*3600000)throw Error('Situation review expired. Review the current evidence again.');
 if((input.waiting||packet.timingHold)&&!['OUT-060-B','OUT-060-C'].includes(entry.id))throw Error('The customer’s timing requires a permission-based check-in approach.');
 const legacy={techniqueId:entry.techniqueId,approachId:entry.id,phase:selection.phase||'opening',sourceId:selection.sourceIds[0],values:selection.values||{},reviewed:true};
 if(propertyTechniqueBlocked(legacy,input.channel))throw Error('This property-specific approach requires verified inventory and listing evidence; current activity is not proof of availability.');
 if(!delivery?.ownerId||!delivery.brokerName)throw Error('Current broker and customer context are unavailable. Refresh the evidence.');
 const t=library.techniques.find(t=>t.id===entry.techniqueId)!,m=library.messages.find(m=>m.approachId===entry.id&&m.phase===(selection.phase||'opening')&&m.channel===input.channel)!;
 const selected=packet.sources.filter(s=>selection.sourceIds.includes(s.id)),first=selected[0],facts:Record<string,Fact>={};
 const missing:string[]=[];
 for(const field of situationFields(selection,input.channel)){
  const value=(selection.values?.[field]||'').trim(),source=packet.sources.find(s=>s.id===selection.bindings?.[field]);
  if(field==='supported_channels'&&value===(input.channel==='sms'?'text messages':'email')){facts[field]={personId:input.leadId,sourceId:'channel-policy:'+input.channel,kind:'channel-policy',value,at:now.toISOString(),verified:true,customerSafe:true};continue;}
  if(!value||!source||!supportsField(field,source)||!anchored(value,source)){missing.push(field.replaceAll('_',' '));continue;}
  facts[field]={personId:input.leadId,sourceId:source.id,kind:m.slotKinds[field]||'broker-reviewed',value,at:source.at||now.toISOString(),verified:true,customerSafe:true};
 }
 if(missing.length)throw Error('Review required facts and bind each value to its supporting evidence: '+missing.join(', '));
 const prior=(input.drafts||[]).filter(d=>d.leadId===input.leadId&&d.composition?.libraryProposal).map(d=>{
  const p:Proposal=d.composition.libraryProposal;
  const sent=delivery.outbound.find(s=>s.brokerId===delivery.ownerId&&s.channel===input.channel&&Date.parse(s.at)>=Date.parse(d.at)&&normalize(s.body)===normalize(d.body));
  return {personId:input.leadId,contentId:p.contentId,techniqueId:p.techniqueId,approachId:p.approachId,phase:library.messages.find(m=>m.id===p.messageId)?.phase||'opening',channel:input.channel,body:d.body,at:sent?.at||d.at,signalKey:p.signalKey,kind:sent?'sent' as const:'proposed' as const};
 });
 const history=(input.history||[]).filter(h=>h.leadId===input.leadId).map(h=>({personId:input.leadId,contentId:'',techniqueId:'',approachId:'',phase:'',channel:input.channel,body:h.body,at:h.at,signalKey:'',kind:'edited' as const}));
 const eventAt=delivery.pendingReplyAt&&entry.techniqueId==='OUT-041'?delivery.pendingReplyAt:first?.at||now.toISOString();
 const latest=packet.sources.reduce((at,s)=>s.at&&Date.parse(s.at)>Date.parse(at)?s.at:at,eventAt);
 const context:LibraryContext={personId:input.leadId,ownerId:delivery.ownerId,senderBrokerId:delivery.ownerId,firstName:input.name.trim().split(/\s+/)[0],brokerName:delivery.brokerName,identityVerified:true,ownerVerified:true,sopVersion:'vesta-current-sop',channel:input.channel,channelPermitted:true,stageEligible:true,duplicateConflict:false,coverageComplete:delivery.coverageComplete,cadenceDue:delivery.cadenceDue,latestEvidenceAt:latest,evidenceCutoff:now.toISOString(),pendingCustomerReply:!!delivery.pendingReplyAt,pendingCustomerReplyAt:delivery.pendingReplyAt,signals:[{code:t.signalCode,personId:input.leadId,sourceIds:[...new Set([...selected.map(s=>s.id),...Object.values(selection.bindings||{}).filter(Boolean)])],observedAt:now.toISOString(),eventAt,validUntil:new Date(now.getTime()+3600000).toISOString(),status:'unknown',verified:true,reviewedApproachIds:[entry.id]}],facts,conversations:delivery.conversations,history:[...prior,...history],now:now.toISOString(),timeZone:'America/Chicago'};
 const detail=selection.reference.trim().replace(/[.!?]+$/,''),clause=detail.charAt(0).toLowerCase()+detail.slice(1),mode=selection.hookMode||'noted';
 const hookText=mode==='none'?'':mode==='check'?hookPlan(t).frames[(entry.id.charCodeAt(entry.id.length-1)-65)%3].replace('{{detail}}',clause):`For ${t.focus}, I have noted that ${clause}.`;
 const proposal=propose(context,{techniqueId:t.id,approachId:entry.id,phase:selection.phase||'opening',detailHook:hookText?{text:hookText+(input.channel==='email'?'\n\n':' '),sourceIds:selected.map(s=>s.id)}:undefined});
 if(proposal.status==='hold')throw Error('Review this situation: '+proposal.reason+(proposal.missing?.length?' ('+proposal.missing.join(', ')+')':''));
 if(proposal.body.length>1800)throw Error('This message is too long. Shorten the reviewed detail or required wording.');
 return {body:proposal.body,subject:proposal.subject,templateId:entry.id,hookId:entry.hookId,hookText,libraryProposal:proposal};
}
