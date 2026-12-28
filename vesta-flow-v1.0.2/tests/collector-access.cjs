const {test}=require('node:test');
const assert=require('node:assert/strict');
const ts=require('typescript');
const src=require('node:fs').readFileSync('app/api/transcript-collector/access/route.ts','utf8');
const api={};
let user={role:'Admin',id:1},session,reads=0;
const req={headers:new Headers({host:'vestaflow.vercel.app'})};
const mocks={
 'next/server':{NextResponse:Response},
 '../../../../lib/fub/session':{getFubSession:()=>session,isFubManager:s=>s?.fubUser?.role==='Admin'},
 '../../../../lib/fub/oauth':{fetchOAuthUser:async()=>user}
};
const request=async(url,opts)=>{
 reads++;
 assert.equal(opts.headers.Authorization,'Bearer mock');
 assert.equal(opts.redirect,'error');
 const call={id:141342,transcriptionV2:{data:[{body:'PRIVATE'}]}};
 return Response.json(url.includes('?')?{calls:[call]}:url.endsWith('141342')?call:{id:Number(url.split('/').pop())});
};
new Function('exports','require','fetch',ts.transpile(src,{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}))(api,id=>mocks[id],request);
test('manager-only OAuth, verified identity, aggregate results only',async()=>{
 assert.equal((await api.GET(req)).status,401);
 session={accessToken:'mock',fubUser:{role:'Agent'}};
 assert.equal((await api.GET(req)).status,403);
 session.fubUser={role:'Admin',id:2};
 assert.equal((await api.GET(req)).status,403);
 assert.equal(reads,0);
 session.fubUser=user;
 const res=await api.GET(req);
 assert.equal(reads,4);
 const text=await res.text();
 assert.match(text,/matched 3 \/ dialogue 1/);
 assert.doesNotMatch(text,/PRIVATE|141342|mock/);
});
