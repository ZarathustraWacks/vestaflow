export async function renderHistory(id:string){
 const base=(process.env.VESTA_LEARNING_API_URL||process.env.VESTA_RENDER_LEARNING_API_URL||'').replace(/\/$/,'');
 const key=process.env.VESTA_LEARNING_API_KEY||process.env.VESTA_RENDER_LEARNING_API_KEY;
 try{
  if(base!=='https://vesta-learn-api.onrender.com'||!key||!/^\d+$/.test(id))throw Error();
  const response=await fetch(base+'/v1/message-agent/history/'+id,{headers:{Authorization:'Bearer '+key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4500)});
  if(!response.ok)throw Error();
  const data=await response.json();
  if(data.personId!==id)throw Error();
  return data;
 }catch{return null;}
}
export function storedCollection(data:any,channel:'calls'|'textMessages'){
 const rows=data?.[channel];
 if(!Array.isArray(rows)||rows.some(r=>!r?.id||String(r.personId)!==data.personId))
  return {ok:false,items:[] as any[],error:'Stored history unavailable.'};
 return {ok:true,items:rows as any[],source:'render',historicalCoverage:'captured-only',partial:false,pages:1,pageLimitReached:false};
}
