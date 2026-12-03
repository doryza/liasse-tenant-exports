const copy = {rack:'Tool rack',guide:'Desk guide',guest:'Guest view',staff:'Staff desk',signin:'Staff sign in',signout:'Sign out',open_desk:'Open staff desk',live:'Live availability',register:'Tool register',category:'Category',availability:'Availability',all_categories:'All categories',all_states:'All states',overdue_only:'Overdue only',unit:'Unit',tool:'Tool',due:'Due date',overdue:'Overdue',view:'View',clear:'Clear filters',no_match:'No tools match these filters',empty:'The rack is empty. Check back when the next unit is added.',ready:'{ready} of {total} tools are ready to borrow.',results:'{n} results',single:'1 result',apply:'Apply filters',previous:'Previous',next:'Next',sheet:'Unit sheet',close:'Close',alias:'Borrower alias',alias_hint:'Use a fictional alias, not a full name.',checkout:'Check out',maintenance:'Mark under maintenance',renew:'Renew once',renewed:'Renewal used',new_due:'New due date',give_back:'Return tool',restore:'Put back in service',loan:'Current loan',guest_note:'Guests can check availability. Loans are managed at the staff desk.',maint_note:'This unit is off the rack until staff put it back in service.',extra_image:'Unit reference',guide_link:'How the rack works',empty_guide:'The desk guide is being updated. You can still check the rack.',back:'Back to the rack',code_title:'Choose your demo desk',code_label:'Rack code',code_help:'Enter FERNWICK to open this fictional lending desk. Use made-up aliases only.',cancel:'Cancel',notify:'Enable app notifications',skip:'Skip to content',guide_kicker:'Lending desk reference',not_found:'This unit is no longer on the rack.',actions:'Circulation',filtered:'Filtered register',reference:'Unit reference',demo:'Demo library'};
function fail(status,message) {
  const e = new Error(message);
  e.status = status;
  throw e;
}
async function settings(db) {
  const rows = await db.all('SELECT key,value FROM admin_settings');
  return Object.fromEntries(rows.map(r=>[r.key,r.value]));
}
async function locals(services) {
  const s = await settings(services.db);
  const t = Object.assign({},copy);
  for (const [key,value] of Object.entries(s)) {
    if (key.startsWith('text_') && key.endsWith('_en')) {
      const k = key.slice(5,-3).replace(/^t:/,'');
      if (Object.hasOwn(t,k)) t[k] = value;
    }
  }
  return {settings:s,t,lang:'en',num:n=>'#'+String(n).padStart(2,'0'),dateLabel:d=>new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z')),pagePath:'.'};
}
module.exports = {fail,settings,locals};