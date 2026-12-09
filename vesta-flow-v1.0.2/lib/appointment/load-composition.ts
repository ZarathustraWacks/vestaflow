import {composePacket} from './composition';
export async function loadCompositionSources(id:string,demo=false):Promise<[any,any]>{
 const base=(process.env.VESTA_LEARNING_API_URL||'').replace(/\/$/,''),key=process.env.VESTA_LEARNING_API_KEY;
 async function read(path:string){try{if(!base||!key||new URL(base).protocol!=='https:'||demo)return null;const r=await fetch(base+path,{headers:{Authorization:'Bearer '+key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});if(!r.ok)return null;const value=await r.json();return value.ok===true?value:null}catch{return null}}
 return Promise.all([read('/v1/transcript-facts/customers/'+encodeURIComponent(id)),read('/v1/shilo/contacts/'+encodeURIComponent(id))]);
}
export async function withCompositionEvidence(detail:any,sources?:[any,any]){
 const [facts,shilo]=sources||await loadCompositionSources(String(detail.lead.id),detail.mode==='demo');
 return {...detail,lead:{...detail.lead,compositionEvidence:composePacket(detail,facts,shilo)}};
}
