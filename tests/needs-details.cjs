const assert=require('node:assert/strict'),crypto=require('node:crypto'),{harness}=require('./harness.cjs');
const h=harness(),{context,run,rows}=h;
context.Utilities.computeHmacSha256Signature=(value,key)=>Array.from(crypto.createHmac('sha256',key).update(value).digest());context.Utilities.base64EncodeWebSafe=v=>Buffer.from(v).toString('base64url');
context.ContentService={MimeType:{JSON:'json'},createTextOutput:text=>({text,setMimeType(){return this;}})};
run('withDataLock_(setupPipeline_)');h.props.set('AUDIENCE_CHECK','watch');
let n=0;
function upload(event){const id='nd-'+(++n);context.f=h.file(id,[n,50,51]);context.geminiRequest_=()=>({text:JSON.stringify({events:[Object.assign({listing_kind:'event',intake_route:'listing',confidence:'high',uncertain_fields:[]},event)]})});run('processOneFile_(f)');context.id=id;run("withDataLock_(()=>storeCrop_(id,[0,100,1000,900],'ready','test'))");return rows('Events').slice(-1)[0];}
h.props.set('GITHUB_EXPORT_TOKEN','test-'.repeat(10));h.props.set('PUBLICATION_TARGET','github');context.SpreadsheetApp.getActiveSpreadsheet=()=>null;
const manifest=()=>{context.request={postData:{contents:JSON.stringify({action:'manifest',token:h.props.get('GITHUB_EXPORT_TOKEN')})}};const m=JSON.parse(run('doPost(request).text'));assert(m.ok,m.error);return m.items.map(x=>x.item);};

upload({title:'Complete event',start_date:'2099-12-20',venue:'Public park'});
upload({title:'Stargazing night',venue:'Margalla foothills'});                     // no date
upload({title:'Qawwali evening',start_date:'2099-12-21'});                         // no venue
upload({title:'Mystery meetup'});                                                   // neither
upload({title:'Blurry poster',venue:'F-9 Park',confidence:'low'});                 // unsure: never shown
upload({title:'Cake Picnic',start_date:'2099-12-06',venue:'POPO Ground'});
upload({title:'The Fawn Press Cake Picnic',start_date:'2099-12-06',venue:'POPO Ground'});   // possible duplicate: waits
let items=manifest(),by=t=>items.find(i=>i.title===t);
assert.equal(by('Complete event').needs,'');
assert.equal(by('Stargazing night').needs,'date');
assert.equal(by('Qawwali evening').needs,'venue');
assert.equal(by('Mystery meetup').needs,'date,venue');
assert(!by('Blurry poster'),'Low confidence never shown');
assert(!by('The Fawn Press Cake Picnic'),'A possible duplicate is not a help listing');
assert(rows('Event Review').some(r=>r.issue==='Missing date'),'It stays in Review too, so I can fill it in');

// Off switch, and the 30-day limit.
h.props.set('NEEDS_DETAILS','off');assert(!manifest().some(i=>i.needs));h.props.delete('NEEDS_DETAILS');
const sid=rows('Events').find(r=>r.title==='Stargazing night').id;context.sid=sid;
run("withDataLock_(()=>{const sh=ensureEventsSheet_();const r=readObjects_(sh).find(x=>x.id===sid);sh.getRange(r._row,CONFIG.HEADERS.indexOf('processed_at')+1).setValue(new Date(Date.now()-31*86400000).toISOString());})");
assert(!manifest().some(i=>i.title==='Stargazing night'),'Gone after 30 days');
console.log('PASS: Help us complete lists only clean events missing a date or venue, never unsure ones or possible duplicates; off switch and 30-day limit.');
