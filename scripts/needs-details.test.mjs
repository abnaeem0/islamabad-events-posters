// "Help us complete" listings stay in their own tab and never mix into the dated lists.
import test from 'node:test';import assert from 'node:assert/strict';import {build} from 'esbuild';import {writeFile,rm} from 'node:fs/promises';
const out=await build({entryPoints:['src/Noticeboard.tsx'],bundle:true,write:false,format:'esm',platform:'node',jsx:'automatic',external:['react','react-dom']});
const tmp=new URL('./.needs-details.tmp.mjs',import.meta.url);await writeFile(tmp,out.outputFiles[0].text);const {inView}=await import(tmp.href);await rm(tmp);
const day='2026-12-03',base={kind:'event',title:'x',categories:'',end_date:''};
test('help listings only in the help tab',()=>{
 for(const item of [{...base,start_date:'',needs:'date'},{...base,start_date:'2026-12-10',needs:'venue'}]){
  assert.equal(inView(item,'help',day),true);for(const v of ['upcoming','past','places'])assert.equal(inView(item,v,day),false,v);
 }
});
test('ordinary listings never in the help tab',()=>{
 assert.equal(inView({...base,start_date:'2026-12-10'},'upcoming',day),true);
 assert.equal(inView({...base,start_date:'2026-12-10'},'help',day),false);
 assert.equal(inView({...base,kind:'place',start_date:''},'places',day),true);
 assert.equal(inView({...base,start_date:'2026-11-10'},'past',day),true);
});
