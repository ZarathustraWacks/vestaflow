export type Attempt={id:string;personId:string;ownerId:number;at:string;outbound:true;verified:true};
export type WindowData={contract:'recent-call-attempts-v1';generatedAt:string;attempts:Attempt[]};
const num=(v:unknown)=>typeof v==='string'&&/^[1-9]\d{0,15}$/.test(v);
export function usable(x:any,now=Date.now()):x is WindowData{
 const age=now-Date.parse(x?.generatedAt);
 return x?.contract==='recent-call-attempts-v1'&&age>=0&&age<=600000&&Array.isArray(x.attempts)&&x.attempts.length<=400&&x.attempts.every((a:any)=>
  num(a?.id)&&num(a.personId)&&Number.isSafeInteger(a.ownerId)&&a.ownerId>0&&a.outbound===true&&a.verified===true&&
  Date.parse(a.at)<=now&&Date.parse(a.at)>=now-7*86400000);
}
export function mergeRecent<T extends {id:string|number;assignedUserId?:number|null;nextActionEvidence?:any}>(people:T[],window:WindowData|null,now=Date.now()):T[]{
 if(!usable(window,now))return people;
 const groups=new Map<string,Attempt[]>();
 for(const row of window.attempts){const list=groups.get(row.personId)||[];list.push(row);groups.set(row.personId,list)}
 return people.map(lead=>{
  const incoming=groups.get(String(lead.id))?.filter(row=>row.ownerId===lead.assignedUserId);
  if(!incoming?.length)return lead;
  const old=lead.nextActionEvidence;
  if(old?.source==='targeted-fub-read'&&Date.parse(old.cutoff)>=Date.parse(window.generatedAt))return lead;
  const calls=new Map<string,Attempt>();
  for(const c of old?.calls||[])if(c.verified&&c.outbound&&String(c.personId)===String(lead.id)&&c.ownerId===lead.assignedUserId&&Date.parse(c.at)>=now-7*86400000)calls.set(String(c.id),c);
  for(const c of incoming)calls.set(c.id,c);
  const sorted=Array.from(calls.values()).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at)||a.id.localeCompare(b.id));
  return {...lead,recentOutboundAt:sorted[sorted.length-1].at,nextActionEvidence:{...old,contractVersion:'vesta-next-action-evidence-v1',calls:sorted.slice(-32),cutoff:window.generatedAt,source:'recent-call-window',callHistoryComplete:false,communicationCredit:0}};
 });
}
