import {NextRequest,NextResponse} from 'next/server';
import {getFubSession,isFubManager,sessionUserId} from '@/lib/fub/session';
import {getFlowSpine} from '@/lib/fub/service';
import {isOperationalLead} from '@/lib/operational-eligibility';
import {ledger} from '@/lib/render/flow-ledger';

const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function handle(req:NextRequest,write:boolean){
 const s=getFubSession(req),actor=sessionUserId(s);
 if(!s||!actor)return json({ok:false},401);
 const manager=isFubManager(s),broker=Number(req.nextUrl.searchParams.get('brokerId'));
 if(!Number.isSafeInteger(broker)||broker<1||broker!==actor&&!manager)return json({ok:false},403);
 if(write&&(broker!==actor||req.headers.get('origin')!==req.nextUrl.origin))return json({ok:false},403);
 try{
  const path='/commitments/'+broker;
  const list=await ledger<{items:{person:string;source:string;body:string;occurred:number}[]}>(path);
  if(!list.items.length&&!write)return json({ok:true,items:[],canClose:actor===broker});
  const spine=await getFlowSpine({ownUserId:actor,manager,brokerId:broker});
  if(spine.mode!=='live')return json({ok:false},503);
  const leads=new Map<string,string>();
  for(const lead of spine.people.items)if(lead.assignedUserId===broker&&isOperationalLead(lead))leads.set(String(lead.id),lead.name);
  const items=list.items.filter(x=>leads.has(x.person)).map(x=>({...x,name:leads.get(x.person)}));
  if(!write)return json({ok:true,items,canClose:actor===broker});
  const {person,source,decision}=await req.json();
  if(!['fulfilled','dismissed'].includes(decision)||!items.some(x=>x.person===person&&x.source===source))return json({ok:false},409);
  const saved=await ledger<{durable:boolean}>(path,{person,source,decision});
  return saved.durable?json({ok:true}):json({ok:false},503);
 }catch{return json({ok:false},503)}
}
export function GET(req:NextRequest){return handle(req,false)}
export function POST(req:NextRequest){return handle(req,true)}
