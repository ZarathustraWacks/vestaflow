import {canReadContact} from '@/lib/flow/contact-access';
import {loadCompositionSources,withCompositionEvidence} from '@/lib/appointment/load-composition';
import {NextRequest,NextResponse} from 'next/server';
import {getFlowSpine,getLeadIntelligence,getUsers} from '@/lib/fub/service';
import {fubRequest} from '@/lib/fub/client';
import {shouldUseDemo} from '@/lib/fub/config';
import {getFubSession,isFubManager,sessionUserId} from '@/lib/fub/session';
import {ledger} from '@/lib/render/flow-ledger';
import {propertyPreparation} from '@/lib/property/evidence';
function withPropertyResearch(detail:any){return {...detail,propertyResearch:{...propertyPreparation(String(detail.lead.id),detail.collections?.events||[]),coverage:detail.availability?.events?.ok===true?'api-visible-history-only':'unavailable-or-demo'}};}
async function withMessageRules(detail:any,rules:Promise<any>){try{const data=await rules;if(data.durable!==true||!Array.isArray(data.rules)||data.rules.length>100)throw Error('Invalid wording rules');return {...detail,lead:{...detail.lead,messageRuleSet:{revision:data.revision,rules:data.rules}}}}catch{return {...detail,messageRulesUnavailable:true,lead:{...detail.lead,messageRuleSet:{revision:'unavailable',rules:[]}}}}}
export async function GET(request:NextRequest,{params}:{params:Promise<{id:string}>}){
 const session=getFubSession(request);if(!session)return NextResponse.json({ok:false,error:'FUB authorization required.'},{status:401});
 try{const {id}=await params;if(!/^\d+$/.test(id))return NextResponse.json({ok:false,error:'Invalid contact.'},{status:400});
  if(shouldUseDemo()){const spine=await getFlowSpine(),lead=spine.people.items.find((item:any)=>String(item.id)===id);if(!lead)return NextResponse.json({ok:false,error:'Lead not found.'},{status:404});if(!isFubManager(session)&&lead.assignedUserId!==sessionUserId(session))return NextResponse.json({ok:false,error:'This contact is assigned to another broker.'},{status:403});return NextResponse.json(await withCompositionEvidence(await getLeadIntelligence(id)));}
  const person=(await fubRequest<any>('/people/'+id,{signal:AbortSignal.timeout(5000)})).data;
  if(String(person.id)!==id||(!isFubManager(session)&&!await canReadContact(id,person.assignedUserId,sessionUserId(session))))return NextResponse.json({ok:false,error:'This contact is assigned to another broker.'},{status:403});
  const sources=loadCompositionSources(id);
  const rules=ledger<any>('/message-improvements/rules').catch(()=>null);
  const users=await getUsers();
  const detail=await withMessageRules(withPropertyResearch(await getLeadIntelligence(id,{person,users:users.items})),rules);return NextResponse.json({...await withCompositionEvidence(detail,await sources),verifiedFlowRoute:{actor:'fub:'+sessionUserId(session),personId:id,owner:String(person.assignedUserId??'None')}});
 }catch(error){return NextResponse.json({ok:false,error:error instanceof Error?error.message:'Contact evidence unavailable.'},{status:502})}
}
