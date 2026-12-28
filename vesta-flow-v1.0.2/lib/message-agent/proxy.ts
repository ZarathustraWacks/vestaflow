import {NextRequest,NextResponse} from 'next/server';
export const json=(value:any,status=200)=>NextResponse.json(value,{status,headers:{'Cache-Control':'private, no-store'}});
export async function messageService(path:string,body?:unknown){
 const base=(process.env.VESTA_LEARNING_API_URL||process.env.VESTA_RENDER_LEARNING_API_URL||'').replace(/\/$/,''),key=process.env.VESTA_LEARNING_API_KEY||process.env.VESTA_RENDER_LEARNING_API_KEY;
 if(base!=='https://vesta-learn-api.onrender.com'||!key)return json({retryableRequest:false,error:'Message generation is not configured. You can still edit existing drafts.'},503);
 try{const response=await fetch(base+'/v1/message-agent/requests'+path,{method:body===undefined?'GET':'POST',headers:{Prefer:'respond-async',Authorization:'Bearer '+key,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(55000)});const data=await response.json();return json(data,response.status)}catch{return json({error:'The generation receipt could not be checked. Resume this request; do not start another.'},503)}
}
export async function input(request:NextRequest){
 const text=await request.text();if(text.length>16000)throw Error('Request too large.');const body=JSON.parse(text);
 if(!body||typeof body!=='object'||Array.isArray(body)||!(/^[a-f0-9-]{36}$/).test(body.id)||!(/^[1-9]\d{0,19}$/).test(body.personId)||!['sms','email'].includes(body.channel)||typeof body.requestedAt!=='string')throw Error('Invalid generation request.');
 for(const [key,max] of [['pathId',80],['outcomeId',80],['instructions',1000],['previousDraft',1800]] as const)if(body[key]!==undefined&&(typeof body[key]!=='string'||body[key].length>max))throw Error('Invalid message settings.');
 return {choices:body.choices,id:body.id,personId:body.personId,requestedAt:body.requestedAt,channel:body.channel,pathId:body.pathId||'',outcomeId:body.outcomeId||'',instructions:body.instructions||'',previousDraft:body.previousDraft||''};
}
