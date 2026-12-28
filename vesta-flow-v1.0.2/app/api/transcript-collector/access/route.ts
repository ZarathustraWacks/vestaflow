import {NextRequest,NextResponse} from 'next/server';
import {getFubSession,isFubManager} from '../../../../lib/fub/session';
import {fetchOAuthUser} from '../../../../lib/fub/oauth';

export const dynamic='force-dynamic';
type Call={id?:number|string;transcriptionV2?:{data?:Array<{body?:string}>}};
const references=[141342,141339,141338];
function result(status:number,message:string){
  return new NextResponse(message,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
}
export async function GET(req:NextRequest){
  if(req.headers.get('host')!=='vestaflow.vercel.app')return result(403,'Production Flow only');
  const session=getFubSession(req);
  if(!session?.accessToken)return result(401,'Sign in to Flow with Follow Up Boss.');
  if(!isFubManager(session))return result(403,'FUB manager required.');
  try{
    const me=await fetchOAuthUser(session.accessToken);
    if(me.isActive===false||!isFubManager({fubUser:me})||String(me.id)!==String(session.fubUser?.id))return result(403,'Manager verification failed.');
  }catch{return result(401,'Unable to verify the current FUB grant. Sign in again.');}
  const headers:Record<string,string>={Authorization:'Bearer '+session.accessToken,Accept:'application/json'};
  if(process.env.FUB_SYSTEM_NAME)headers['X-System']=process.env.FUB_SYSTEM_NAME;
  if(process.env.FUB_SYSTEM_KEY)headers['X-System-Key']=process.env.FUB_SYSTEM_KEY;
  const read=async (path:string)=>{
    const response=await fetch('https://api.followupboss.com/v1/calls'+path,{headers,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!response.ok)return {status:response.status,calls:[] as Call[]};
    const data=await response.json();
    return {status:response.status,calls:(Array.isArray(data?.calls)?data.calls:[data]) as Call[]};
  };
  try{
    const [page,...details]=await Promise.all([read('?limit=20'),...references.map(id=>read('/'+id))]);
    const dialogue=(c:Call)=>Array.isArray(c?.transcriptionV2?.data)&&c.transcriptionV2.data.some(s=>typeof s?.body==='string'&&s.body.trim().length>0);
    const matched=details.flatMap((d,i)=>d.calls.filter(c=>Number(c?.id)===references[i]));
    const overlap=page.calls.filter(c=>references.includes(Number(c?.id)));
    const count=(calls:Call[])=>calls.filter(dialogue).length;
    return result(200,['Manager verified','List HTTP '+page.status+' / calls '+page.calls.length+' / dialogue '+count(page.calls),
      'Known calls in list '+overlap.length+' / dialogue '+count(overlap),
      'Detail HTTP '+details.map(d=>d.status).join(',')+' / matched '+matched.length+' / dialogue '+count(matched),
      'Transcript field on matched details '+matched.filter(c=>Object.hasOwn(c,'transcriptionV2')).length,
      'Read-only check. Collection has not started.'].join('\n'));
  }catch{return result(502,'Call check unavailable. No collection started.');}
}
