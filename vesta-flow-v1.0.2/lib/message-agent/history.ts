// Keep a failed continuation distinct from a deliberately bounded read.
// A bounded read may inform a draft, but never certifies complete history.
export function messageHistory(availability:any){
 const missing:string[]=[],limited:string[]=[];
 for(const key of ['notes','calls','textMessages','appointments']){
  const source=availability?.[key],name=key==='textMessages'?'text messages':key;
  if(source?.ok===true&&!source.partial)continue;
  if(source?.partial===true&&source.pageLimitReached===true&&source.pages===12&&Array.isArray(source.items)&&source.items.length>0)limited.push(name);
  else missing.push(name);
 }
 return {missing,limited,warning:limited.length?'Partial history for '+limited.join(', ')+'. Review earlier records in FUB for restrictions before using the draft.':''};
}
