const assert=require('node:assert/strict'),{harness}=require('./harness.cjs');
const h=harness(),{run,context,rows}=h;run('withDataLock_(setupPipeline_)');
let n=0;
function upload(event,pageText){context.f=h.file('dup-'+(++n),[n,70,71]);context.geminiRequest_=()=>({text:JSON.stringify({events:[Object.assign({listing_kind:'event',intake_route:'listing',confidence:'high',uncertain_fields:[]},event)],page_text:pageText||event.title})});run('processOneFile_(f)');return rows('Events').slice(-1)[0];}
const rebuild=()=>run('withDataLock_(refreshEventViews_)');
const eligible=()=>run('eligiblePublicRecords_().map(x=>String(x.record.title))');
let answer=null,calls=0;
function judge(){context.geminiRequest_=(model,payload)=>{assert(!h.held(),'Duplicate call must not hold the data lock');calls++;const list=JSON.parse(payload.contents[0].parts[0].text.split('\n').pop());return {text:JSON.stringify({pairs:list.map(x=>Object.assign({ref:x.ref},answer(x)))})};};run('processDuplicateCheck_(Date.now()+200000)');rebuild();}

// The rule catches the real pairs from the live site, and nothing on different dates.
[['The Fawn Press Cake Picnic','Cake Picnic','POPO Football Ground','POPO Football Ground'],
 ['Kehkashan Mission Control Center','Kehkshan: Mission Control Center','Pak-China Friendship Centre','Pak China Friendship Center'],
 ['Between Words and Worlds: A Solo Exhibition by Nazia Ejaz','Between Words and Worlds','Tanzara Gallery','Tanzara Gallery'],
 ["Tamasha","Tamasha '26",'PNCA Auditorium','PNCA Auditorium'],
 ['Hands-on Baking Workshop 03: Cookies & Chocolate Desserts','Hands-on Baking Workshops: Workshop 03 - Chocolate Chip Cookies | Molten Lava Cake | Chocolate Mousse Cake','Bahria Finishing School','Bahria Finishing School']
].forEach(([a,b,va,vb])=>{context.A={title:a,start_date:'2099-12-06',venue:va};context.B={title:b,start_date:'2099-12-06',venue:vb};assert.equal(run('duplicateCandidate_(B,A)'),true,b);});
context.A={title:'Escape To Kalam',start_date:'2099-11-27',venue:'Best Western'};context.B={title:'Escape To Kalam',start_date:'2099-12-18',venue:'Best Western'};
assert.equal(run('duplicateCandidate_(B,A)'),false,'Different dates are different trips');
context.B={title:'Kids football camp',start_date:'2099-11-27',venue:'Best Western'};assert.equal(run('duplicateCandidate_(B,A)'),false,'Unrelated titles at one venue');

// 1. A newer copy waits in Review; the older listing stays publishable.
const first=upload({title:'The Fawn Press Cake Picnic',start_date:'2099-12-06',start_time:'13:00',venue:'POPO Football Ground'});
const second=upload({title:'Cake Picnic',start_date:'2099-12-06',start_time:'13:00',venue:'POPO Football Ground'});
let raw=rows('Events').find(r=>r.id===second.id);
assert.equal(raw.suggested_group_id,first.group_id);assert.match(raw.review_reason,/^Possible duplicate/);
assert(rows('Event Review').some(r=>/^Possible duplicate/.test(r.issue)));
const before=eligible();assert(before.includes('The Fawn Press Cake Picnic'),'Older listing stays on the site');assert(!before.includes('Cake Picnic'),'Newer copy waits');

// 2. Confident same_event merges quietly: one listing, both posters, no review left.
answer=()=>({relation:'same_event',confidence:'high',reason:'Same picnic, shorter name'});judge();
assert.equal(calls,1);assert.equal(rows('Duplicate Check').length,1);
raw=rows('Events').find(r=>r.id===second.id);assert.equal(raw.group_id,first.group_id);assert.equal(raw.match_status,'companion');
assert.equal(rows('Upcoming Events').filter(r=>/Cake Picnic/.test(r.title)).length,1);
assert(!rows('Event Review').some(r=>r.source_id===second.id));
assert.equal(run(`sourcesForGroup_('${first.group_id}').length`),2,'Both posters stay with the listing');
run('processDuplicateCheck_(Date.now()+200000)');assert.equal(calls,1,'Judged once');

// 3. Confident different releases it, and the rule does not ask again.
const a=upload({title:'Bedazzling workshop',start_date:'2099-12-10',venue:'The Solace Club'});
const b=upload({title:'Painting workshop',start_date:'2099-12-10',venue:'The Solace Club'});
assert.equal(rows('Events').find(r=>r.id===b.id).suggested_group_id,a.group_id);
answer=()=>({relation:'different',confidence:'high',reason:'Two different workshops'});judge();rebuild();
raw=rows('Events').find(r=>r.id===b.id);assert.equal(raw.suggested_group_id,'');assert.equal(raw.group_id,b.group_id);
assert(eligible().includes('Painting workshop')&&eligible().includes('Bedazzling workshop'));

// 4. Reschedule, conflict or unsure stays in Review with Gemini's note; my decision is never overridden.
const c=upload({title:'Tamasha',start_date:'2099-12-08',venue:'PNCA Auditorium'});
const d=upload({title:"Tamasha '26",start_date:'2099-12-08',venue:'PNCA Auditorium'});
answer=()=>({relation:'same_event',confidence:'medium',reason:'Looks similar'});judge();
raw=rows('Events').find(r=>r.id===d.id);assert.equal(raw.suggested_group_id,c.group_id);assert.match(raw.review_reason,/Gemini \(medium\): same event/);
assert(rows('Event Review').some(r=>r.source_id===d.id&&/Gemini/.test(r.issue)));

// 5. Listings already live before the check: the newer copy is held on the next rebuild.
h.props.set('DUPLICATE_CHECK','off');
const e=upload({title:'Between Words and Worlds: A Solo Exhibition by Nazia Ejaz',start_date:'2099-12-11',start_time:'16:30',venue:'Tanzara Gallery'});
const f=upload({title:'Between Words and Worlds',start_date:'2099-12-11',start_time:'16:30',venue:'Tanzara Gallery'});
assert.equal(rows('Events').find(r=>r.id===f.id).suggested_group_id,'','Off: nothing flagged');
h.props.delete('DUPLICATE_CHECK');rebuild();
assert.equal(rows('Events').find(r=>r.id===f.id).suggested_group_id,e.group_id);
assert(!eligible().includes('Between Words and Worlds'));assert(eligible().includes('Between Words and Worlds: A Solo Exhibition by Nazia Ejaz'));

// 6. Failures never reach the inbox; daily cap holds.
context.geminiRequest_=()=>{throw new Error('Gemini output could not be parsed as JSON.');};run('runDuplicateCheckSafely_(Date.now()+200000)');
h.props.set('DUPLICATE_USAGE',JSON.stringify({day:run("Utilities.formatDate(new Date(),'Asia/Karachi','yyyy-MM-dd')"),count:20}));
let capped=0;context.geminiRequest_=()=>{capped++;return {text:'{"pairs":[]}'}};run('runDuplicateCheckSafely_(Date.now()+200000)');assert.equal(capped,0);
console.log('PASS: duplicate rule catches the live pairs, holds only the newer copy, merges/releases on confident answers, notes the rest, backfills, fails safely.');
// Older rows with an empty match_status count as undecided; runChecksNow works end to end.
{const g=upload({title:'Kehkashan Mission Control Center',start_date:'2099-12-12',venue:'Pak-China Friendship Centre'});
 const k=upload({title:'Kehkshan: Mission Control Center',start_date:'2099-12-12',venue:'Pak China Friendship Center'});
 context.k=k;run("withDataLock_(()=>{const sh=ensureEventsSheet_();const r=readObjects_(sh).find(x=>x.id===k.id);updateMeta_(sh,r._row,{match_status:'',suggested_group_id:'',review_reason:''});})");
 h.props.delete('DUPLICATE_USAGE');h.props.set('AUDIENCE_CHECK','off');
 context.geminiRequest_=(m,payload)=>{const list=JSON.parse(payload.contents[0].parts[0].text.split('\n').pop());return {text:JSON.stringify({pairs:list.map(x=>({ref:x.ref,relation:/Kehk/.test(x.incoming.title)?'same_event':'conflict',confidence:'high',reason:'r'}))})};};
 const msg=run('runChecksNow()');assert.match(msg,/^Checks done/);
 assert.equal(rows('Events').find(r=>r.id===k.id).group_id,g.group_id,'Merged after one click');}
console.log('PASS: empty match_status and runChecksNow.');
// runChecksNow waits for a busy Sheet instead of failing.
{let tries=0;const real=context.LockService.getScriptLock;context.LockService.getScriptLock=()=>{const l=real();return {tryLock:ms=>(++tries<3)?false:l.tryLock(ms),releaseLock:()=>l.releaseLock()};};
 const sleep=context.Utilities.sleep;context.Utilities.sleep=()=>{};
 context.geminiRequest_=()=>({text:'{"pairs":[]}'});assert.match(run('runChecksNow()'),/^Checks done/);
 context.LockService.getScriptLock=real;context.Utilities.sleep=sleep;assert(tries>=3);}
console.log('PASS: runChecksNow waits for a busy Sheet.');
// The closest listing is chosen, not the first; a past possible duplicate is not hidden for ever.
{const vendors=upload({title:'Call For Vendors - Picnic Fair',start_date:'2099-12-20',venue:'Popo Ground'});
 const main=upload({title:'Picnic Fair',start_date:'2099-12-20',venue:'Popo Ground'});
 const copy=upload({title:'The Fawn Press Picnic Fair',start_date:'2099-12-20',venue:'Popo Ground'});
 const r=rows('Events').find(x=>x.id===copy.id);assert.equal(r.suggested_group_id,main.group_id,'Closest title wins over the vendor call');
 context.copy=copy;run("withDataLock_(()=>{const sh=ensureEventsSheet_();readObjects_(sh).filter(x=>[copy.id].includes(x.id)).forEach(x=>sh.getRange(x._row,CONFIG.HEADERS.indexOf('start_date')+1).setValue('2001-01-01'));refreshEventViews_();})");
 const rec=rows('Event Records').concat(rows('Upcoming Events')).find(x=>x.group_id===copy.group_id);
 assert(rec&&rec.publication_status==='ready','A past possible duplicate is no longer held');}
console.log('PASS: closest match and past duplicates.');
