import {NextRequest,NextResponse} from 'next/server';
import {getFubSession,isFubManager,sessionUserId} from '@/lib/fub/session';
import {fubRequest} from '@/lib/fub/client';
import {shouldUseDemo} from '@/lib/fub/config';
import {getFlowSpine} from '@/lib/fub/service';
import {readMyList,changeMyList,validCustomerId} from '@/lib/flow/my-list';

function scope(request:NextRequest){
 const session=getFubSession(request);
 if(!session)return {status:401,error:'FUB authorization required.'};
 const ownId=sessionUserId(session),manager=isFubManager(session);
 const value=request.nextUrl.searchParams.get('brokerId');
 const brokerId=value===null?ownId:Number(value);
 if(!Number.isSafeInteger(brokerId)||!brokerId||brokerId<1)return {status:400,error:'Select a broker for My List.'};
 if(!manager&&brokerId!==ownId)return {status:403,error:'You can only access your own My List.'};
 return {brokerId};
}

export async function GET(request:NextRequest){
 const selected=scope(request);
 if('error' in selected)return NextResponse.json({ok:false,error:selected.error},{status:selected.status});
 try{return NextResponse.json({ok:true,brokerId:selected.brokerId,items:await readMyList(selected.brokerId)},{headers:{'Cache-Control':'private, no-store'}})}
 catch{return NextResponse.json({ok:false,error:'My List is temporarily unavailable. Please try again.'},{status:503})}
}

export async function POST(request:NextRequest){
 const selected=scope(request);
 if('error' in selected)return NextResponse.json({ok:false,error:selected.error},{status:selected.status});
 const origin=request.headers.get('origin');
 if(origin&&origin!==request.nextUrl.origin)return NextResponse.json({ok:false,error:'Use My List from Flow.'},{status:403});
 if(!request.headers.get('content-type')?.includes('application/json'))return NextResponse.json({ok:false,error:'Invalid My List request.'},{status:400});
 let body:any;
 try{body=await request.json()}catch{return NextResponse.json({ok:false,error:'Invalid My List request.'},{status:400})}
 if(!body||!validCustomerId(body.leadId)||!['add','remove'].includes(body.action))return NextResponse.json({ok:false,error:'Choose a valid customer and list action.'},{status:400});
 try{
  if(body.action==='add'){
   // Check current FUB ownership, not the potentially stale customer card.
   const person=shouldUseDemo()?(await getFlowSpine()).people.items.find((lead:any)=>String(lead.id)===body.leadId):(await fubRequest<any>(`/people/${body.leadId}`)).data;
   if(!person||Number(person.assignedUserId)!==selected.brokerId)return NextResponse.json({ok:false,error:'This customer is not currently assigned to the selected broker. Refresh your customers.'},{status:403});
  }
  // Removal must still work when a saved customer was reassigned or deleted.
  await changeMyList(selected.brokerId,body.leadId,body.action);
  return NextResponse.json({ok:true,durable:true,brokerId:selected.brokerId,leadId:body.leadId,action:body.action});
 }catch{return NextResponse.json({ok:false,error:'Your My List change was not confirmed. Refresh the list before trying again.'},{status:503})}
}
