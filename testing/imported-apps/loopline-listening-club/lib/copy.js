const defaults = {
  business_name:'Loopline Listening Club',tagline:'Neighbourhood album club',hero_title:'Eight records.\nYour running order.',hero_subtitle:'Three genres on the counter. Pull your favourites into a shortlist, then put them in order.',footer_note:'Your shortlist stays in this browser.'
};
const words = {
  counter:'Record counter',shortlist:'Your shortlist',shelf:'The record counter',browse:'Browse the eight',browse_any:'Browse the records',on_counter:'On the counter',all:'All',add:'Add to shortlist',selected:'Shortlisted',remove:'Remove',remove_from:'Remove {title} from your shortlist',add_named:'Add {title} to your shortlist',view_list:'View your shortlist',note:'Counter note',genre:'Genre',duration:'Album duration',prev_record:'Previous record',next_record:'Next record',empty:'Nothing pulled yet.',empty_body:'Add a record from the counter. It’ll be here when you come back in this browser.',empty_link:'Browse the eight records',browser_only:'Saved in this browser only',back:'Back to the record counter',up:'Move up',down:'Move down',clear:'Clear shortlist',confirm_clear:'Remove all records from this shortlist?',cancel:'Cancel',notifications:'Counter notices',opt_in:'Enable notifications',no_sleeves:'No records on this shelf yet.',all_link:'See all records',no_counter:'The counter is between selections. Check back for the next set of sleeves.',skip:'Skip to content',menu:'Menu',filter:'Filter records by genre',record:'record',records:'records',total:'total',added:'{title} added at position {position} of {count}.',removed:'{title} removed from your shortlist.',moved:'{title} moved to position {position} of {count}.',cleared:'Shortlist cleared.',storage_error:'This browser could not save your shortlist. Allow site storage and try again.',storage_read:'Local storage is unavailable. Allow site storage to keep your shortlist after refreshing.',updated:'Shortlist updated in another tab.',js_note:'Turn on JavaScript to add, move and keep records in this browser.',older:'Previous shelf',newer:'Next shelf',missing:'This sleeve is off the counter.',missing_body:'It may have been withdrawn. The rest of the selection is at the record counter.',unavailable:'The counter is taking a moment.',retry:'Try this page again in a moment. Your saved order has not been changed.'
};
function translate(settings) {
  const t = {...words};
  for (const key of Object.keys(settings)) {
    if (!key.startsWith('text_') || !key.endsWith('_en')) continue;
    const name = key.slice(5,-3).replace(/^t:/,'');
    if (Object.prototype.hasOwnProperty.call(t,name)) t[name] = settings[key];
  }
  return t;
}
function brandDefaults(config = {}) {
  return {...defaults,business_name:config.businessName || config.displayName || defaults.business_name,...(config.contactEmail ? {contact_email:config.contactEmail} : {}),...(config.contactPhone ? {contact_phone:config.contactPhone} : {}),...(config.businessAddress ? {business_address:config.businessAddress} : {})};
}
module.exports = {defaults,words,translate,brandDefaults};