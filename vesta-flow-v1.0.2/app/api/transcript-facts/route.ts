import {NextRequest,NextResponse} from 'next/server';
import {getFubSession,isFubManager,sessionUserId} from '@/lib/fub/session';
import {fubRequest} from '@/lib/fub/client';
async function handle(request:NextRequest){
 const session=getFubSession(request);if(!session)return NextResponse.json({ok:false,error:'FUB authorization required.'},{status:401});
 if(request.method==='PUT'&&request.headers.get('origin')!==request.nextUrl.origin)return NextResponse.json({ok:false,error:'Save reviews from Flow.'},{status:403});
 try{
  let body:any=null,contact=request.nextUrl.searchParams.get('contactId');
  if(request.method==='PUT'){const raw=await request.text();if(raw.length>6000)return NextResponse.json({ok:false,error:'Review is too large.'},{status:413});body=JSON.parse(raw);contact=body.contactId;delete body.contactId;body.actorId='fub:'+sessionUserId(session);}
  if(typeof contact!=='string'||!/^[1-9][0-9]{0,19}$/.test(contact))return NextResponse.json({ok:false,error:'Invalid customer.'},{status:400});
  if(!isFubManager(session)){const person=(await fubRequest<any>('/people/'+contact)).data;const own=sessionUserId(session);if(own===null||Number(person.assignedUserId)!==own)return NextResponse.json({ok:false,error:'This customer is assigned to another broker.'},{status:403});}
  const base=(process.env.VESTA_LEARNING_API_URL||'').replace(/\/$/,''),key=process.env.VESTA_LEARNING_API_KEY;if(!base||!key||new URL(base).protocol!=='https:')throw Error();
  const response=await fetch(base+'/v1/transcript-facts/customers/'+contact,{method:request.method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000)});
  return NextResponse.json(await response.json(),{status:response.status,headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({ok:false,error:'Customer details are temporarily unavailable. Reload before retrying a review.'},{status:503,headers:{'Cache-Control':'private, no-store'}})}
}
export const GET=handle;export const PUT=handle;
