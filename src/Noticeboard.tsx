'use client';
import { listingArea } from './location';
import { useEffect,useState,useRef,type TouchEvent } from 'react';
export type Item={area?:string;id:string;kind:string;title:string;poster:string;posters?:string[];location_note?:string;valid_until?:string;expiry_mode?:string;start_date:string;end_date:string;start_time:string;end_time:string;venue:string;address:string;organizer:string;price:string;contact:string;registration_url:string;description:string;categories:string;age_info:string;source_account:string;credited_accounts?:string;place_type:string;last_checked:string;published_at:string;needs?:string};
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const tags=(s:string)=>String(s||'').split(/[,;|]/).map(x=>x.trim()).filter(Boolean);
const date=(d:string)=>d?new Date(d+'T12:00:00+05:00').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Karachi'}):'';
const time=(t:string)=>t?new Date('2000-01-01T'+t+':00+05:00').toLocaleTimeString('en-GB',{hour:'numeric',minute:'2-digit',hour12:true,timeZone:'Asia/Karachi'}):'';
// Multi-day events (2026-11-16): you can only join a trip, hike, camp, retreat or workshop on its first day,
// so once it has started it counts as past. Drop-in events (festivals, exhibitions, markets, fairs) stay
// until their last day, shown as "On now" below the events that start today. Unclear types count as trips.
const startOnly=/\b(trips?|tours?|trek(king)?|hik(e|es|ing)|expedition|camps?|retreats?|travel|excursion|workshops?|course|class(es)?|training|summit|program(me)?)\b/i;
const dropIn=/\b(festival|exhibition|expo|markets?|bazaa?r|fair|mela|carnival|showcase|display)\b/i;
export function eventPhase(i:Pick<Item,'start_date'|'end_date'|'title'|'categories'>,day:string):'upcoming'|'ongoing'|'past'{
 const end=i.end_date||i.start_date;if(end<day)return 'past';if(!i.start_date||i.start_date>=day)return 'upcoming';
 const text=i.title+' '+i.categories;return !startOnly.test(text)&&dropIn.test(text)?'ongoing':'past';
}
// "Help us complete" (2026-12-03): events missing only a date or venue have their own tab and never mix
// into the dated lists. needs is 'date', 'venue' or 'date,venue'.
export function inView(i:Pick<Item,'kind'|'needs'|'start_date'|'end_date'|'title'|'categories'>,v:string,day:string){
 if(i.needs)return v==='help';
 return v==='places'?i.kind==='place':v!=='help'&&i.kind==='event'&&(v==='past')===(eventPhase(i,day)==='past');
}
const needsText=(n?:string)=>n==='date'?'the date':n==='venue'?'the venue':'the date or venue';
// Instagram links (2026-11-21): link the account that made the event first: accounts the post credits
// (credited_accounts, read by Gemini), then handles in the organizer, contact or description, then the poster. Repost pages are welcome,
// but one that posts 20 times a day makes a single event hard to find, and the maker's own page has the
// most current details. So reposters' links come last, labelled "Shared by". When several accounts are
// known we show them all (at most 4) rather than guess.
// Who is a reposter is worked out from the listings themselves (findReposters): an account with 3 or more
// listings where most name an organizer that is not the account itself. Known repost pages are seeded so
// they are handled before they reach 3 listings.
const knownReposters=/visitopia|events?[._]?finder/i;
const nameKey=(s:string)=>String(s||'').toLowerCase().replace(/islamabad|pakistan|official|\bpk\b|\bisb\b|\bthe\b/g,' ').replace(/[^a-z0-9]/g,'');
function sameName(account:string,organizer:string){
 const a=nameKey(account),o=nameKey(organizer);if(!a||!o)return false;
 if(a.length>=4&&o.includes(a)||o.length>=4&&a.includes(o))return true;
 for(let k=0;k+5<=a.length;k++)if(o.includes(a.slice(k,k+5)))return true;return false;
}
export function findReposters(items:Pick<Item,'organizer'|'source_account'>[]){
 const seen=new Map<string,{n:number,other:number}>();
 for(const i of items){const acc=String(i.source_account||'').trim().replace(/^@/,'').toLowerCase();if(!acc||!i.organizer)continue;const c=seen.get(acc)||{n:0,other:0};c.n++;if(!sameName(acc,i.organizer))c.other++;seen.set(acc,c);}
 return new Set([...seen].filter(([,c])=>c.n>=3&&c.other*3>=c.n*2).map(([acc])=>acc));
}
export function instagramLinks(i:Pick<Item,'organizer'|'contact'|'description'|'source_account'>&{credited_accounts?:string},reposters:Set<string>=new Set()){
 const clean=(h:string)=>h.trim().replace(/^@/,'').replace(/\.+$/,'').toLowerCase(),ok=(h:string)=>/^[a-z0-9_.]{2,30}$/.test(h)&&!/^\d+$/.test(h);
 const shared=(h:string)=>knownReposters.test(h)||reposters.has(h);
 const written=[i.organizer,i.contact,i.description].join(' ').match(/@[A-Za-z0-9_.]{2,30}/g)||[];
 const posted=String(i.source_account||'').split(/\s*(?:,|;|\||&|\band\b|\bx\b)\s*/i);
 const credited=String(i.credited_accounts||'').split(/[\s,]+/);
 const all=[...new Set([...credited,...written,...posted].map(clean).filter(ok))];
 return [...all.filter(h=>!shared(h)),...all.filter(shared)].slice(0,4).map(h=>({handle:h,url:'https://www.instagram.com/'+h+'/',shared:shared(h)}));
}
// WhatsApp contact (2026-11-21): Pakistani mobile numbers in the contact open a WhatsApp chat with a
// message that names the event and links back to its page on our site, so the organizer sees where the
// visitor came from. Landlines, emails and handles stay plain text.
const mobile=/(?:\+92|0092|\b0)[\s-]?3\d{2}[\s-]?\d{7}\b/g;
export function contactParts(contact:string,title:string,link:string){
 const text=String(contact||''),parts:{text:string,wa?:string}[]=[];let last=0;
 const message='Hi, I saw "'+title+'" on Islamabad, Out & About and would like to know more.'+(link?'\n'+link:'');
 for(const m of text.matchAll(mobile)){const n='92'+m[0].replace(/\D/g,'').replace(/^(0092|92|0)/,'');
  if(m.index>last)parts.push({text:text.slice(last,m.index)});parts.push({text:m[0],wa:'https://wa.me/'+n+'?text='+encodeURIComponent(message)});last=m.index+m[0].length;}
 if(last<text.length)parts.push({text:text.slice(last)});return parts;
}
export default function Noticeboard({initialItems=[],initialStatus=null,initialParams={},initialLoaded=false}:{initialItems?:Item[];initialStatus?:any;initialParams?:Record<string,string>;initialLoaded?:boolean}){
 const [items,setItems]=useState<Item[]>(initialItems),[loading,setLoading]=useState(!initialLoaded),[error,setError]=useState(''),[view,setView]=useState(initialParams.view||'upcoming'),[q,setQ]=useState(initialParams.q||''),[type,setType]=useState(initialParams.type||''),[area,setArea]=useState(initialParams.area||''),[period,setPeriod]=useState(initialParams.date||''),[selected,setSelected]=useState(initialParams.item||''),[notice,setNotice]=useState(''),[feedStatus,setFeedStatus]=useState<any>(initialStatus),[refreshing,setRefreshing]=useState(false),[posterIndex,setPosterIndex]=useState(0),[showTop,setShowTop]=useState(false);
 const inFlight=useRef(false),detailRef=useRef<HTMLElement>(null),firstOpen=useRef(true);
 function readUrl(){const p=new URLSearchParams(location.search);setView(p.get('view')||'upcoming');setQ(p.get('q')||'');setType(p.get('type')||'');setArea(p.get('area')||'');setPeriod(p.get('date')||'');setSelected(p.get('item')||'');}
 async function reload(){
  if(inFlight.current)return;inFlight.current=true;setRefreshing(true);setError('');
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{const r=await fetch('./data/listings.json',{cache:'no-store',signal:controller.signal});const j:any=await r.json();if(!r.ok)throw new Error(j.error||'Could not refresh events');if(!Array.isArray(j.items))throw new Error('Invalid events response');setItems(j.items.filter((i:Item)=>!i.valid_until||i.valid_until>=today()));setFeedStatus(j.status||null);}
  catch(e){setError(e instanceof Error&&e.name==='AbortError'?'The connection timed out. Please retry.':e instanceof Error?e.message:'Could not refresh events');}
  finally{clearTimeout(timer);setLoading(false);setRefreshing(false);inFlight.current=false;}
 }
 useEffect(()=>{readUrl();reload();const interval=setInterval(()=>{if(!document.hidden)reload()},60000);const visible=()=>{if(!document.hidden)reload()};addEventListener('popstate',readUrl);document.addEventListener('visibilitychange',visible);return()=>{clearInterval(interval);removeEventListener('popstate',readUrl);document.removeEventListener('visibilitychange',visible)}},[]);
 function url(overrides:Record<string,string>={}){const v={view,q,type,area,date:period,item:selected,...overrides},p=new URLSearchParams();for(const [k,s]of Object.entries(v))if(s&&(k!=='view'||s!=='upcoming'))p.set(k,s);return './'+(p.size?'?'+p:'');}
 function choose(id:string){setSelected(id);setPosterIndex(0);history.pushState({},'',url({item:id}));if(!id)window.scrollTo({top:0,behavior:'smooth'});}
 // Opening a listing lands on its poster instead of the top of the page.
 useEffect(()=>{const smooth=!firstOpen.current;firstOpen.current=false;if(selected&&detailRef.current)detailRef.current.scrollIntoView({behavior:smooth?'smooth':'auto',block:'start'});},[selected]);
 // Back-to-top button appears after scrolling about two screens down.
 useEffect(()=>{const onScroll=()=>setShowTop(window.scrollY>window.innerHeight*1.5);onScroll();addEventListener('scroll',onScroll,{passive:true});return()=>removeEventListener('scroll',onScroll)},[]);
 function changeView(v:string){setView(v);setSelected('');setType('');setArea('');setPeriod('');history.replaceState({},'',url({view:v,item:'',type:'',area:'',date:''}));}
 async function copy(value:string){try{await navigator.clipboard.writeText(value);setNotice('Link copied');}catch{setNotice('Copy this link: '+value);}}
 const day=today(),base=items.filter(i=>inView(i,view,day));
 const types=[...new Set(base.flatMap(i=>tags(i.categories).concat(i.kind==='place'&&i.place_type?[i.place_type.replace(/_/g,' ')]:[])))].sort();
 const areas=[...new Set(base.map(i=>listingArea(i)).filter(Boolean))].sort();
 const shown=base.filter(i=>{if(type&&!tags(i.categories).concat(i.place_type?.replace(/_/g,' ')||'').includes(type))return false;if(area&&(area==='__unknown'?!!listingArea(i):listingArea(i)!==area))return false;if(q&&!`${i.title} ${i.description} ${i.venue} ${i.address} ${listingArea(i)} ${i.categories} ${i.age_info} ${i.organizer}`.toLowerCase().includes(q.toLowerCase()))return false;if(period&&i.kind==='event'&&!i.needs){const until=new Date(day+'T12:00:00Z');until.setUTCDate(until.getUTCDate()+6);if(period==='week'&&(i.start_date>until.toISOString().slice(0,10)||(i.end_date||i.start_date)<day))return false;if(period==='weekend'){const fri=new Date(day+'T12:00:00Z');const n=fri.getUTCDay();fri.setUTCDate(fri.getUTCDate()+(n===0?-2:n===6?-1:(5-n+7)%7));const sun=new Date(fri);sun.setUTCDate(sun.getUTCDate()+2);if(i.start_date>sun.toISOString().slice(0,10)||(i.end_date||i.start_date)<fri.toISOString().slice(0,10))return false;}}return true;});
 const current=items.find(i=>i.id===selected),reposters=findReposters(items);
 const gallery=current?[...new Set(current.posters?.length?current.posters:[current.poster].filter(Boolean))]:[],shownPoster=gallery[Math.min(posterIndex,Math.max(0,gallery.length-1))];
 // Next / previous listing (2026-11-21, my request): on a listing, swipe left (or Next →, or the → key) for the
 // next one in the list you came from, keeping your search and filters; swipe right goes back. Swiping on a
 // poster with several slides changes the slide instead. Steps replace the address rather than adding to the
 // browser history, so Back still returns to the noticeboard.
 const order=[...shown].sort((a,b)=>view==='places'?a.title.localeCompare(b.title):view==='past'?b.start_date.localeCompare(a.start_date):(eventPhase(a,day)==='ongoing'?day+'~':a.start_date).localeCompare(eventPhase(b,day)==='ongoing'?day+'~':b.start_date)),at=order.findIndex(i=>i.id===selected),prev=at>0?order[at-1]:undefined,next=at>=0?order[at+1]:undefined;
 const filterLabels=[q&&'“'+q+'”',type,area&&(area==='__unknown'?'Area not confirmed':area),period&&(period==='week'?'Next 7 days':'This weekend')].filter(Boolean) as string[];
 function step(i?:Item){if(!i)return;setSelected(i.id);setPosterIndex(0);history.replaceState({},'',url({item:i.id}));}
 function clearFilters(){setQ('');setType('');setArea('');setPeriod('');if(selected)history.replaceState({},'',url({q:'',type:'',area:'',date:''}));}
 // Suggest a change (2026-11-21, my request): a short note from anyone, saved to the Suggestions tab of the Sheet
 // (apps-script/Suggestions.gs) and shown on my local review page. The address comes from the page (sync.mjs).
 const [suggest,setSuggest]=useState<{open:boolean,message:string,contact:string,website:string,state:''|'sending'|'sent'|'error',error?:string}>({open:false,message:'',contact:'',website:'',state:''});
 useEffect(()=>{setSuggest({open:false,message:'',contact:'',website:'',state:''});},[selected]);
 const suggestUrl=typeof document!=='undefined'?document.querySelector('meta[name="suggest-url"]')?.getAttribute('content')||'':'';
 async function sendSuggestion(e:{preventDefault():void}){
  e.preventDefault();if(!current||suggest.state==='sending')return;setSuggest(x=>({...x,state:'sending'}));
  try{const r=await fetch(suggestUrl,{method:'POST',headers:{'Content-Type':'text/plain'},body:JSON.stringify({action:'suggest',listing_id:current.id,listing_title:current.title,message:suggest.message,contact:suggest.contact,website:suggest.website})});
   const j=await r.json();if(!j.ok)throw new Error(j.error||'Could not send');setSuggest(x=>({...x,state:'sent'}));}
  catch(err){setSuggest(x=>({...x,state:'error',error:err instanceof Error&&/tomorrow|short note/i.test(err.message)?err.message:'Could not send. Please try again later.'}));}
 }
 const touch=useRef<{x:number,y:number,poster:boolean}|null>(null);
 function swipeStart(e:TouchEvent){const t=e.touches[0];touch.current={x:t.clientX,y:t.clientY,poster:!!(e.target as HTMLElement).closest?.('.detail-poster')};}
 function swipeEnd(e:TouchEvent){const s=touch.current;touch.current=null;if(!s)return;const t=e.changedTouches[0],dx=t.clientX-s.x,dy=t.clientY-s.y;if(Math.abs(dx)<60||Math.abs(dx)<Math.abs(dy)*1.5)return;
  if(s.poster&&gallery.length>1){setPosterIndex(n=>Math.min(gallery.length-1,Math.max(0,n+(dx<0?1:-1))));return;}step(dx<0?next:prev);}
 useEffect(()=>{if(!selected)return;const key=(e:KeyboardEvent)=>{const el=e.target as HTMLElement;if(e.altKey||e.ctrlKey||e.metaKey||/INPUT|SELECT|TEXTAREA/.test(el.tagName))return;if(e.key==='ArrowRight')step(next);if(e.key==='ArrowLeft')step(prev);};addEventListener('keydown',key);return()=>removeEventListener('keydown',key)});
 // Load the neighbours' posters early so a swipe shows the next poster at once.
 useEffect(()=>{for(const i of [prev,next])if(i?.poster){const img=new Image();img.src=i.poster;}},[selected,prev?.id,next?.id]);
 return <><header><a className="brand" href="./"><span className="mark">↗</span><span>ISLAMABAD<span className="brand-sub">OUT & ABOUT</span></span></a><span className="header-note">A little closer to your next adventure.</span></header><main>
 <section className="intro"><div><p className="eyebrow">THE LOCAL NOTICEBOARD</p><h1>There’s more<br/>happening <em>around here.</em></h1><p className="lede">Interesting events and things to do in Islamabad and beyond.<br className="desktop"/> Explore the posters. Find your next plan.</p></div><div className="intro-note"><span>ISB / RWP</span><p>Collected locally.<br/>Made for getting out.</p><div className="hill">⌁</div></div></section>
 <div className="feed-health"><span>{feedStatus?.pending>0?(feedStatus.gemini_busy_until&&Date.parse(feedStatus.gemini_busy_until)>Date.now()?'New posters are queued while the image service is busy. Already published events remain available.':feedStatus.reason==='daily_crop_limit'?'New posters are queued until the daily crop allowance resets.':feedStatus.needs_crop===feedStatus.pending?'Some new posters are waiting for a crop check.':feedStatus.reason==='retry_wait'?'New posters are queued for an automatic retry.':'New posters are being prepared.'):feedStatus?.checked_at?'Collection checked '+new Date(feedStatus.checked_at).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Karachi'})+' (Islamabad time)':'Browse the latest exported posters.'}{error?' '+error:''}</span><button onClick={reload} disabled={refreshing}>{refreshing?'Refreshing…':'Refresh'}</button></div>
 <nav className="tabs" aria-label="Browse listings">{[['upcoming','Upcoming events'],['places','Things to do'],['past','Past events'],['help','Help us complete']].filter(([v])=>v!=='help'||view==='help'||items.some(i=>i.needs)).map(([v,label])=><a href={v==='upcoming'?'./':'./?view='+v} key={v} className={view===v?'active':''} onClick={e=>{e.preventDefault();changeView(v)}}>{label}<span>{items.filter(i=>inView(i,v,day)).length}</span></a>)}</nav>
 {selected?<section className="detail" ref={detailRef} onTouchStart={swipeStart} onTouchEnd={swipeEnd}><div className="detail-top"><button className="back" onClick={()=>choose('')}>← Back to the noticeboard</button>{at>=0&&order.length>1&&<div className="step-nav"><button onClick={()=>step(prev)} disabled={!prev} aria-label={prev?'Previous: '+prev.title:'No previous listing'}>← Previous</button><span>{at+1} of {order.length}</span><button onClick={()=>step(next)} disabled={!next} aria-label={next?'Next: '+next.title:'No next listing'}>Next →</button></div>}</div>{filterLabels.length>0&&<p className="filter-note">Browsing {filterLabels.join(' · ')}<button onClick={clearFilters}>Clear search ✕</button></p>}{current?<div className="detail-grid"><div>{shownPoster&&<img className="detail-poster" src={shownPoster} alt={current.title+' poster '+(posterIndex+1)}/>} {gallery.length>1&&<div className="poster-gallery" aria-label="All event poster slides">{gallery.map((poster,index)=><button key={poster} className={posterIndex===index?'selected':''} aria-label={'Show slide '+(index+1)} aria-pressed={posterIndex===index} onClick={()=>setPosterIndex(index)}><img src={poster} alt={'Slide '+(index+1)} loading="lazy"/><span>{index+1}</span></button>)}</div>}{shownPoster&&<a className="button secondary" href={shownPoster} download={current.title+'.jpg'}>Download poster</a>}</div><article><p className="eyebrow">{current.kind==='place'?'THINGS TO DO':'EVENT DETAILS'}</p><h2>{current.title}</h2>{current.needs&&<p className="offer-validity">We don't know {needsText(current.needs)} yet. If you do, please tap "Suggest a change" below.</p>}{current.kind==='event'&&<p className="detail-date">{date(current.start_date)}{current.end_date&&current.end_date!==current.start_date?' – '+date(current.end_date):''}<br/>{time(current.start_time)}{current.end_time?' – '+time(current.end_time):''}</p>}<p><b>{current.venue}</b><br/>{current.address}{listingArea(current)&&<><br/>{listingArea(current)}</>}{current.location_note&&<><br/>{current.location_note}</>}</p><div className="pills">{tags(current.categories).map(t=><span key={t}>{t}</span>)}</div><p className="description">{current.description}</p>{current.valid_until&&<p className="offer-validity">Valid until {date(current.valid_until)}</p>}<dl><dt>Price</dt><dd>{current.price||'Price not listed — ask the organizer'}</dd>{current.age_info&&<><dt>Ages / audience</dt><dd>{current.age_info}</dd></>}{current.organizer&&<><dt>Organizer</dt><dd>{current.organizer}</dd></>}{current.contact&&<><dt>Contact</dt><dd>{contactParts(current.contact,current.title,new URL('./?item='+encodeURIComponent(current.id),location.href).href).map((p,k)=>p.wa?<a key={k} className="whatsapp" href={p.wa} target="_blank" rel="noopener noreferrer">{p.text} · WhatsApp ↗</a>:<span key={k}>{p.text}</span>)}</dd></>}</dl><div className="detail-actions">{current.registration_url&&<a className="button" href={current.registration_url} target="_blank" rel="noopener noreferrer">Booking / further details ↗</a>}{(current.address||current.venue)&&<a className="button secondary" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(current.venue+' '+current.address)} target="_blank" rel="noopener noreferrer">Find on map ↗</a>}{instagramLinks(current,reposters).map(l=><a key={l.handle} className="button secondary" href={l.url} target="_blank" rel="noopener noreferrer">{l.shared?'Shared by @'+l.handle:'@'+l.handle+' on Instagram'} ↗</a>)}<button onClick={()=>copy(new URL('./?item='+encodeURIComponent(current.id),location.href).href)}>Copy event link</button>{suggestUrl&&<button onClick={()=>setSuggest(x=>({...x,open:!x.open}))} aria-expanded={suggest.open}>Suggest a change</button>}</div>{suggest.open&&(suggest.state==='sent'?<p className="suggest-done" role="status">Thank you. We'll check it and update the listing.</p>:<form className="suggest" onSubmit={sendSuggestion}><label htmlFor="suggest-message">What should we change or add?</label><textarea id="suggest-message" required minLength={3} maxLength={1000} rows={4} value={suggest.message} onChange={e=>setSuggest(x=>({...x,message:e.target.value}))} placeholder="For example: the date moved to Sunday, or this event is cancelled."/><label htmlFor="suggest-contact">Your name or number <span>(optional, if you'd like a reply)</span></label><input id="suggest-contact" maxLength={100} value={suggest.contact} onChange={e=>setSuggest(x=>({...x,contact:e.target.value}))}/><input className="hp" tabIndex={-1} autoComplete="off" aria-hidden="true" value={suggest.website} onChange={e=>setSuggest(x=>({...x,website:e.target.value}))}/><div><button className="button" type="submit" disabled={suggest.state==='sending'}>{suggest.state==='sending'?'Sending…':'Send suggestion'}</button>{suggest.state==='error'&&<span className="suggest-error" role="alert">{suggest.error}</span>}</div></form>)}<p className="fine">{current.kind==='place'&&current.start_date?'Poster reference date: '+date(current.start_date)+'. ':''}Details last published {date(current.published_at.slice(0,10))}. Check availability and current prices with the organizer.</p></article></div>:<div className="empty"><h2>{loading?'Loading…':'This listing is no longer available.'}</h2><p>Browse the noticeboard for other plans.</p></div>}</section>:<>
 <section className="filters"><label className="search"><span>⌕</span><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search events, places, interests…" aria-label="Search listings"/></label><label><span className="sr-only">Area</span><select value={area} onChange={e=>setArea(e.target.value)}><option value="">All areas</option><option value="__unknown">Area not confirmed</option>{areas.map(a=><option key={a}>{a}</option>)}</select></label>{view==='upcoming'&&<label><span className="sr-only">When</span><select value={period} onChange={e=>setPeriod(e.target.value)}><option value="">Any date</option><option value="week">Next 7 days</option><option value="weekend">This weekend (Fri–Sun)</option></select></label>}<button className="share-list" onClick={()=>copy(new URL(url({item:''}),location.href).href)}>Copy this shortlist ↗</button></section>
 {types.length>0&&<div className="chips" aria-label="Event types"><button className={!type?'chosen':''} onClick={()=>setType('')}>Everything</button>{types.map(t=><button key={t} className={type===t?'chosen':''} onClick={()=>setType(type===t?'':t)}>{t}</button>)}</div>}
 <div className="results"><span>{loading?'Finding plans…':`${shown.length} ${view==='places'?'ideas':'events'} to explore`}</span>{(q||type||area||period)&&<button onClick={clearFilters}>Clear filters</button>}<span className="small-note">Tap a poster for the details</span></div>
 {error&&!items.length?<div className="empty"><p>{error}</p><button onClick={reload}>Try again</button></div>:loading?<div className="loading-grid">{[1,2,3,4].map(n=><div key={n} className="skeleton"/>)}</div>:shown.length?<div className="poster-grid">{order.map(i=><a className="poster-card" href={'./?item='+encodeURIComponent(i.id)} key={i.id} onClick={e=>{e.preventDefault();choose(i.id)}}><div className="poster-wrap"><>{i.poster?<img src={i.poster} alt={i.title+' poster'} loading="lazy"/>:<span className="no-poster">{i.title}</span>}</><span className="poster-arrow">↗</span></div><div className="card-copy"><p className="card-date">{i.needs?(i.needs.includes('date')?'Date not known yet':date(i.start_date)):i.kind==='event'?(eventPhase(i,day)==='ongoing'?'On now · until '+date(i.end_date):date(i.start_date)):i.place_type?.replace(/_/g,' ')||'Things to do'}</p><h2>{i.title}</h2><p className="card-venue">{i.venue||i.address||i.location_note||(i.needs?'Venue not known yet':'See poster for location')}</p>{i.price&&<p className="card-price">{i.price}</p>}</div></a>)}</div>:<div className="empty"><span className="empty-mark">↗</span><h2>{items.length?'No matches yet.':'The noticeboard is getting ready.'}</h2><p>{items.length?'Try another interest, location or date.':'Posters will appear here as they are prepared in the collection sheet.'}</p></div>}
 </>}
 {showTop&&<button className="to-top" aria-label="Back to top" onClick={()=>window.scrollTo({top:0,behavior:'smooth'})}>↑</button>}
 {notice&&<div className="notice" role="status">{notice}<button aria-label="Dismiss notification" onClick={()=>setNotice('')}>×</button></div>}
 </main><footer><a className="footer-brand" href="./">Islamabad, Out & About</a><p>Plans change. Confirm dates, prices and availability with the organizer.</p></footer></>;
}
