const assert=require('node:assert/strict'),{harness}=require('./harness.cjs');
const h=harness(),{run,context,rows}=h;run('withDataLock_(setupPipeline_)');
h.props.set('AUDIENCE_CHECK','watch');   // this file covers watch mode; tests/audience-act.cjs covers acting
let n=0;
function upload(event,pageText){context.f=h.file('aud-'+(++n),[n,40,41]);context.geminiRequest_=()=>({text:JSON.stringify({events:[Object.assign({listing_kind:'event',intake_route:'listing',confidence:'high',uncertain_fields:[]},event)],page_text:pageText})});run('processOneFile_(f)');}
upload({title:'Make your own Matcha',start_date:'2099-12-05',venue:'Brewbar',address:'Gulberg, Lahore'},'Matcha workshop at Brewbar Gulberg Lahore');
upload({title:'Pottery evening',start_date:'2099-12-06',venue:'Clay Studio',address:'F-7 Markaz, Islamabad'},'Pottery evening at Clay Studio F-7');
const before={upcoming:JSON.stringify(rows('Upcoming Events')),review:JSON.stringify(rows('Event Review')),raw:JSON.stringify(rows('Events')),dirty:h.props.get('PIPELINE_DIRTY')};
assert.equal(rows('Upcoming Events').length,2);

let calls=0,seen='';
context.geminiRequest_=(model,payload)=>{assert(!h.held(),'Audience call must not hold the data lock');calls++;seen=payload.contents[0].parts[0].text;
 const list=JSON.parse(seen.split('\n').pop());
 return {text:JSON.stringify({judgments:list.map(x=>/Lahore/.test(x.address)?{ref:x.ref,local_relevance:'not_local',kind:'event',why_useful:'',reason:'Address is Gulberg, Lahore',confidence:'high'}:{ref:x.ref,local_relevance:'islamabad_rwp',kind:'event',why_useful:'Try pottery in F-7.',reason:'F-7 Islamabad',confidence:'high'})})};};
run('processAudienceCheck_(Date.now()+200000)');
assert.equal(calls,1,'One batched text call for both listings');
assert.match(seen,/Matcha workshop at Brewbar/,'Uses the saved poster text from the Text Archive');
const judged=rows('Audience Check');assert.equal(judged.length,2);
assert.equal(judged.find(r=>/Matcha/.test(r.title)).would_hold,'yes');
assert.equal(judged.find(r=>/Pottery/.test(r.title)).would_hold,'');
assert.equal(judged.find(r=>/Pottery/.test(r.title)).why_useful,'Try pottery in F-7.');
// Watch only: nothing else changes.
assert.equal(JSON.stringify(rows('Upcoming Events')),before.upcoming,'Upcoming Events unchanged');
assert.equal(JSON.stringify(rows('Event Review')),before.review,'Review queue unchanged');
assert.equal(JSON.stringify(rows('Events')),before.raw,'Raw extractions unchanged');
assert.equal(h.props.get('PIPELINE_DIRTY'),before.dirty,'Does not trigger a Sheet rebuild');
// Judged once per listing.
run('processAudienceCheck_(Date.now()+200000)');assert.equal(calls,1,'Already judged listings are not sent again');

// A new listing is judged on a later run; unsure answers never hold.
upload({title:'Book club',start_date:'2099-12-07',venue:null,address:null},'Book club this Sunday');
context.geminiRequest_=(model,payload)=>{calls++;const list=JSON.parse(payload.contents[0].parts[0].text.split('\n').pop());return {text:JSON.stringify({judgments:list.map(x=>({ref:x.ref,local_relevance:'not_local',kind:'event',why_useful:'Join a book club.',reason:'No address',confidence:'low'}))})};};
run('processAudienceCheck_(Date.now()+200000)');assert.equal(calls,2);
assert.equal(rows('Audience Check').find(r=>r.title==='Book club').would_hold,'','Low confidence never holds');

// Failures never reach the inbox run; a missing answer is retried later.
upload({title:'Quiz night',start_date:'2099-12-08',venue:'Cafe',address:'G-6, Islamabad'},'Quiz night');
context.geminiRequest_=()=>{throw new Error('Gemini output could not be parsed as JSON.');};
run('runAudienceCheckSafely_(Date.now()+200000)');
assert(!rows('Audience Check').some(r=>r.title==='Quiz night'));
context.geminiRequest_=()=>({text:JSON.stringify({judgments:[]})});run('processAudienceCheck_(Date.now()+200000)');
assert(!rows('Audience Check').some(r=>r.title==='Quiz night'),'Missing answer leaves the listing for a later run');

// Switch off, and daily cap.
h.props.set('AUDIENCE_CHECK','off');let offCalls=0;context.geminiRequest_=()=>{offCalls++;return {text:'{"judgments":[]}'}};
run('runAudienceCheckSafely_(Date.now()+200000)');assert.equal(offCalls,0,'AUDIENCE_CHECK=off stops it');
h.props.set('AUDIENCE_CHECK','watch');
h.props.set('AUDIENCE_USAGE',JSON.stringify({day:run("Utilities.formatDate(new Date(),'Asia/Karachi','yyyy-MM-dd')"),count:30}));
run('runAudienceCheckSafely_(Date.now()+200000)');assert.equal(offCalls,0,'Daily cap stops it');
console.log('PASS: audience check is watch-only, batched, uses saved text, judges once, holds only confident not-local/not-useful, fails safely, switch and daily cap.');
