import {readFile,writeFile,mkdir,copyFile,rm,rename,readdir} from 'node:fs/promises';
import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),{render}=require('./render.cjs'),{cropPoster}=require('./crop.cjs');
export function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
// The Sheet lock can be held for minutes while Apps Script rebuilds the tabs (PLAN.md, Bugs).
// No Apps Script run lasts longer than 6 minutes, so keep retrying a busy Sheet for about that long.
export async function request(action,extra={},waits=[15000,30000,45000,60000,90000,120000]){
 for(let attempt=0;;attempt++){
  try{return await requestOnce(action,extra);}
  catch(error){if(attempt>=waits.length||!/saving another change/i.test(error.message))throw error;console.log('Sheet busy; retrying '+action+' in '+waits[attempt]/1000+'s.');await new Promise(r=>setTimeout(r,waits[attempt]));}
 }
}
async function requestOnce(action,extra){
 const endpoint=process.env.EXPORT_URL,token=process.env.EXPORT_TOKEN;
 if(!endpoint||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint)||!token||token.length<32)throw new Error('Set EXPORT_URL and EXPORT_TOKEN repository secrets.');
 const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,action,...extra}),signal:AbortSignal.timeout(90000)});
 if(!response.ok)throw new Error('Export request failed (HTTP '+response.status+').');
 let result;try{result=await response.json();}catch{throw new Error('Export returned a sign-in page or non-JSON response. Check Web App deployment access.');}
 if(!result.ok)throw new Error(result.error||'Export rejected');return result;
}
// Compare actual publication inputs, independent of row order, expiring tickets
// and derived check/publication timestamps. Keep gallery order significant.
export function publicationSignature(manifest){
 if(!manifest||!Array.isArray(manifest.items))return null;
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
 const entries=manifest.items.map(entry=>({item:{...entry.item,published_at:'',last_checked:''},images:entry.images.map(image=>({fileId:image.fileId,crop:image.crop}))})).sort((a,b)=>a.item.id.localeCompare(b.item.id));
 return createHash('sha256').update(JSON.stringify(canonical(entries))).digest('hex');
}
// Cropped posters kept between builds (restored and saved by actions/cache in pages.yml), so a build
// only downloads screenshots that are new or have a new crop. The key includes the crop code, so
// changing the crop rules re-crops everything. Drive screenshots are never edited in place.
export function posterCache(dir,salt=''){
 const used=new Set(),path=key=>dir+'/'+createHash('sha256').update(salt+'|'+key).digest('hex')+'.jpg';
 return {
  async get(key){used.add(path(key));try{return await readFile(path(key));}catch{return null;}},
  async set(key,crop){await mkdir(dir,{recursive:true});await writeFile(path(key),crop);used.add(path(key));},
  // Drop posters this build did not use, so the cache does not grow forever.
  async prune(){let names=[];try{names=await readdir(dir);}catch{return 0;}let removed=0;for(const name of names)if(!used.has(dir+'/'+name)){await rm(dir+'/'+name,{force:true});removed++;}return removed;}
 };
}
export async function buildExport(manifest,getImage,verify,output='docs',preparedImages=new Map(),store=null){
 if(!manifest||!Array.isArray(manifest.items)||manifest.items.length>10000||typeof manifest.version!=='string')throw new Error('Invalid manifest');
 const stage=output+'-staging';await rm(stage,{recursive:true,force:true});await mkdir(stage+'/posters',{recursive:true});await mkdir(stage+'/assets',{recursive:true});await mkdir(stage+'/data',{recursive:true});
 for(const file of ['styles.css','assets/app.js'])await copyFile(output+'/'+file,stage+'/'+file);
 const cache=new Map(),fields=['publication_hash','id','kind','title','start_date','end_date','start_time','end_time','venue','address','area','organizer','price','contact','registration_url','description','categories','age_info','source_account','credited_accounts','place_type','last_checked','published_at','location_note','valid_until','expiry_mode','needs'];
 const items=[],skipped=[];
 // Sequential source downloads avoid concurrent Apps Script/Drive quota pressure.
 for(const entry of manifest.items){
  if(!entry.item||!Array.isArray(entry.images)||entry.images.length>50)throw new Error('Invalid listing gallery');
  const item={};for(const field of fields)item[field]=typeof entry.item[field]==='string'?entry.item[field]:'';
  if(!/^(event|place):[A-Za-z0-9_-]{1,180}$/.test(item.id)||!item.id.startsWith(item.kind+':')||!item.title)throw new Error('Invalid listing');
  if(!/^https?:\/\//i.test(item.registration_url))item.registration_url='';
  // "Help us complete" listings: only these values; anything else is an ordinary listing.
  if(!/^(date|venue|date,venue)$/.test(item.needs)||item.kind!=='event')item.needs='';
  const posters=[];
  try{
  for(const image of entry.images){
   const key=JSON.stringify([image.fileId,image.crop]);let local=cache.get(key);
   if(!local){
    let prepared=preparedImages.get(key);
    if(!prepared){let crop=store?await store.get(key):null;
     if(!crop){const result=await getImage(image);const bytes=Buffer.from(result.data||'','base64');if(bytes.length>6*1024*1024)throw new Error('Source exceeds size limit');
      crop=cropPoster(bytes,result.mime,image.crop);if(store)await store.set(key,crop);}
     prepared={local:'posters/'+createHash('sha256').update(crop).digest('hex')+'.jpg',crop};preparedImages.set(key,prepared);
    }
    local=prepared.local;await writeFile(stage+'/'+local,prepared.crop);cache.set(key,local);
   }if(!posters.includes(local))posters.push(local);
  }
  }catch(error){
   // One bad image must not stop the whole site. Leave this listing out (a missing
   // listing is better than a wrong one) and flag it in the GitHub run summary.
   skipped.push(item.id+' "'+item.title+'": '+error.message);
   console.log('::warning::Skipped '+item.id+' "'+item.title.replace(/[\r\n]/g,' ')+'": '+error.message);
   continue;
  }
  item.poster=posters[0]||'';item.posters=posters;items.push(item);
 }
 // Many failures at once points to a wider problem (Drive, quota, a code bug): keep the old site.
 if(skipped.length>Math.max(3,Math.floor(manifest.items.length/5)))throw new Error('Too many listings failed ('+skipped.length+' of '+manifest.items.length+'); previous site preserved.');
 const current=await verify();if(current.version!==manifest.version&&publicationSignature(current)!==publicationSignature(manifest)){const error=new Error('Listings or crops changed during export; keeping previous site.');error.latestManifest=current;throw error;}
 const snapshot={items,status:null,exported_at:new Date().toISOString()},base=String(process.env.PUBLIC_URL||'').replace(/\/?$/,'/');
 if(base!=='/'&&!/^https:\/\//.test(base))throw new Error('PUBLIC_URL must use HTTPS');
 // The same Apps Script address the build uses; the page sends "Suggest a change" notes to it (no token).
 const suggestUrl=/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(process.env.EXPORT_URL||''))?process.env.EXPORT_URL:'';
 const json=JSON.stringify(snapshot).replace(/</g,'\\u003c');
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Islamabad, Out &amp; About</title><meta name="description" content="Discover upcoming events, workshops and things to do in Islamabad.">'+(suggestUrl?'<meta name="suggest-url" content="'+escapeHtml(suggestUrl)+'">':'')+(base!=='/'?'<link rel="canonical" href="'+escapeHtml(base)+'">':'')+'<link rel="stylesheet" href="./styles.css"></head><body><div id="root">'+render(snapshot)+'</div><p style="text-align:center;font:12px Arial;color:#65717f">Last site update: '+escapeHtml(snapshot.exported_at)+' (UTC)</p><script id="snapshot" type="application/json">'+json+'</script><script defer src="./assets/app.js"></script></body></html>';
 await writeFile(stage+'/index.html',html);await writeFile(stage+'/data/listings.json',JSON.stringify(snapshot));await writeFile(stage+'/.nojekyll','');await writeFile(stage+'/robots.txt','User-agent: *\nAllow: /\n'+(base!=='/'?'Sitemap: '+base+'sitemap.xml\n':''));
 if(base!=='/')await writeFile(stage+'/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+escapeHtml(base)+'</loc></url></urlset>');
 const backup=output+'-previous';await rm(backup,{recursive:true,force:true});await rename(output,backup);try{await rename(stage,output);}catch(e){await rename(backup,output);throw e;}await rm(backup,{recursive:true,force:true});
 console.log('Built '+items.length+' listings from '+cache.size+' approved image/crop combinations.'+(skipped.length?' Skipped '+skipped.length+' with image problems.':''));snapshot.skipped=skipped;return snapshot;
}
// Only cropped public images are kept in memory, within this run. Each attempt
// rebuilds the staged site from the latest manifest, so removals cannot linger.
export async function buildLatestExport(initial,getImage,verify,output='docs',maxAttempts=3,cache=null){
 let manifest=initial;const preparedImages=new Map();
 for(let attempt=1;attempt<=maxAttempts;attempt++){
  try{let verifiedVersion=manifest.version;const snapshot=await buildExport(manifest,getImage,async()=>{const current=await verify();verifiedVersion=current.version;return current;},output,preparedImages,cache);return {snapshot,version:verifiedVersion};}
  catch(error){
   if(!error.latestManifest)throw error;
   const latest=error.latestManifest;
   if(!latest||!Array.isArray(latest.items)||typeof latest.version!=='string')throw new Error('Invalid refreshed manifest; previous site preserved.');
   const before=new Map(manifest.items.map(x=>[x.item.id,JSON.stringify({item:x.item,images:x.images.map(i=>({fileId:i.fileId,crop:i.crop}))})]));
   let added=0,changed=0;
   for(const entry of latest.items){const old=before.get(entry.item.id);if(old===undefined)added++;else if(old!==JSON.stringify({item:entry.item,images:entry.images.map(i=>({fileId:i.fileId,crop:i.crop}))}))changed++;before.delete(entry.item.id);}
   console.log('Export refresh '+attempt+'/'+maxAttempts+': '+added+' added, '+before.size+' removed, '+changed+' updated; reusing prepared images.');
   if(attempt===maxAttempts)throw new Error('Export changed during all '+maxAttempts+' attempts; previous site preserved. See refresh counts above.');
   manifest=latest;
  }
 }
}
async function main(){if(process.argv.includes('--ack')){let skipped=[];try{skipped=JSON.parse(await readFile('.export-skipped','utf8'));}catch{}await request('ack',{version:(await readFile('.export-version','utf8')).trim(),skipped});return;}
 const cache=posterCache(process.env.POSTER_CACHE_DIR||'.poster-cache',createHash('sha256').update(await readFile(new URL('./crop.cjs',import.meta.url))).digest('hex'));
 let downloads=0;const manifest=await request('manifest');const result=await buildLatestExport(manifest,image=>{downloads++;return request('file',image);},()=>request('manifest'),'docs',3,cache);
 const removed=await cache.prune();console.log('Poster cache: downloaded '+downloads+' screenshots; '+removed+' unused cached posters removed.');await writeFile('.export-version',result.version);await writeFile('.export-skipped',JSON.stringify(result.snapshot.skipped||[]));
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>{console.error(e.message);process.exitCode=1;});
