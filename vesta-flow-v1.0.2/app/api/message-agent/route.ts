import {situationApproaches} from '../../../lib/appointment/nurture/detail-hooks';
import {activity} from '../../../lib/message-agent/activity';
import {messageHistory} from '../../../lib/message-agent/history';
import {prepareBrief} from '../../../lib/message-agent/brief';
import {NextRequest} from 'next/server';
import {getFubSession,isFubManager,sessionUserId} from '@/lib/fub/session';
import {fubRequest} from '@/lib/fub/client';
import {GET as contact} from '@/app/api/leads/[id]/route';
import {contextFor,messagePlan,preparationGate} from '@/lib/appointment/engine';
import {messagingEligible} from '@/lib/appointment/priority';
import {json,input,messageService} from '@/lib/message-agent/proxy';
export const dynamic='force-dynamic';export const maxDuration=60;
function actor(r:NextRequest){const s=getFubSession(r),id=sessionUserId(s);return s&&id?{actor:'fub:'+id,manager:isFubManager(s)}:null}
export async function POST(request:NextRequest){
 const user=actor(request);if(!user)return json({error:'FUB authorization required.'},401);
 if(request.headers.get('origin')!==request.nextUrl.origin)return json({error:'Generate from Flow.'},403);
 let b;try{b=await input(request)}catch{return json({error:'Invalid generation request.'},400)}
 let submitted=false;
 try{const response=await contact(request,{params:Promise.resolve({id:b.personId})});if(!response.ok)return json({error:'Contact verification failed. Refresh the contact and retry.',retryableRequest:false},response.status);const detail=await response.json();if(detail.mode==='demo')return json({error:'Generation requires live contact evidence.'},409);
 const c=contextFor(detail.lead),raw=detail.lead.raw||{};c.channel=b.channel;c.dnc=Boolean(raw.doNotContact||detail.lead.doNotContact||(b.channel==='sms'?raw.doNotText:raw.doNotEmail));
 const originalBlock=preparationGate(c);
 if(originalBlock)return json({error:originalBlock},409);
 const initialPath=c.pathId,initialOutcome=c.outcomeId,initialTemplate=c.composeSelection?.templateId;
 c.pathId=b.pathId||c.pathId;c.outcomeId=b.outcomeId||c.outcomeId;
 let briefing;
 try{if(b.choices)briefing=prepareBrief(c,b.choices)}
 catch{return json({error:'The selected evidence is no longer available. Refresh and review it before generating.'},409)}
 const blocked=preparationGate(c);if(blocked||!messagingEligible(detail.lead))return json({error:blocked||'This contact is not eligible for messaging.'},409);
 const history=messageHistory((detail as any).availability);
 if(history.missing.length)return json({error:'History unavailable for '+history.missing.join(', ')+'. Retry after checking FUB.',retryableRequest:false},409);

 const template=briefing?.selection?.templateId;
 const manual=(c.pathId!==initialPath||c.outcomeId!==initialOutcome||Boolean(template&&template!==initialTemplate)||briefing?.selection?.reviewed===true);
 const approach=situationApproaches.find(a=>a.id===template);
 const technique=template?.match(/^(OUT-\d{3})-[A-Z]$/)?.[1]||'';
 const {choices,...requestBody}=b;
 submitted=true;const generated=await messageService('',{...requestBody,...user,policy:{strategyMode:manual?'selected':'automatic',activity:activity((detail as any).collections?.events,b.personId),flowSpace:process.env.VERCEL_ENV==='preview'?undefined:process.env.VESTA_FLOW_LEDGER_NAMESPACE,briefing:briefing||{version:1},technique,blocked:false,plan:messagePlan(c),condition:c.condition,conditionCleared:false,contactContext:detail.lead.contactContext,selectedApproach:{pathId:b.pathId,outcomeId:b.outcomeId,...(approach?{mode:manual?"selected":"automatic",label:approach.label,purpose:approach.appointmentPurpose,phase:briefing?.selection?.phase}:{})},approvedWording:(detail.lead.messageRuleSet?.rules||[]).filter((r:any)=>r.scope?.channel===b.channel&&r.scope?.pathId===b.pathId&&r.scope?.outcomeId===b.outcomeId&&(!r.scope?.techniqueId||r.scope.techniqueId===technique)).slice(0,20),compositionWarnings:c.composition?.warnings,timingHold:c.composition?.timingHold}});
 if(history.warning&&generated.ok)return json({...await generated.json(),historyWarning:history.warning},generated.status);
 return generated;
 }catch{return json(submitted?{error:'Check the existing generation request before retrying.'}:{error:'Current contact evidence could not be verified. Check FUB and retry.',retryableRequest:false},503)}
}
export async function GET(request:NextRequest){const user=actor(request);if(!user)return json({error:'FUB authorization required.'},401);const id=request.nextUrl.searchParams.get('id')||'',personId=request.nextUrl.searchParams.get('personId')||'';if(!/^[a-f0-9-]{36}$/.test(id)||!(/^[1-9]\d{0,19}$/).test(personId))return json({error:'Invalid request.'},400);
 try{const p=(await fubRequest<any>('/people/'+personId,{signal:AbortSignal.timeout(5000)})).data;if(String(p.id)!==personId||!user.manager&&Number(p.assignedUserId)!==Number(user.actor.slice(4)))return json({error:'Current ownership changed.'},403);
 const result=await messageService('/'+id+'?actor='+encodeURIComponent(user.actor));const data=await result.json();if(data.personId&&data.personId!==personId)return json({error:'Request does not belong to this contact.'},403);
 if(p.doNotContact||(data.channel==='sms'?p.doNotText:p.doNotEmail))return json({error:'Contact permission changed. Review in FUB.'},409);return json(data,result.status);
 }catch{return json({error:'Current contact access could not be verified.'},503)}
}
