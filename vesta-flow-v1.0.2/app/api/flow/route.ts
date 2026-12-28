import {streamStartup} from '@/lib/flow/startup';
import {mergeRecent} from '@/lib/recent-attempts';
import {recentAttempts} from '@/lib/render/read-attempts';
import {projectNextActionFacts} from '@/lib/next-action/engine';
import {buildSmartListRows} from '@/lib/flow/smart-list-view';
import {listFlowQueueEvents} from '@/lib/flow/queue-history';
import {attachSmartListEvidence} from '@/lib/policy/smart-list-opportunities';
import {readSmartListOpportunities} from '@/lib/render/smart-list-opportunities';
import {enrichFlowContext} from '@/lib/flow/evidence';
import {flowRelationshipSignals} from '@/lib/flow/relationships';
import { after,NextRequest,NextResponse } from 'next/server';
import { getFlowSpine,refreshOperationalLead } from '@/lib/fub/service';
import {flowActionSuppressed,flowEventIndex} from '@/lib/flow/engine';
import { buildFlowQueue, updateFlowQueue, latestOwnership } from '@/lib/flow/engine';
import { discoverBrokers,initialFlowBrokerId } from '@/lib/flow/brokers';
import { degradedFlowStorageStatus,flowStorageStatus } from '@/lib/flow/store';
import type { FlowEvent } from '@/lib/flow/types';
import { completionWritebackStatus } from '@/lib/fub/writeback';
import { isOperationalLead } from '@/lib/operational-eligibility';
import { getFubSession, isFubManager, sessionUserId } from '@/lib/fub/session';

export async function GET(request:NextRequest){
 const session=getFubSession(request); if(!session)return NextResponse.json({ok:false,error:'FUB authorization required.'},{status:401});
 const manager=isFubManager(session),ownId=sessionUserId(session); if(!manager&&!ownId)return NextResponse.json({ok:false,error:'FUB user identity is unavailable; sign in again.'},{status:403});
 try{
  // Flow should consume Render's published manager delivery. The full FUB
  // spine remains the transparent fallback inside getFlowSpine, but the
  // normal request must not rebuild tens of thousands of contacts.
  const requested=request.nextUrl.searchParams.get('brokerId'),requestedId=requested!==null&&requested!==''?Number(requested):null;
  const start=performance.now();
  const knownOwner=manager?requestedId:ownId;
  const earlyLists=knownOwner&&Number.isSafeInteger(knownOwner)&&knownOwner>0?readSmartListOpportunities(knownOwner):null;
  const attempts=recentAttempts();
  const savedEvents=listFlowQueueEvents().then(events=>({events}),()=>null);
  const spine=await getFlowSpine({ownUserId:ownId,manager,brokerId:requestedId});
  const spineReady=performance.now();
  const brokers=discoverBrokers(spine.people.items,spine.users.items);
  let events:FlowEvent[]=[],storage=flowStorageStatus();
  try{const saved=await savedEvents;if(!saved)throw Error();events=saved.events}catch{if(process.env.NEXT_PUBLIC_VESTA_NEXT_ACTION_OPERATIONAL==='true')throw Error('The saved action history is unavailable. Keeping your last valid queue; refresh when the connection returns.');storage=degradedFlowStorageStatus()}
  const brokerId=manager?(requestedId!==null&&Number.isFinite(requestedId)?requestedId:initialFlowBrokerId(brokers)):ownId;
  const selectedBrokerId=Number.isFinite(brokerId as number)?brokerId:null;
  const refreshId=request.nextUrl.searchParams.get('refreshLeadId');
  let people:any[]=spine.people.items.map((lead:any)=>enrichFlowContext(lead,spine.tasks.items));
  const smartListRead=earlyLists??(selectedBrokerId!==null?readSmartListOpportunities(selectedBrokerId):Promise.resolve({status:'no-owner',items:[]}));
  if(spine.mode==='live')people=mergeRecent(people,await attempts);
  const selected=refreshId?people.find((lead:any)=>String(lead.id)===refreshId):null;
  let refreshedId:string|null=null;
  if(refreshId&&selected&&spine.mode==='live'){
   try{
    const refreshed=await refreshOperationalLead(refreshId,spine.users.items,spine.tasks.items,selected,{fresh:true});
    if(refreshed)refreshedId=refreshId;
    if(refreshed)people=people.map((lead:any)=>String(lead.id)===String(refreshId)?refreshed:lead);
   }catch(error){console.warn('[flow] selected-contact refresh unavailable',error instanceof Error?error.message:error)}
  }
  // Keep the first queue independent of a slow optional Smart List.
  // The normal refresh uses its completed, cached result.
  const fastStart=!refreshId&&requestedId===null;
  const smartLists=fastStart?await Promise.race([smartListRead,new Promise<{status:string;items:never[]}>(resolve=>setTimeout(()=>resolve({status:'warming',items:[]}),600))]):await smartListRead;
  if(smartLists.status==='warming')after(async()=>{await Promise.allSettled([smartListRead])});
  const enrichmentReady=performance.now();
  people=attachSmartListEvidence(people,smartLists.items);
  // Render's compact delivery omits full note bodies. Re-read only the
  // visible top candidates so broker-authored cadence notes reset the clock
  // without turning every Flow request into a full FUB crawl.
  let queue=buildFlowQueue(people,events,selectedBrokerId);
  const ranked=performance.now();
  if(spine.mode==='live'&&queue.length){
   // The queue must render before optional note enrichment. A slow FUB notes
   // call must never consume the whole broker request budget.
   const pending:Promise<any>[]=[];
   const bounded=(item:any)=>{const refresh=refreshOperationalLead(item.leadId,spine.users.items,spine.tasks.items,people.find((lead:any)=>String(lead.id)===String(item.leadId))).catch(()=>null);pending.push(refresh);return Promise.race([
    refresh,
    new Promise<null>(resolve=>setTimeout(()=>resolve(null),fastStart?650:2500)),
   ]);};
   after(async()=>{await Promise.allSettled(pending)});
   const refreshed=(await Promise.all(queue.slice(0,3).filter(item=>String(item.leadId)!==refreshedId).map(bounded))).filter(Boolean) as any[];
   if(refreshed.length){
    const byId=new Map(attachSmartListEvidence(refreshed,smartLists.items).map(item=>[String(item.id),item]));
    people=people.map((lead:any)=>byId.get(String(lead.id))||lead);
    queue=updateFlowQueue(queue,people,byId,events,selectedBrokerId);
   }
  }
  const leadById=new Map<string,any>(people.map((lead:any):[string,any]=>[String(lead.id),lead]));
  // The task list uses the same FUB/Render spine as cadence and Flow, giving
  // brokers a sortable personal view without creating a second source of truth.
  const tasks=spine.tasks.items
    .filter((task:any)=>!task.isCompleted&&(selectedBrokerId===null||task.assignedUserId===selectedBrokerId))
    .map((task:any)=>{const lead=leadById.get(String(task.personId));return {id:String(task.id),leadId:task.personId?String(task.personId):null,name:task.name,type:task.type,dueAt:task.dueAt,assignedUserId:task.assignedUserId,assignedUserName:task.assignedUserName||lead?.assignedUserName||'Unassigned',cadenceStatus:lead?.cadenceStatus||'unknown',cadenceLabel:lead?.cadenceLabel||'No cadence',cadenceDaysLate:lead?.cadenceDaysLate||0,priority:lead?.decision?.urgency||'Monitor',leadName:lead?.name||'Unknown contact',leadStage:lead?.stage||'Unknown',fubUrl:lead?`/2/people/view/${lead.id}`:null};})
    .sort((a:any,b:any)=>(Date.parse(a.dueAt||'')||Infinity)-(Date.parse(b.dueAt||'')||Infinity));
  const taskSummary={total:tasks.length,overdue:tasks.filter((task:any)=>task.dueAt&&Date.parse(task.dueAt)<Date.now()).length,dueToday:tasks.filter((task:any)=>{if(!task.dueAt)return false;const d=new Date(task.dueAt),n=new Date();return d.toDateString()===n.toDateString()}).length};
  const unresolvedOwners=people.filter((lead:any)=>lead.assignedUserId!==null&&!spine.users.items.some((user:any)=>user.id===lead.assignedUserId)).length;
  const histories=flowEventIndex(events);
  const customers=people.filter(isOperationalLead).map((lead:any)=>({...((process.env.NEXT_PUBLIC_VESTA_NEXT_ACTION_PREVIEW==='true'||process.env.NEXT_PUBLIC_VESTA_NEXT_ACTION_OPERATIONAL==='true')?projectNextActionFacts(lead,histories.get(String(lead.id))?.[0]):{}),flowOwnerId:latestOwnership(lead,histories.get(String(lead.id))||[]).id,flowActionVersion:histories.get(String(lead.id))?.[0]?{id:histories.get(String(lead.id))![0].id,createdAt:histories.get(String(lead.id))![0].createdAt}:null,flowActionHeld:flowActionSuppressed(lead,histories.get(String(lead.id))||[]),decisionSnapshotId:lead.decisionSnapshotId,handRaiseAt:lead.handRaiseAt,overdueTaskCount:lead.overdueTaskCount,nextTaskAt:lead.nextTaskAt,cadenceStage:lead.cadenceStage,contactContext:lead.contactContext,relationship:flowRelationshipSignals(lead),id:lead.id,name:lead.name,stage:lead.stage,source:lead.source,leadLane:lead.leadLane,assignedUserId:lead.assignedUserId,assignedUserName:lead.assignedUserName,phones:lead.phones||[],emails:lead.emails||[],tags:lead.tags||[],cadenceLabel:lead.cadenceLabel,cadenceStatus:lead.cadenceStatus,cadenceDaysLate:lead.cadenceDaysLate,lastActivityAt:lead.lastActivityAt,lastCommunicationAt:lead.lastCommunicationAt,nextActionAt:lead.nextActionAt,nextActionSource:lead.nextActionSource,nextAppointmentAt:lead.nextAppointmentAt,governanceScore:lead.governanceScore,riskLevel:lead.riskLevel,decision:lead.decision,evidenceSummary:lead.evidenceSummary||null}));
  const result={ok:true,smartListView:{status:smartLists.status,rows:buildSmartListRows(people,spine.tasks.items,smartLists.items,selectedBrokerId)},mode:spine.mode,dataState:spine.dataState,bulkScheduling:{enabled:spine.mode==='live'&&storage.available&&completionWritebackStatus(spine.mode).enabled},brokerId,brokers,queue,total:queue.length,tasks,taskSummary,customers,storage,writeback:completionWritebackStatus(spine.mode),policy:spine.policy,diagnostics:{elapsedMs:{rank:Math.round(ranked-enrichmentReady),spine:Math.round(spineReady-start),context:Math.round(enrichmentReady-spineReady),queue:Math.round(performance.now()-enrichmentReady)},smartListEvidence:smartLists.status,people:people.length,users:spine.users.items.length,brokers:brokers.length,ownersRecoveredFromLeads:brokers.filter(broker=>broker.source==='lead-owner').length,unresolvedOwners}};
  if(fastStart&&request.nextUrl.searchParams.get('stream')==='1')return streamStartup(result);
  return NextResponse.json(result);
 }catch(error){return NextResponse.json({ok:false,error:error instanceof Error?error.message:'Unable to build Vesta Flow queue.'},{status:500})}
}
