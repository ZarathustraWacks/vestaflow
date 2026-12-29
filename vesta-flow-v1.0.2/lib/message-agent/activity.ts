// Only a contact-scoped type and timestamp may influence the plan.
export function activity(events:unknown,personId:string){
 const rows:Array<{personId:string;kind:string;at:string}>=[];
 if(!Array.isArray(events))return rows;
 for(const e of events){
  if(String(e?.personId)!==personId)continue;
  const type=String(e.type||e.eventType||'').toLowerCase().replace(/[^a-z]/g,'');
  const kind=({viewedproperty:'view',propertyview:'view',savedproperty:'save',propertysaved:'save',
   savedsearch:'search',searchsaved:'search',propertyinquiry:'inquiry',propertyinquired:'inquiry'} as Record<string,string>)[type];
  const at=Date.parse(e.created||e.createdAt||'');
  if(typeof kind==='string'&&Number.isFinite(at)&&at<=Date.now()&&at>=Date.now()-30*86400000)
    rows.push({personId,kind,at:new Date(at).toISOString()});
 }
 return rows.sort((a,b)=>b.at.localeCompare(a.at)).slice(0,6);
}
