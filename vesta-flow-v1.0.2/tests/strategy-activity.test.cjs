const test=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('fs');
const api={};new Function('exports',ts.transpile(fs.readFileSync('lib/message-agent/activity.ts','utf8'),{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}))(api);
test('strategy uses only recent matching event categories without raw property data',()=>{
 const event={type:'Viewed Property',personId:4,created:new Date(Date.now()-5000).toISOString(),description:'private address'};
 const rows=api.activity([event,{...event,personId:5},{...event,type:'not interested'},{...event,created:'2001-01-01'},{...event,created:'2100-01-01'}],'4');
 assert.deepEqual(rows,[{personId:'4',kind:'view',at:event.created}]);
});
