process.env.NODE_ENV='test';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.tsx']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {default:Suggest,SuggestContext,suggestionTarget}=require('../components/SuggestMessage.tsx');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
test('suggestion matches exactly one eligible contact in the active broker scope',()=>{
 const contacts=[{id:12},{id:'13'}],request={id:'13',owner:8};
 assert.equal(suggestionTarget(contacts,8,request),contacts[1]);
 assert.equal(suggestionTarget(contacts,9,request),null);
 assert.equal(suggestionTarget(contacts.slice(0,1),8,request),null);
 assert.equal(suggestionTarget(contacts,8,null),null);
});
test('suggestion control is named and excludes unlinked tasks and unscoped contacts',()=>{
 const render=id=>renderToStaticMarkup(React.createElement(SuggestContext.Provider,{value:()=>{}},React.createElement(Suggest,{id,name:'Test customer'})));
 assert.match(render(12),/Suggest message for Test customer/);
 assert.equal(render(null),'');
 assert.equal(renderToStaticMarkup(React.createElement(Suggest,{id:12})),'');
});

test('list clicks resolve outside the daily queue without crossing brokers',()=>{
 const {directTarget}=require('../components/SuggestMessage.tsx');
 assert.deepEqual(directTarget('42',8,8),{id:'42'});
 for(const id of ['','0','4/2','undefined'])assert.equal(directTarget(id,8,8),null);
 assert.equal(directTarget('42',8,9),null);
});
