import {composeReceipt} from './composition';
import type {Context,Workspace,Draft} from './engine';
export type MessageEvidence={id:string;draftId:string;kind:'proposed'|'human-edit'|'configuration'|'held'|'copied'|'restored';source:'live-editor'|'browser-recovery';createdAt:string;originalBody:string|null;editedBody:string;context:Record<string,any>;draftContext:Record<string,any>|null;baselineContext:Record<string,any>|null;evidence:Record<string,any>|null;proposal:Record<string,any>|null;holdReason:string;recoveryNote:string;trainingEligible:false;sent:false;reviewStatus:'pending';receivedAt?:string;actorName?:string};
const keys=['leadId','name','stage','source','lane','channel','snapshotId','pathId','outcomeId','condition','conditionCleared','managerReason','messagePolicyVersion','topicPathId','nurtureSelection','composeSelection','dnc','sourceDnc'];
export function messageConfig(c:Partial<Context>|Record<string,any>):Record<string,any>{return {...(c&&'composition' in c&&c.composition?{compositionRevision:c.composition.revision}:{}),...(c&&'messageRuleSet' in c?{improvementVersion:(c as Context).messageRuleSet?.revision||'base'}:{}),...Object.fromEntries(keys.filter(k=>(c as any)?.[k]!==undefined).map(k=>[k,(c as any)[k]]))}}
function draftConfig(d:Draft|undefined){if(!d)return null;try{return messageConfig(JSON.parse(d.contextKey.replace(/^unreviewed:/,'')))}catch{return messageConfig({leadId:d.leadId,snapshotId:d.snapshotId,pathId:d.pathId,outcomeId:d.outcomeId})}}
export function messageEvidence(w:Workspace,c:Context,baseline:Context,body:string,reason:string):Omit<MessageEvidence,'id'|'createdAt'>{
 const draft=w.drafts.filter(d=>d.leadId===c.leadId).at(-1),original=draft?w.history.find(h=>h.decisionId===draft.id&&h.kind==='proposed')?.body??null:null;
 const selected=c.nurtureSelection,source=c.nurture?.sources.find(s=>s.id===selected?.sourceId);
 return {draftId:draft?.id||'unprepared:'+c.leadId,kind:draft?.status==='held'?'held':body!==original?'human-edit':JSON.stringify(messageConfig(c))!==JSON.stringify(messageConfig(baseline))?'configuration':'proposed',source:'live-editor',originalBody:original,editedBody:body,context:{...messageConfig(c),improvementVersion:draft?.improvement?.version||(draft?'base':c.messageRuleSet?.revision||'base')},draftContext:draftConfig(draft),baselineContext:messageConfig(baseline),evidence:c.composition?composeReceipt(c.composition,c.composeSelection):source?{...source,ownerId:c.nurture?.ownerId,coverageComplete:c.nurture?.coverageComplete}:null,proposal:draft?{...(draft.nurture||{}),...(draft.agent&&c.composeSelection?{techniqueId:c.composeSelection.templateId.match(/^(OUT-\d{3})-[A-Z]$/)?.[1]||''}:{}),composition:draft.composition||null,agent:draft.agent||null,improvement:draft.improvement||null}:null,holdReason:reason,recoveryNote:'',trainingEligible:false,sent:false,reviewStatus:'pending'};
}
export function recoveredMessages(w:Workspace):MessageEvidence[]{
 const result:MessageEvidence[]=[];
 for(const draft of w.drafts){
  const context=draftConfig(draft);if(!context||!context.leadId)continue;
  const original=w.history.find(h=>h.decisionId===draft.id&&h.kind==='proposed')?.body??null;
  const revisions=w.history.filter(h=>h.decisionId===draft.id);
  for(const revision of revisions){result.push({id:'recovered:'+revision.id,draftId:draft.id,kind:revision.kind==='proposed'?'proposed':'human-edit',source:'browser-recovery',createdAt:revision.at,originalBody:original,editedBody:revision.body,context,draftContext:context,baselineContext:null,evidence:null,proposal:draft.nurture?{...draft.nurture}:null,holdReason:'',recoveryNote:'Recovered from this browser. Original author and settings at each edit were not recorded; context is the retained draft context.',trainingEligible:false,sent:false,reviewStatus:'pending'})}
  if(!revisions.some(h=>h.body===draft.body))result.push({id:'recovered:latest:'+draft.id,draftId:draft.id,kind:'human-edit',source:'browser-recovery',createdAt:draft.at,originalBody:original,editedBody:draft.body,context,draftContext:context,baselineContext:null,evidence:null,proposal:draft.nurture?{...draft.nurture}:null,holdReason:'',recoveryNote:'Recovered latest browser wording; exact edit time and author were not recorded.',trainingEligible:false,sent:false,reviewStatus:'pending'});
 }
 for(const held of w.held){result.push({id:'recovered:held:'+held.id,draftId:held.decisionId,kind:'held',source:'browser-recovery',createdAt:held.at,originalBody:held.originalBody,editedBody:held.editedBody,context:messageConfig(held.context),draftContext:messageConfig(held.context),baselineContext:null,evidence:null,proposal:null,holdReason:held.reason,recoveryNote:'Recovered held review from this browser; original author was not recorded.',trainingEligible:false,sent:false,reviewStatus:'pending'})}
 for(const [leadId,editor] of Object.entries(w.editors||{})){
  const draft=w.drafts.filter(d=>d.leadId===leadId).at(-1);
  result.push({id:'recovered:settings:'+(draft?.id||leadId),draftId:draft?.id||'unprepared:'+leadId,kind:'configuration',source:'browser-recovery',createdAt:draft?.at||'1970-01-01T00:00:00.000Z',originalBody:draft?w.history.find(h=>h.decisionId===draft.id&&h.kind==='proposed')?.body??null:null,editedBody:draft?.body||'',context:messageConfig(editor.context),draftContext:draftConfig(draft),baselineContext:null,evidence:null,proposal:null,holdReason:editor.holdReason,recoveryNote:'Latest retained browser settings; their exact change time and original author were not recorded.',trainingEligible:false,sent:false,reviewStatus:'pending'});
 }
 return result.map(event=>({...event,id:event.id+':'+fingerprint(JSON.stringify(event))}));
}
export type PendingMessage={event:MessageEvidence;sending?:boolean;blocked?:string};
export type MessageOutbox={version:1;pending:PendingMessage[];recovered:string[]};
export function readOutbox(raw:string|null):MessageOutbox{if(!raw)return {version:1,pending:[],recovered:[]};const v=JSON.parse(raw);if(v?.version!==1||!Array.isArray(v.pending)||!Array.isArray(v.recovered)||v.pending.some((x:any)=>!x?.event?.id||!x.event.context?.leadId))throw Error('Saved message sync needs recovery; it was not cleared.');return v}
export function queueMessage(o:MessageOutbox,event:MessageEvidence){
 if(event.source==='browser-recovery'&&o.recovered.includes(event.id))return o;
 if(o.pending.some(x=>x.event.id===event.id))return o;
 const pending=event.source==='live-editor'?o.pending.filter(x=>x.sending||x.blocked||x.event.source!=='live-editor'||x.event.draftId!==event.draftId):o.pending;
 if(pending.length>=400)throw Error('Message sync backlog is full. Export recovery before continuing.');
 return {...o,pending:[...pending,{event}],recovered:event.source==='browser-recovery'?[...o.recovered,event.id]:o.recovered};
}

function fingerprint(value:string){let a=2166136261,b=5381;for(let i=0;i<value.length;i++){a=Math.imul(a^value.charCodeAt(i),16777619);b=Math.imul(b,33)^value.charCodeAt(i)}return (a>>>0).toString(16)+(b>>>0).toString(16)}
