const assert=require('node:assert/strict'),{harness}=require('./harness.cjs');
const h=harness(),{run,context,rows}=h;run('withDataLock_(setupPipeline_)');
let n=0;
function upload(event,pageText){context.f=h.file('act-'+(++n),[n,90,91]);context.geminiRequest_=()=>({text:JSON.stringify({events:[Object.assign({listing_kind:'event',intake_route:'listing',confidence:'high',uncertain_fields:[]},event)],page_text:pageText||event.title})});run('processOneFile_(f)');return rows('Events').slice(-1)[0];}
const eligible=()=>run('eligiblePublicRecords_().map(x=>String(x.record.title))');
const judge=fn=>{context.geminiRequest_=(m,payload)=>{const list=JSON.parse(payload.contents[0].parts[0].text.split('\n').pop());return {text:JSON.stringify({judgments:list.map(x=>Object.assign({ref:x.ref,kind:'event',why_useful:'',reason:'test',confidence:'high'},fn(x)))})};};run('processAudienceCheck_(Date.now()+200000)');};

// A listing live before the check is never hidden while it waits.
const old=upload({title:'Old Lahore workshop',start_date:'2099-12-05',venue:'Brewbar',address:'Gulberg, Lahore'});
assert(eligible().includes('Old Lahore workshop'));
h.props.set('AUDIENCE_SINCE',new Date(Date.now()+1).toISOString());const t0=Date.now();while(Date.now()<t0+5){}   // the check is switched on now

// New listings wait off the site until judged.
const lahore=upload({title:'Matcha in Lahore',start_date:'2099-12-06',venue:'Brewbar',address:'Gulberg, Lahore'});
const pottery=upload({title:'Pottery evening',start_date:'2099-12-07',venue:'Clay Studio',address:'F-7, Islamabad'});
const unsure=upload({title:'Book club',start_date:'2099-12-08',venue:'Kitab Ghar'});
let e=eligible();assert(!e.includes('Matcha in Lahore')&&!e.includes('Pottery evening'),'New listings wait for the check');assert(e.includes('Old Lahore workshop'));

judge(x=>/Lahore/.test(x.address)?{local_relevance:'not_local'}:/Book/.test(x.title)?{local_relevance:'not_local',confidence:'low'}:{local_relevance:'islamabad_rwp'});
e=eligible();
assert(e.includes('Pottery evening'),'Judged useful goes live');
assert(e.includes('Book club'),'Unsure goes live');
assert(!e.includes('Matcha in Lahore')&&!e.includes('Old Lahore workshop'),'Confident not-local is off the site');
const research=rows('Research');assert.deepEqual(research.map(r=>r.title).sort(),['Matcha in Lahore','Old Lahore workshop']);
assert.match(research[0].notes,/^Audience check: not_local/);
assert(rows('Events').filter(r=>/Lahore/.test(r.title)).every(r=>r.match_status==='research'));

// My approval wins: an approved listing is never moved.
const mine=upload({title:'Karachi food walk',start_date:'2099-12-09',venue:'Burns Road',address:'Karachi'});
context.mine=mine;run("withDataLock_(()=>{const sh=ensureEventsSheet_();const r=readObjects_(sh).find(x=>x.id===mine.id);updateMeta_(sh,r._row,{match_status:'manual'});refreshEventViews_();})");
judge(()=>({local_relevance:'not_local'}));
assert(!rows('Research').some(r=>r.title==='Karachi food walk'),'My decision is never overridden');
assert(eligible().includes('Karachi food walk'));

// Never wait forever: after 12 hours an unjudged listing goes live.
const late=upload({title:'Late night qawwali',start_date:'2099-12-10',venue:'Lok Virsa'});
assert(!eligible().includes('Late night qawwali'));
context.late=late;run("withDataLock_(()=>{const sh=ensureEventsSheet_();const r=readObjects_(sh).find(x=>x.id===late.id);sh.getRange(r._row,CONFIG.HEADERS.indexOf('processed_at')+1).setValue(new Date(Date.now()-13*3600000).toISOString());})");
assert(eligible().includes('Late night qawwali'));

// Watch mode never moves or hides anything.
h.props.set('AUDIENCE_CHECK','watch');const w=upload({title:'Peshawar trip',start_date:'2099-12-11',venue:'Qissa Khwani',address:'Peshawar'});
assert(eligible().includes('Peshawar trip'));judge(()=>({local_relevance:'not_local'}));assert(!rows('Research').some(r=>r.title==='Peshawar trip'));
console.log('PASS: audience check holds new listings until judged, moves confident not-local to Research, keeps unsure and my approvals live, never waits past 12 hours, watch mode changes nothing.');
