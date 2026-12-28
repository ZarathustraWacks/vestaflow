import {usable,type WindowData} from '../recent-attempts';
let flight:Promise<WindowData|null>|undefined;
let saved:WindowData|null=null,checked=0;
export async function recentAttempts(){
 if(Date.now()-checked<30000)return usable(saved)?saved:null;
 if(!flight)flight=read().then(data=>{checked=Date.now();if(data)saved=data;return usable(saved)?saved:null}).finally(()=>{flight=undefined});
 return flight;
}
async function read():Promise<WindowData|null>{
 try{
  const base=(process.env.VESTA_LEARNING_API_URL||process.env.VESTA_RENDER_LEARNING_API_URL||'').replace(/\/$/,'');
  const key=process.env.VESTA_LEARNING_API_KEY||process.env.VESTA_RENDER_LEARNING_API_KEY;
  if(!key||!base||new URL(base).protocol!=='https:')return null;
  const r=await fetch(base+'/v1/projections/recent-call-attempts-v1',{headers:{Authorization:'Bearer '+key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(1500)});
  if(!r.ok)return null;
  const data=await r.json();
  return usable(data)?data:null;
 }catch{return null}
}
