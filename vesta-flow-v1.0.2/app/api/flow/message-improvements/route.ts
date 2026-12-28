import {NextRequest,NextResponse} from 'next/server';
import {getFubSession,isFubManager,sessionUserId} from '@/lib/fub/session';
import {ledger} from '@/lib/render/flow-ledger';
const json=(value:any,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
function actor(req:NextRequest){const session=getFubSession(req),id=sessionUserId(session);return session&&id?{id,name:String(session.fubUser?.name||'Manager'),manager:isFubManager(session)}:null}
export async function GET(req:NextRequest){const user=actor(req);if(!user)return json({ok:false,error:'FUB authorization required.'},401);const mode=req.nextUrl.searchParams.get('mode')||'report';if(mode!=='rules'&&!user.manager)return json({ok:false,error:'Manager access required.'},403);if(!['rules','report','tracking'].includes(mode))return json({ok:false,error:'Unknown report.'},400);const params=new URLSearchParams();for(const [key,target] of [['brokerId','broker_id'],['offset','offset']]){const value=req.nextUrl.searchParams.get(key);if(value){if(!/^\d{1,8}$/.test(value)||key==='brokerId'&&Number(value)<1)return json({ok:false,error:'Invalid report filter.'},400);params.set(target,value)}}try{return json(await ledger('/message-improvements/'+mode+(mode==='report'&&params.size?'?'+params:'')))}catch{return json({ok:false,error:'Message review is temporarily unavailable.'},503)}}
export async function POST(req:NextRequest){const user=actor(req);if(!user)return json({ok:false,error:'FUB authorization required.'},401);if(!user.manager)return json({ok:false,error:'Manager access required.'},403);if(req.headers.get('origin')!==req.nextUrl.origin)return json({ok:false,error:'Review messages from Flow.'},403);try{const raw=await req.text();if(Buffer.byteLength(raw)>12000)return json({ok:false,error:'Review is too large.'},413);let input:any;try{input=JSON.parse(raw)}catch{return json({ok:false,error:'Invalid review.'},400)}if(req.nextUrl.searchParams.get('mode')==='trial'){
 if(process.env.VERCEL_ENV==='preview')return json({ok:false,error:'Use production for saved examples.'},403);
 const {scope,revision,category,request,poll}=input;
 const result=await ledger('/message-improvements/trial',{scope,revision,category,request,poll,actorUserId:user.id});
 return json(result)
 }
 if(req.nextUrl.searchParams.get('mode')==='refinement'){
 const {scope,revision,category,enabled}=input;
 const decision:any=await ledger('/message-improvements/refinement',{scope,revision,category,enabled,actorUserId:user.id});
 if(decision.durable!==true||decision.revision!==revision+1)throw Error('Unconfirmed prompt revision');
 return json(decision)
 }
 const {actorUserId,actorName,...body}=input;const receipt:any=await ledger('/message-improvements/review',{...body,actorUserId:user.id,actorName:user.name});if(receipt.durable!==true||receipt.id!==input.id)throw Error('Unconfirmed review');return json(receipt)}catch{return json({ok:false,error:'Review was not saved. Refresh and check the example, scope and revision before retrying.'},503)}}
