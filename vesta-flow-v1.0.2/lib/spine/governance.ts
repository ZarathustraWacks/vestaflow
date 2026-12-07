/** Derive governance evidence, scores, rollups, and stable decision snapshots. */
import { createHash } from 'node:crypto';
import { GovernanceSignal, NormalizedAppointment, NormalizedLead, NormalizedTask, NormalizedUser,OperationalClock } from '@/lib/domain/types';
import { cadencePolicy, cadenceState } from '@/lib/policy/vesta';
import { decideLead } from '@/lib/spine/decision';
import {addCentralBusinessMinutes} from '@/lib/policy/business-time';
import {responseStillOutstanding} from '@/lib/policy/scheduled-task';
import {brokerActionAt as resolveBrokerActionAt} from '@/lib/policy/communication';
import {POLICY_VERSION} from '@/lib/audit/snapshot';
import {isOperationalLead} from '@/lib/operational-eligibility';

const DAY=86400000;
const timestamp=(value:string|null,endOfDate=false)=>{if(!value)return null;const dateOnly=/^\d{4}-\d{2}-\d{2}$/.test(value);const parsed=new Date(dateOnly&&endOfDate?`${value}T23:59:59.999`:value).getTime();return Number.isFinite(parsed)?parsed:null};
const ageDays=(d:string|null)=>{const parsed=timestamp(d);return parsed===null?99999:Math.max(0,Math.floor((Date.now()-parsed)/DAY))};

function responseSla(handRaiseAt:string|null,lastCommunicationAt:string|null,now=Date.now()):NormalizedLead['responseSlaStatus']{
 if(!handRaiseAt)return 'not-applicable';
 const raised=timestamp(handRaiseAt),contacted=timestamp(lastCommunicationAt);
 if(raised===null)return 'unknown';
 const due=addCentralBusinessMinutes(raised,240);if(due===null)return 'unknown';
 if(contacted!==null&&contacted>=raised)return contacted<=due?'met':'breached';
 return now<=due?'pending':'breached';
}

function clock(key:OperationalClock['key'],label:string,dueAt:number|null,clearedAt:number|null,clearingAction:string,policyStatus:OperationalClock['policyStatus']='approved',now=Date.now()):OperationalClock{
 const status:OperationalClock['status']=dueAt===null?'not-applicable':policyStatus==='ambiguous'?'unknown':clearedAt!==null&&clearedAt<=dueAt?'met':now>dueAt?'breached':'pending';
 return {key,label,status,dueAt:dueAt===null?null:new Date(dueAt).toISOString(),clearedAt:clearedAt===null?null:new Date(clearedAt).toISOString(),clearingAction,policyStatus};
}

export function enrichLead(base:Omit<NormalizedLead,'ageBand'|'engagementBand'|'cadenceKey'|'cadenceLabel'|'cadenceStatus'|'cadenceDueAt'|'cadenceDaysLate'|'cadenceClearRequired'|'overdueTaskCount'|'responseSlaStatus'|'decisionSnapshotId'|'governanceScore'|'governanceSignals'|'riskLevel'|'riskReasons'|'recommendedAction'|'decision'>,tasks:NormalizedTask[]=[],appointments:NormalizedAppointment[]=[],appointmentCollectionAvailable=appointments.length>0):NormalizedLead{
 const created=ageDays(base.createdAt),activity=ageDays(base.lastActivityAt),comm=ageDays(base.lastCommunicationAt),now=Date.now();
 const openTasks=tasks.filter(t=>String(t.personId)===String(base.id)&&!t.isCompleted);
 const futureTasks=openTasks.map(t=>({task:t,due:t.dueAt,at:timestamp(t.dueAt,true)})).filter((t):t is {task:NormalizedTask;due:string;at:number}=>t.due!==null&&t.at!==null&&t.at>=now).sort((a,b)=>a.at-b.at);
 const overdueTaskCount=openTasks.filter(t=>{const due=timestamp(t.dueAt,true);return due!==null&&due<now}).length;
 const baseNextAt=timestamp(base.nextTaskAt,true),nextTaskAt=futureTasks[0]?.due||(baseNextAt!==null&&baseNextAt>=now?base.nextTaskAt:null);
 const visibleAppointments=appointments.filter(item=>!item.isCancelled&&item.personIds.some(id=>String(id)===String(base.id))).map(item=>({start:item.startAt,at:timestamp(item.startAt,true)})).filter((item):item is {start:string;at:number}=>item.start!==null&&item.at!==null&&item.at>=now);
 const embeddedAppointmentAt=timestamp(base.nextAppointmentAt??null,true);if(embeddedAppointmentAt!==null&&embeddedAppointmentAt>=now&&base.nextAppointmentAt)visibleAppointments.push({start:base.nextAppointmentAt,at:embeddedAppointmentAt});
 visibleAppointments.sort((a,b)=>a.at-b.at);const nextAppointmentAt=visibleAppointments[0]?.start||null;
 const nextTaskTime=timestamp(nextTaskAt,true),nextAppointmentTime=timestamp(nextAppointmentAt,true),useAppointment=nextAppointmentTime!==null&&(nextTaskTime===null||nextAppointmentTime<nextTaskTime);
 const nextActionAt=useAppointment?nextAppointmentAt:nextTaskAt,nextActionSource=nextActionAt?(useAppointment?'appointment':'task'):null,taskRepairRecommended=nextTaskAt===null&&nextAppointmentAt!==null;
 const ageBand=created<=7?'Fresh':created<=30?'Developing':created<=90?'Aged':created<=365?'Old':'Legacy';
 const engagementBand=activity===99999?'Unknown':activity<=7?'Active now':activity<=30?'Recently active':activity<=90?'Cooling':'Dormant';
 const policy=cadencePolicy({lane:base.leadLane,stage:base.cadenceStage||base.stage,tags:base.tags,timeframeStatus:base.timeframeStatus});
 const brokerActionAt=resolveBrokerActionAt(base);
 const cadence=cadenceState(policy,base.lastCommunicationAt,now),operationalSla=isOperationalLead(base)?responseSla(base.handRaiseAt,brokerActionAt,now):'not-applicable';
 // Current-owner and aggregate communication fields cannot prove broker liability.
 // Keep the lead-level follow-up clock while withholding broker compliance.
 const sla:NormalizedLead['responseSlaStatus']=isOperationalLead(base)&&base.handRaiseAt?'unknown':'not-applicable';
 const raised=timestamp(base.handRaiseAt),contacted=timestamp(base.lastCommunicationAt),brokerAction=timestamp(brokerActionAt),contactAfterRaise=raised!==null&&brokerAction!==null&&brokerAction>=raised?brokerAction:null,appointment=timestamp(nextAppointmentAt),cadenceDue=timestamp(cadence.dueAt);
 const raw=(base.raw||{}) as Record<string,unknown>;
 const incoming=/^(import|historical api)$/i.test(String(raw.createdVia||''))||/^(import|sisu|zenlist)$/i.test(base.source?.trim()||'')?null:timestamp(base.createdAt);
 const observedFirstCall=timestamp(base.firstRecordedOutboundCall?.at??null);
 const firstCall=incoming!==null&&observedFirstCall!==null&&observedFirstCall>=incoming&&observedFirstCall<=now?observedFirstCall:null;
 const firstDeadline=incoming===null?null:incoming+5*60000;
 const operationalClocks:OperationalClock[]=[
  clock('route-acceptance','Route acceptance',raised===null?null:raised+5*60000,null,'Accept or decline the routed lead.','ambiguous',now),
  clock('initial-acknowledgement','Initial acknowledgement',raised===null?null:addCentralBusinessMinutes(raised,1),contactAfterRaise,'Send the approved acknowledgement.','proposed',now),
  clock('first-contact-attempt','Lead follow-up clock (not broker compliance)',raised===null?null:addCentralBusinessMinutes(raised,240),contactAfterRaise,'Log a qualifying outbound call, text, or email.','approved',now),
  clock('first-outbound-call','Original incoming: first outbound call within five minutes',firstDeadline,firstCall,'Log the first outbound call attempt after original intake.',firstCall===null&&firstDeadline!==null&&now>firstDeadline?'ambiguous':'approved',now),
  clock('meaningful-contact','Meaningful contact',raised===null?null:addCentralBusinessMinutes(raised,240),null,'Record a connected conversation or documented disposition.','proposed',now),
  clock('appointment-confirmation','Appointment confirmation',appointment===null?null:appointment-2*3600000,null,'Confirm the appointment through an approved channel.','approved',now),
  clock('ongoing-cadence','Ongoing cadence',cadenceDue,cadence.status==='current'||cadence.status==='not-required'?contacted:null,'Complete and document the required follow-up.','approved',now),
 ];
 const classificationClear=!['candidate-rental','needs-classification'].includes(base.leadLane)&&!policy.key.includes('unmapped');
 const cadencePoints=cadence.status==='current'||cadence.status==='not-required'?25:cadence.status==='due'?12:0;
 const signals:GovernanceSignal[]=[
  {key:'owner',label:'Accountable owner',status:base.assignedUserId!==null?'pass':'fail',points:base.assignedUserId!==null?20:0,maxPoints:20,explanation:base.assignedUserId===null?'No assigned agent ID is visible in the CRM record.':`Assigned to ${base.assignedUserName}.`},
  {key:'cadence',label:'SOP cadence',status:cadence.status==='current'||cadence.status==='not-required'?'pass':cadence.status==='due'?'warn':cadence.status==='unknown'?'unknown':'fail',points:cadencePoints,maxPoints:25,explanation:`${policy.label}: ${policy.basis}${cadence.dueAt?` Due ${new Date(cadence.dueAt).toLocaleDateString('en-US')}.`:''}`},
  {key:'activity',label:'Engagement alignment',status:activity<=7&&comm>7?'fail':activity<=30?'pass':'warn',points:activity<=7&&comm>7?0:activity<=30?20:10,maxPoints:20,explanation:activity<=7&&comm>7?'Recent lead activity is not matched by recent communication.':activity===99999?'No activity date is exposed.':`Last activity was ${activity} day(s) ago.`},
  {key:'classification',label:'Disposition clarity',status:classificationClear?'pass':'fail',points:classificationClear?20:0,maxPoints:20,explanation:classificationClear?`${base.leadLane} lane · ${base.stage}.`:base.businessSegmentReason},
  {key:'task-hygiene',label:'One-off task hygiene',status:overdueTaskCount>0?'fail':taskRepairRecommended?'warn':'pass',points:overdueTaskCount===0?15:0,maxPoints:15,explanation:overdueTaskCount>0?`${overdueTaskCount} overdue one-off task(s) must be cleared.`:taskRepairRecommended?`A future appointment is visible for ${new Date(nextAppointmentAt!).toLocaleString('en-US')}, but no future FUB task is visible. Treat the appointment as the next planned action and review whether a matching task should be created.`:'No overdue one-off tasks are visible.'},
 ];
 const score=signals.reduce((sum,signal)=>sum+signal.points,0),reasons=signals.filter(signal=>signal.status==='fail').map(signal=>signal.explanation);
 if(operationalSla==='breached')reasons.unshift('This lead needs response review; broker responsibility is not established.');
 const riskLevel=reasons.length>=3||(base.assignedUserId===null&&ageBand==='Fresh')?'Critical':reasons.length>=2?'High':reasons.length===1||score<80?'Medium':'Healthy';
 const action=!isOperationalLead(base)?'Preserve for historical evidence or a separately approved campaign.':!classificationClear?'Review and confirm the lead lane in Follow Up Boss.':base.assignedUserId===null?'Assign an accountable agent now.':(operationalSla==='pending'||operationalSla==='breached')&&responseStillOutstanding({...base,operationalClocks})?'Respond to the active hand raise now.':cadence.status==='overdue'||cadence.status==='due'?'Restore the approved Smart List cadence.':overdueTaskCount>0?'Clear the overdue one-off task and document the outcome.':taskRepairRecommended?'Review the future appointment and create a matching follow-up task if the workflow requires one.':riskLevel==='Healthy'?'Continue the current follow-up plan.':'Review the record and correct the highlighted governance gaps.';
 const evidenceWarnings=[!base.lastCommunicationSource&&base.lastCommunicationAt?'Communication date lacks channel provenance.':'',base.nextAppointmentAt&&!appointmentCollectionAvailable?'Appointment came from the person summary; calendar visibility was not independently confirmed.':''].filter(Boolean);
 const rentalEnrolled=base.leadLane==='renter'&&base.tags.some(tag=>/renter[- ]to[- ]buyer|renter conversion|future buyer/i.test(tag)),rentalDue=contacted===null?null:contacted+15*DAY;
 const rentalConversion={enrolled:rentalEnrolled,status:!rentalEnrolled?'not-enrolled' as const:rentalDue===null?'overdue' as const:now<rentalDue?'current' as const:now-rentalDue<DAY?'due' as const:'overdue' as const,dueAt:rentalDue===null?null:new Date(rentalDue).toISOString(),basis:'Six touches across a three-month renter-to-buyer nurture window; separate from active rental operations.'};
 const selectedTask=futureTasks[0]?.task,taskRaw=selectedTask?.raw as any;
 const nextTaskName=selectedTask?.name||null,nextTaskOwnerId=selectedTask?.assignedUserId??null,nextTaskPlannedAt=taskRaw?.updated||taskRaw?.created||null;
 const draft={...base,nextTaskAt,nextTaskName,nextTaskOwnerId,nextTaskPlannedAt,nextAppointmentAt,nextActionAt,nextActionSource,taskRepairRecommended,ageBand,engagementBand,cadenceKey:policy.key,cadenceLabel:policy.label,cadenceStatus:cadence.status,cadenceDueAt:cadence.dueAt,cadenceDaysLate:cadence.daysLate,cadenceClearRequired:policy.clearRequired,overdueTaskCount,responseSlaStatus:sla,operationalResponseSlaStatus:operationalSla,brokerAccountabilityStatus:'unavailable' as const,operationalClocks,policyVersion:POLICY_VERSION,evidenceWarnings,rentalConversion,governanceScore:score,governanceSignals:signals,riskLevel,riskReasons:reasons,recommendedAction:action} as Omit<NormalizedLead,'decision'|'decisionSnapshotId'>;
 const decision=decideLead(draft),decisionSnapshotId=createHash('sha256').update(JSON.stringify({policy:POLICY_VERSION,id:base.id,updatedAt:base.updatedAt,lane:base.leadLane,stage:base.stage,cadence:cadence.status,sla,score,nextActionAt,nextActionSource,decision:decision.matchedRule})).digest('hex').slice(0,24);
 return {...draft,recommendedAction:decision.matchedRule==='task.scheduled-follow-up'?decision.label:draft.recommendedAction,decision,decisionSnapshotId};
}

export function agentRollups(leads:NormalizedLead[],users:NormalizedUser[]){
 const map=new Map<number|null,{id:number|null;name:string;role:string;items:NormalizedLead[]}>();
 for(const lead of leads){if(!isOperationalLead(lead))continue;const key=lead.assignedUserId,user=key!==null?users.find(item=>item.id===key):undefined,group=map.get(key)||{id:key,name:user?.name||lead.assignedUserName||'Unassigned',role:user?.role||lead.assignedUserRole||'Unknown',items:[]};group.items.push(lead);map.set(key,group)}
 return [...map.values()].map(group=>({id:group.id,name:group.name,role:group.role,leads:group.items.length,fresh:group.items.filter(item=>item.ageBand==='Fresh').length,critical:group.items.filter(item=>item.riskLevel==='Critical').length,noNext:group.items.filter(item=>item.cadenceStatus==='due'||item.cadenceStatus==='overdue').length,stale:group.items.filter(item=>item.engagementBand==='Dormant').length,averageScoreBasis:'portfolio-health' as const,averageScore:Math.round(group.items.reduce((sum,item)=>sum+item.governanceScore,0)/Math.max(1,group.items.length))})).sort((a,b)=>b.leads-a.leads);
}
