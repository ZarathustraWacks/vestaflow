process.env.NODE_ENV='test';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript'),Module=require('node:module');
require.extensions['.tsx']=require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText,f);
const React=require('react'),{act,create}=require('react-test-renderer'),Generate=require('../components/GenerateMessage.tsx').default;
global.IS_REACT_ACT_ENVIRONMENT=true;global.crypto=require('node:crypto').webcrypto;
const result={status:'draft',message:'Would a planning call help?',subject:'',strategy:'Ask one useful question.',evidence:[],warnings:[],evidenceAsOf:new Date().toISOString(),generatedAt:new Date().toISOString(),requiresReview:true,sent:false,version:'test'};
test('opening costs nothing; explicit generation, editing and use are separate actions',async()=>{
 const calls=[],used=[],cache=new Map();global.sessionStorage={getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
 const old=global.fetch;let id;global.fetch=async(url,init)=>{calls.push({url,init});if(init?.method==='POST'){id=JSON.parse(init.body).id;return Response.json({ok:true,id,status:'submitted'})}return Response.json({ok:true,id,personId:'42',status:'complete',result,sent:false})};let tree;
 try{await act(async()=>{tree=create(React.createElement(Generate,{personId:'42',channel:'sms',previousDraft:'Human draft',onUse:(...args)=>used.push(args)}))});assert.equal(calls.length,0);
  const button=label=>tree.root.findAllByType('button').find(x=>x.children.includes(label));
  await act(async()=>button('Generate message').props.onClick());assert.equal(calls.filter(x=>x.init?.method==='POST').length,1);assert.equal(JSON.parse(calls[0].init.body).previousDraft,'');assert.equal(used.length,0);assert.equal(button('Use this draft').props.disabled,true);
  await act(async()=>tree.root.findByProps({'aria-label':'Generated message'}).props.onChange({target:{value:'My edited wording'}}));
  await act(async()=>tree.root.findByType('input').props.onChange({target:{checked:true}}));
  await act(async()=>button('Use this draft').props.onClick());assert.equal(used[0][1],'My edited wording');assert.equal(used[0][0].message,result.message);assert.equal(calls.length,3);assert.equal(calls.filter(x=>x.init?.method==="POST").length,1);
 }finally{if(tree)await act(async()=>tree.unmount());global.fetch=old;delete global.sessionStorage}
});
test('uncertain network response resumes the same request, with no second POST',async()=>{
 const calls=[],cache=new Map();global.sessionStorage={getItem:k=>cache.get(k)||null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};const old=global.fetch;let id;
 global.fetch=async(url,init)=>{calls.push(init?.method||'GET');if(init?.method==='POST'){id=JSON.parse(init.body).id;throw Error('lost receipt')}return Response.json({ok:true,id,personId:'42',status:'complete',result,sent:false})};let tree;
 try{await act(async()=>{tree=create(React.createElement(Generate,{personId:'42',channel:'sms'}))});const find=label=>tree.root.findAllByType('button').find(x=>x.children.includes(label));
  await act(async()=>find('Generate message').props.onClick());assert.equal(find('Generate message').props.disabled,false);assert.ok(find('Resume generation'));
  await act(async()=>tree.unmount());await act(async()=>{tree=create(React.createElement(Generate,{personId:'42',channel:'sms'}))});assert.deepEqual(calls,['POST']);
  await act(async()=>find('Resume generation').props.onClick());assert.deepEqual(calls,['POST','GET']);assert.equal(cache.size,0);
 }finally{if(tree)await act(async()=>tree.unmount());global.fetch=old;delete global.sessionStorage}
});

test('temporary status outage recovers with one paid POST and the same request ID',async()=>{
 const old=global.fetch,requests=[];let id,tree;
 global.sessionStorage={getItem:()=>null,setItem(){},removeItem(){}};
 global.fetch=async(url,init)=>{
  requests.push(init?.method||'GET');
  if(init?.method==='POST'){id=JSON.parse(init.body).id;return Response.json({id,status:'submitted'})}
  assert.ok(url.includes(id));
  if(requests.length===2)return new Response('',{status:503});
  return Response.json({id,personId:'42',channel:'sms',status:'complete',result,sent:false});
 };
 try{
  await act(async()=>{tree=create(React.createElement(Generate,{personId:'42',channel:'sms'}))});
  await act(async()=>{tree.root.findAllByType('button').find(x=>x.children.includes('Generate message')).props.onClick();await new Promise(r=>setTimeout(r,1300))});
  assert.deepEqual(requests,['POST','GET','GET']);
  assert.ok(tree.root.findByProps({'aria-label':'Generated message'}));
 }finally{global.fetch=old;await act(async()=>tree.unmount())}
});

test('missing history offers only planning text, never an approved draft or a send action',async()=>{
 const old=global.fetch;
 global.sessionStorage={getItem:()=>null,setItem(){},removeItem(){}};
 try{
  for(const kind of ['history','timing','stop','review']){
   let id,tree;
   global.fetch=async(url,init)=>{
    if(init?.method==='POST'){id=JSON.parse(init.body).id;return Response.json({id,status:'submitted'})}
    return Response.json({id,personId:'42',status:'complete',sent:false,result:{...result,status:'hold',message:'',reviewPlan:{kind,next:'Check FUB',outline:'Planning text'}}});
   };
   await act(async()=>{tree=create(React.createElement(Generate,{personId:'42',channel:'sms'}))});
   await act(async()=>{tree.root.findAllByType('button').find(x=>x.children.includes('Generate message')).props.onClick()});
   assert.equal(tree.root.findAllByProps({'aria-label':'Planning draft only'}).length,['history','timing'].includes(kind)?1:0);
   assert.equal(tree.root.findAllByProps({'aria-label':'Generated message'}).length,0);
   await act(async()=>tree.unmount());
  }
 }finally{global.fetch=old}
});
