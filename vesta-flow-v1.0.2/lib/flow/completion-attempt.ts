import {createHash} from 'node:crypto';
import {flowActionSuppressed} from './engine';
import type {FlowEvent} from './types';

/** Snapshot IDs describe intelligence, not individual follow-up attempts. */
export function completionAttempt(lead:any,events:FlowEvent[],actorId:number,now=Date.now()){
 const history=events.filter(event=>String(event.leadId)===String(lead.id)).sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt));
 const latest=history[0];
 const duplicate=latest?.kind==='broker.complete'&&latest.actorUserId===actorId&&flowActionSuppressed(lead,history,now)?latest:null;
 // The last committed action anchors a new attempt. A failed/ambiguous send
 // does not advance it, so retries recover the same fenced draft and FUB note.
 // A new customer hand raise may reopen work without changing the snapshot.
 const raised=Date.parse(lead.handRaiseAt||'');
 const raise=Number.isFinite(raised)&&raised<=now&&(!latest||raised>Date.parse(latest.createdAt))?new Date(raised).toISOString():null;
 const actionId='flow-completion:'+createHash('sha256').update(JSON.stringify([String(lead.id),actorId,latest?.id||null,raise])).digest('hex');
 return {actionId,duplicate};
}
