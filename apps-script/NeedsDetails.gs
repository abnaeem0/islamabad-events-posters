/**
 * "Help us complete" (2026-12-03): events we know about but cannot list properly yet, because the date or the
 * venue is missing. Instead of waiting in Review forever, they are published in their own section of the site,
 * clearly marked, asking readers to send the missing detail with "Suggest a change".
 * Only clean cases: a title, a ready poster crop, a high-confidence extraction, and the ONLY review issue is a
 * missing date and/or venue (no possible duplicate, conflict or uncertainty). It still passes the audience check.
 * Each stays at most 30 days after its first screenshot. Fixing the detail in Review moves it to the normal lists.
 * Off with Script Property NEEDS_DETAILS = off.
 */
const NEEDS_DETAILS={MAX_DAYS:30};
function needsDetailsEnabled_(){return String(PropertiesService.getScriptProperties().getProperty('NEEDS_DETAILS')||'').toLowerCase()!=='off';}
/** Returns [{record, needs:'date'|'venue'|'date,venue'}]. */
function needsDetailsRecords_(){
 if(!needsDetailsEnabled_())return [];
 const raw=vrRows_(PIPE.RAW),reviews=vrRows_(PIPE.REVIEW).filter(r=>!isPublicationReviewRow_(r));
 const inactive=new Set(raw.filter(r=>['research','trash','not_local','place'].includes(r.match_status)||r.status===CONFIG.STATUS.REJECTED).map(r=>String(r.group_id)));
 const out=[];
 vrRows_(PIPE.UPCOMING).forEach(r=>{
  const gid=String(r.group_id);if(!gid||inactive.has(gid)||!blank_(r.title)||!r.original_image_file_id)return;
  const needs=[];if(!dateKey_(r.start_date))needs.push('date');if(!blank_(r.venue)&&!blank_(r.address))needs.push('venue');
  if(!needs.length)return;
  if(dateKey_(r.start_date)&&isPast_(r))return;
  const mine=reviews.filter(q=>String(q.group_id)===gid||String(q.suggested_group_id)===gid);
  if(mine.some(q=>q.suggested_group_id||!/^Missing (date|venue)(, (date|venue))?$/.test(String(q.issue||''))))return;
  const parts=raw.filter(x=>String(x.group_id)===gid&&x.status!==CONFIG.STATUS.ERROR);
  if(!parts.length||parts.some(x=>x.confidence!=='high'))return;
  const seen=parts.map(x=>new Date(x.processed_at).getTime()).filter(t=>!isNaN(t));
  if(seen.length&&Date.now()-Math.min.apply(null,seen)>NEEDS_DETAILS.MAX_DAYS*86400000)return;
  if(expiredListing_(r,'event')||!audienceAllows_(r,'event'))return;
  out.push({record:r,needs:needs.join(',')});
 });
 return out;
}
