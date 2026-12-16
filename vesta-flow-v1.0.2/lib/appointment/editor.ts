import {restore,prepare,preparationGate,contextFor,contextKey,type Context,type Workspace,type Draft} from './engine';
// A human can compose while a scenario is unfinished. This draft cannot be
// copied until it is explicitly rebased onto a successfully prepared context.
export function workingDraft(w:Workspace,c:Context,id:string,body:string,now=new Date(),restoredFrom?:string):Workspace{
 restore(w);if(w.drafts.length>=20000||w.history.length>=20000||w.drafts.some(d=>d.id===id)||!id||body.length>1800)throw Error('Invalid working draft.');
 const origin=w.drafts.find(d=>d.id===restoredFrom&&d.leadId===c.leadId&&['draft','approved'].includes(d.status));
 const draft:Draft={...(origin?{restoredFrom:origin.id}:{}),id,leadId:c.leadId,snapshotId:c.snapshotId,body,revision:2,contextKey:'unreviewed:'+contextKey(c),approvedKey:null,pathId:c.pathId,outcomeId:c.outcomeId,at:now.toISOString(),mode:'review-only',status:'draft'};
 return {...w,drafts:[...w.drafts,draft],history:[...w.history,{id:'working:'+id,leadId:c.leadId,body,at:draft.at,decisionId:id,kind:'edited'}]};
}
// The baseline excludes publication IDs, but retains customer intent and safety
// fields. A new publication alone must not erase a broker's choices.
export const evidenceKey=(c:Context)=>{const {snapshotId,messageRuleSet,...fields}=c;return JSON.stringify(fields)};
export function rememberEditor(w:Workspace,c:Context,baseline:Context,holdReason=''):Workspace{
 restore(w);if(c.leadId!==baseline.leadId)throw new Error('Editor contact does not match current evidence.');
 return {...w,selectedLeadId:c.leadId,editors:{...w.editors,[c.leadId]:{context:{...c,consent:false,identityVerified:false},baseKey:evidenceKey(baseline),holdReason:holdReason.slice(0,2000)}}};
}
export function resumeEditor(w:Workspace,lead:any){
 const baseline=contextFor(lead),stored=w.editors?.[baseline.leadId];
 if(!stored||stored.baseKey!==evidenceKey(baseline))return {context:baseline,holdReason:stored?.holdReason||'',choicesChanged:Boolean(stored)};
 const c=stored.context,raw=lead?.raw||{};const channel:Context['channel']=c.channel==='email'?'email':'sms';
 const dnc=Boolean(raw.doNotContact||lead?.doNotContact||(channel==='sms'?raw.doNotText:raw.doNotEmail));
 return {context:{...baseline,pathId:c.pathId,outcomeId:c.outcomeId,condition:c.condition,conditionCleared:c.conditionCleared,managerReason:c.managerReason,topicPathId:c.topicPathId,nurtureSelection:c.nurtureSelection,composeSelection:c.composeSelection,channel,dnc,sourceDnc:dnc,consent:false,identityVerified:false},holdReason:stored.holdReason,choicesChanged:false};
}
export function saveWorkingText(w:Workspace,id:string,body:string,now=new Date()):Workspace{
 restore(w);const d=w.drafts.find(x=>x.id===id);
 if(!d||!['draft','approved'].includes(d.status))throw new Error('Choose an editable draft first.');
 if(body.length>1800)throw new Error('Keep the proposed message under 1,800 characters.');
 if(body===d.body)return w;
 const key='working:'+id,entry={id:key,leadId:d.leadId,body,at:now.toISOString(),decisionId:id,kind:'edited' as const};
 // One working revision per draft, not one history record per keystroke.
 if(!w.history.some(h=>h.id===key)&&w.history.length>=20000)throw new Error('Review history is full; export it before continuing.');
 return {...w,drafts:w.drafts.map(x=>x.id===id?{...x,body,revision:x.revision+1,approvedKey:null,status:'draft'}:x),history:w.history.some(h=>h.id===key)?w.history.map(h=>h.id===key?entry:h):[...w.history,entry]};
}
export function persistWorkspace(storage:Pick<Storage,'getItem'|'setItem'>,key:string,expected:string|null,next:Workspace){
 if(storage.getItem(key)!==expected)throw new Error('Another tab changed these saved drafts. Your text is still here. Export it before reloading.');
 const encoded=JSON.stringify(restore(next));storage.setItem(key,encoded);return encoded;
}

// Validate a fresh proposal, then explicitly review the saved human draft against
// that context. Retaining its ID avoids mistaking its own edits for a resend.
export function rebaseWorkingText(w:Workspace,c:Context,id:string,probeId:string):Workspace{
 const prior=w.drafts.filter(d=>d.leadId===c.leadId).at(-1);
 if(!prior||prior.id!==id||!['draft','approved'].includes(prior.status))throw Error('Choose an editable draft for this contact.');
 const checked=prepare(w,c,probeId),fresh=checked.drafts.at(-1)!;
 return {...w,drafts:w.drafts.map(d=>d.id===id?{...d,contextKey:contextKey(c),snapshotId:c.snapshotId,pathId:c.pathId,outcomeId:c.outcomeId,nurture:fresh.nurture,composition:fresh.composition,status:'draft',approvedKey:null,revision:d.revision+1}:d)};
}

/** Adopt only an explicitly reviewed generated result; keep the original for edit comparisons. */
export function agentDraft(w:Workspace,c:Context,id:string,result:any,requestId:string):Workspace{
 restore(w);const blocked=preparationGate(c);if(blocked)throw Error(blocked);
 if(result.status!=='draft'||result.sent!==false||result.requiresReview!==true||typeof result.message!=='string'||!result.message.trim()||result.message.length>1800||w.drafts.some(d=>d.id===id)||w.drafts.length>=20000||w.history.length>=20000)throw Error('Invalid generated draft.');
 const at=new Date().toISOString(),draft:Draft={id,leadId:c.leadId,snapshotId:c.snapshotId,body:result.message,revision:1,contextKey:contextKey(c),approvedKey:null,pathId:c.pathId,outcomeId:c.outcomeId,at,mode:'review-only',status:'draft',agent:{requestId,version:result.version,generatedAt:result.generatedAt,evidenceAsOf:result.evidenceAsOf,evidence:result.evidence,warnings:result.warnings,strategy:result.strategy,subject:result.subject}};
 return {...w,drafts:[...w.drafts,draft],history:[...w.history,{id:'proposed:'+id,leadId:c.leadId,body:result.message,at,decisionId:id,kind:'proposed'}]};
}
