/* Admin page logic. Access is enforced by Supabase row-level security:
 * only accounts listed in public.admins can read or change anything here.
 */
(function () {
  const cfg = window.JRM_CONFIG;
  if (!cfg || !window.supabase) return;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

  const $ = function (sel) { return document.querySelector(sel); };
  const loginView = $('#login-view');
  const appView = $('#app-view');
  const signOutBtn = $('#sign-out');

  const esc = function (v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  const fmtDate = function (iso) {
    return new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
  };
  const say = function (el, text, kind) {
    el.textContent = text || '';
    el.className = 'msg' + (kind ? ' ' + kind : '');
  };

  let devotions = [];
  let prayers = [];
  let signups = [];
  let donations = [];
  let activeChatUserId = null;
  let adminChatChannel = null;
  let alertCount = 0;
  let activeAlerts = [];
  let alertSequence = 0;

  async function isAdmin() {
    const { data: sessionData } = await sb.auth.getSession();
    const session = sessionData && sessionData.session;
    if (!session) return false;
    const { data, error } = await sb.from('admins').select('user_id').eq('user_id', session.user.id);
    return !error && Array.isArray(data) && data.length === 1;
  }

  function showLogin() {
    appView.hidden = true;
    signOutBtn.hidden = true;
    loginView.hidden = false;
  }

  async function showApp() {
    loginView.hidden = true;
    appView.hidden = false;
    signOutBtn.hidden = false;
    await Promise.all([loadOverview(), loadCommunityPosts(), loadPrayers(), loadSignups(), loadMembers(), loadMessages(), loadDevotions(), loadDonations(), loadStoreOrders(), loadDiscipleship()]);
    if (adminChatChannel) sb.removeChannel(adminChatChannel);
    updateAlertControls();
    adminChatChannel = sb.channel('admin-facilitator-live-chat')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, function (payload) {
        loadMessages();
        if (activeChatUserId) loadConversation(activeChatUserId);
        if (payload.eventType === 'INSERT' && payload.new && payload.new.sender_role !== 'facilitator') {
          notifyAdmin('New member message', 'A member sent a message to the ministry facilitator.');
        }
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'store_orders' }, function (payload) {
        loadStoreOrders();
        notifyAdmin('New JRM Store order', (payload.new && payload.new.product_name || 'New product') + ' • ' + (payload.new && payload.new.buyer_name || 'Customer') + '. Verify payment before fulfilment.');
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'prayer_requests' }, function (payload) {
        loadPrayers(); loadOverview();
        notifyAdmin('New prayer request', (payload.new && payload.new.name || 'A member') + ' submitted a prayer request.');
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'event_signups' }, function (payload) {
        loadSignups(); loadOverview();
        notifyAdmin('New event registration', (payload.new && payload.new.full_name || 'A guest') + ' registered for ' + (payload.new && payload.new.event_slug || 'a ministry event') + '.');
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'members' }, function (payload) {
        loadMembers(); loadOverview();
        notifyAdmin('New member registration', (payload.new && payload.new.full_name || 'A new member') + ' joined the ministry.');
      })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'community_posts' }, function (payload) {
        loadCommunityPosts();
        if (payload.new && payload.new.status === 'pending') notifyAdmin('Community post awaiting review', 'A new member post needs admin moderation.');
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'community_posts' }, function () { loadCommunityPosts(); })
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'donation_submissions' }, function (payload) {
        loadDonations();
        const amount = payload.new && payload.new.amount ? Number(payload.new.amount).toLocaleString('en-PH', { style: 'currency', currency: 'PHP' }) : 'New';
        notifyAdmin('New giving submission', amount + ' • ' + ((payload.new && payload.new.payment_method) === 'bdo' ? 'BDO transfer' : 'InstaPay QR') + '. Verify the payment independently.');
      }).subscribe();
  }

  function renderAdminAlerts() {
    const list = $('#admin-alert-list');
    const badge = $('#admin-alert-badge');
    const unread = activeAlerts.filter(a => !a.read).length;
    if (badge) { badge.textContent = String(unread); badge.setAttribute('aria-label', unread + ' unread alerts'); }
    if (list) list.innerHTML = activeAlerts.length ? activeAlerts.map(a =>
      '<div class="activity-item"><span><strong>' + esc(a.title) + '</strong><br>' + esc(a.body) + '</span><time>' + esc(fmtDate(a.at)) + '</time></div>'
    ).join('') : '<p class="muted">No active alerts. New ministry activity will appear here while you are signed in.</p>';
  }

  function updateAlertControls() {
    const button = $('#enable-admin-notifications');
    const status = $('#admin-alert-status');
    if (!button || !status) return;
    const supported = 'Notification' in window;
    button.hidden = !supported || Notification.permission === 'granted';
    if (!supported) status.textContent = 'Live admin alerts active';
    else if (Notification.permission === 'granted') status.textContent = 'Live alerts and browser notifications enabled';
    else if (Notification.permission === 'denied') status.textContent = 'Live alerts active • device notifications blocked in browser settings';
    else status.textContent = 'Live alerts active • enable device notifications';
  }

  function notifyAdmin(title, body) {
    alertCount += 1;
    activeAlerts.unshift({ id: ++alertSequence, title: title, body: body, at: new Date().toISOString(), read: false });
    activeAlerts = activeAlerts.slice(0, 50);
    const status = $('#admin-alert-status');
    if (status) status.textContent = alertCount + ' new active alert' + (alertCount === 1 ? '' : 's');
    const banner = $('#admin-alert');
    if (banner) {
      banner.hidden = false;
      banner.textContent = title + ' — ' + body;
    }
    renderAdminAlerts();
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        const notice = new Notification('Jesus Reigns Ministries • ' + title, { body: body, tag: 'jrm-admin-' + title });
        notice.onclick = function () { window.focus(); notice.close(); };
      } catch (_) {}
    }
  }

  const alertToggle = $('#admin-alert-toggle');
  if (alertToggle) alertToggle.addEventListener('click', function () {
    const panel = $('#admin-alert-center');
    panel.hidden = !panel.hidden;
    alertToggle.setAttribute('aria-expanded', String(!panel.hidden));
    if (!panel.hidden) {
      activeAlerts.forEach(a => { a.read = true; });
      alertCount = 0;
      renderAdminAlerts();
      const status = $('#admin-alert-status');
      if (status) status.textContent = 'Live admin alerts active';
    }
  });
  $('#admin-alert-close').addEventListener('click', function () {
    $('#admin-alert-center').hidden = true;
    alertToggle.setAttribute('aria-expanded', 'false');
  });
  $('#admin-alert-clear').addEventListener('click', function () {
    activeAlerts = [];
    alertCount = 0;
    renderAdminAlerts();
    const status = $('#admin-alert-status');
    if (status) status.textContent = 'Live admin alerts active';
  });

  const enableAlerts = $('#enable-admin-notifications');
  if (enableAlerts) enableAlerts.addEventListener('click', async function () {
    if (!('Notification' in window)) return;
    try {
      await Notification.requestPermission();
    } catch (_) {}
    updateAlertControls();
  });

  // Search only the currently selected section; never changes database records.
  const adminSearch = $('#admin-table-search');
  function applyAdminSearch() {
    const activePanel = document.querySelector('[data-panel]:not([hidden])');
    if (!activePanel) return;
    const query = (adminSearch && adminSearch.value || '').trim().toLocaleLowerCase();
    activePanel.querySelectorAll('tbody tr').forEach(function (row) {
      row.hidden = !!query && !row.textContent.toLocaleLowerCase().includes(query);
    });
  }
  if (adminSearch) adminSearch.addEventListener('input', applyAdminSearch);
  const refreshAllButton = $('#refresh-admin-data');
  if (refreshAllButton) refreshAllButton.addEventListener('click', async function () {
    refreshAllButton.disabled = true;
    refreshAllButton.textContent = 'Refreshing…';
    try {
      await Promise.allSettled([loadOverview(), loadCommunityPosts(), loadPrayers(), loadSignups(), loadMembers(), loadMessages(), loadDevotions(), loadDonations(), loadStoreOrders(), loadDiscipleship()]);
      say($('#admin-msg'), 'Admin data refresh completed. Check any section showing an error.', 'good');
      applyAdminSearch();
    } finally {
      refreshAllButton.disabled = false;
      refreshAllButton.textContent = 'Refresh all data';
    }
  });


  // ----- Discipleship administration -----
  let discipleshipGroups = [];
  let discipleshipAssignments = [];
  let discipleshipMembers = [];
  let discipleshipNames = {};
  function groupLabel(id) {
    const g = discipleshipGroups.find(x => x.id === id);
    return g ? g.name : 'Group';
  }
  async function loadDiscipleship() {
    await loadDiscipleshipGroups();
    await Promise.all([loadDiscipleshipMembers(), loadDiscipleshipActivities(), loadDiscipleshipAssignments()]);
    await Promise.all([loadDiscipleshipSubmissions(), loadDiscipleshipCheckins()]);
  }
  async function loadDiscipleshipGroups() {
    const {data,error}=await sb.from('discipleship_groups').select('id,leader_id,name,group_type,description,is_open,created_at').order('created_at',{ascending:false});
    if(error) return say($('#admin-msg'),'Could not load discipleship groups: '+error.message,'bad');
    discipleshipGroups=data||[];
    const ids=[...new Set(discipleshipGroups.map(g=>g.leader_id))];
    if(ids.length){const {data:profiles}=await sb.from('members').select('user_id,full_name,email').in('user_id',ids); (profiles||[]).forEach(p=>{discipleshipNames[p.user_id]=p.full_name||p.email||'Member';});}
    const {data:members}=await sb.from('discipleship_group_members').select('group_id,user_id,status');
    const counts={}; (members||[]).forEach(m=>{counts[m.group_id]=(counts[m.group_id]||0)+(m.status==='approved'?1:0);});
    $('#discipleship-groups-body').innerHTML=discipleshipGroups.map(g=>'<tr><td><strong>'+esc(g.name)+'</strong><br><span class="muted">'+esc(g.description||'')+'</span></td><td>'+esc(g.group_type)+'</td><td>'+esc(discipleshipNames[g.leader_id]||'Ministry admin')+'</td><td>'+ (g.is_open?'Yes':'No')+'</td><td>'+ (counts[g.id]||0)+'</td><td class="inline"><button class="action ghost" type="button" data-toggle-dgroup="'+esc(g.id)+'">'+(g.is_open?'Close':'Open')+'</button><button class="action danger" type="button" data-delete-dgroup="'+esc(g.id)+'">Delete</button></td></tr>').join('')||'<tr><td colspan="6" class="muted">No groups created yet.</td></tr>';
    const opts=discipleshipGroups.map(g=>'<option value="'+esc(g.id)+'">'+esc(g.name)+'</option>').join('')||'<option value="">Create a group first</option>';
    ['#discipleship-activity-group','#discipleship-assignment-group'].forEach(s=>$(s).innerHTML=opts);
  }
  async function loadDiscipleshipMembers() {
    const {data,error}=await sb.from('discipleship_group_members').select('id,group_id,user_id,status,requested_at,updated_at').order('requested_at',{ascending:false});
    if(error) return say($('#admin-msg'),'Could not load group membership: '+error.message,'bad');
    discipleshipMembers=data||[];
    const ids=[...new Set(discipleshipMembers.map(m=>m.user_id))];
    if(ids.length){const {data:profiles}=await sb.from('members').select('user_id,full_name,email').in('user_id',ids);(profiles||[]).forEach(p=>{discipleshipNames[p.user_id]=p.full_name||p.email||'Member';});}
    $('#discipleship-members-body').innerHTML=discipleshipMembers.map(m=>'<tr><td>'+esc(groupLabel(m.group_id))+'</td><td>'+esc(discipleshipNames[m.user_id]||'Member')+'</td><td>'+esc(m.status)+'</td><td>'+esc(m.requested_at?fmtDate(m.requested_at):'—')+'</td><td class="inline">'+(m.status!=='approved'?'<button class="action" type="button" data-dmember-status="approved" data-dmember-id="'+esc(m.id)+'">Approve</button>':'')+(m.status!=='abandoned'?'<button class="action danger" type="button" data-dmember-status="abandoned" data-dmember-id="'+esc(m.id)+'">Remove</button>':'')+'</td></tr>').join('')||'<tr><td colspan="5" class="muted">No membership requests or members.</td></tr>';
  }
  async function loadDiscipleshipActivities() {
    const {data,error}=await sb.from('discipleship_activities').select('id,group_id,title,activity_at,details').order('activity_at',{ascending:false}).limit(300);
    if(error) return say($('#admin-msg'),'Could not load activities: '+error.message,'bad');
    $('#discipleship-activities-body').innerHTML=(data||[]).map(a=>'<tr><td>'+esc(fmtDate(a.activity_at))+'</td><td>'+esc(groupLabel(a.group_id))+'</td><td>'+esc(a.title)+'</td><td>'+esc(a.details)+'</td><td><button class="action danger" type="button" data-delete-dactivity="'+esc(a.id)+'">Delete</button></td></tr>').join('')||'<tr><td colspan="5" class="muted">No activities yet.</td></tr>';
  }
  async function loadDiscipleshipAssignments() {
    const {data,error}=await sb.from('discipleship_assignments').select('id,group_id,title,assignment_type,due_at,instructions').order('created_at',{ascending:false}).limit(300);
    if(error) return say($('#admin-msg'),'Could not load assignments: '+error.message,'bad');
    discipleshipAssignments=data||[];
    $('#discipleship-assignments-body').innerHTML=discipleshipAssignments.map(a=>'<tr><td><strong>'+esc(a.title)+'</strong><br><span class="muted">'+esc(a.instructions)+'</span></td><td>'+esc(groupLabel(a.group_id))+'</td><td>'+esc(a.assignment_type)+'</td><td>'+esc(a.due_at?fmtDate(a.due_at):'—')+'</td><td><button class="action danger" type="button" data-delete-dassignment="'+esc(a.id)+'">Delete</button></td></tr>').join('')||'<tr><td colspan="5" class="muted">No assignments yet.</td></tr>';
  }
  async function loadDiscipleshipSubmissions() {
    const {data,error}=await sb.from('discipleship_assignment_submissions').select('id,assignment_id,user_id,answer,submitted_at,reviewed_at,leader_feedback').order('submitted_at',{ascending:false}).limit(500);
    if(error) return say($('#admin-msg'),'Could not load assignment submissions: '+error.message,'bad');
    const rows=data||[], ids=[...new Set(rows.map(r=>r.user_id))];
    if(ids.length){const {data:profiles}=await sb.from('members').select('user_id,full_name,email').in('user_id',ids);(profiles||[]).forEach(p=>{discipleshipNames[p.user_id]=p.full_name||p.email||'Member';});}
    $('#discipleship-submissions-body').innerHTML=rows.map(r=>{const a=discipleshipAssignments.find(x=>x.id===r.assignment_id);return '<tr><td>'+esc(fmtDate(r.submitted_at))+'</td><td>'+esc(a?a.title:'Assignment')+'</td><td>'+esc(discipleshipNames[r.user_id]||'Member')+'</td><td style="white-space:pre-wrap;min-width:220px">'+esc(r.answer)+'</td><td><textarea id="dfeedback-'+esc(r.id)+'" maxlength="4000" placeholder="Write feedback">'+esc(r.leader_feedback||'')+'</textarea><button class="action" type="button" data-review-dsubmission="'+esc(r.id)+'">Save feedback</button><br><span class="muted">'+(r.reviewed_at?'Reviewed '+esc(fmtDate(r.reviewed_at)):'Not reviewed')+'</span></td></tr>';}).join('')||'<tr><td colspan="5" class="muted">No assignment submissions yet.</td></tr>';
  }
  async function loadDiscipleshipCheckins() {
    const {data,error}=await sb.from('discipleship_devotion_checkins').select('id,group_id,user_id,devotion_date,scripture_ref,reflection,question_answer,checked_in_at').order('checked_in_at',{ascending:false}).limit(500);
    if(error) return say($('#admin-msg'),'Could not load devotion check-ins: '+error.message,'bad');
    const rows=data||[],ids=[...new Set(rows.map(r=>r.user_id))];
    if(ids.length){const {data:profiles}=await sb.from('members').select('user_id,full_name,email').in('user_id',ids);(profiles||[]).forEach(p=>{discipleshipNames[p.user_id]=p.full_name||p.email||'Member';});}
    $('#discipleship-checkins-body').innerHTML=rows.map(r=>'<tr><td>'+esc(r.devotion_date||'')+'</td><td>'+esc(groupLabel(r.group_id))+'</td><td>'+esc(discipleshipNames[r.user_id]||'Member')+'</td><td>'+esc(r.scripture_ref||'')+'</td><td style="white-space:pre-wrap">'+esc(r.reflection||'')+'</td><td style="white-space:pre-wrap">'+esc(r.question_answer||'')+'</td></tr>').join('')||'<tr><td colspan="6" class="muted">No devotion check-ins yet.</td></tr>';
  }
  function showDiscipleshipView(name) {
    document.querySelectorAll('[data-discipleship-panel]').forEach(p=>p.hidden=p.dataset.discipleshipPanel!==name);
  }
  $('#discipleship-group-form').addEventListener('submit',async function(e){
    e.preventDefault();const f=e.currentTarget;const {data:sessionData}=await sb.auth.getSession();const user=sessionData.session.user;
    const row={leader_id:user.id,name:f.elements.name.value.trim(),group_type:f.elements.group_type.value,description:f.elements.description.value.trim(),is_open:f.elements.is_open.checked};
    const {error}=await sb.from('discipleship_groups').insert(row);if(error)return say($('#discipleship-group-msg'),'Create failed: '+error.message,'bad');
    f.reset();f.elements.is_open.checked=true;say($('#discipleship-group-msg'),'Group created.','good');await loadDiscipleshipGroups();await loadDiscipleshipActivities();await loadDiscipleshipAssignments();
  });
  $('#discipleship-activity-form').addEventListener('submit',async function(e){
    e.preventDefault();const f=e.currentTarget;const {data:s}=await sb.auth.getSession();const {error}=await sb.from('discipleship_activities').insert({group_id:f.elements.group_id.value,leader_id:s.session.user.id,title:f.elements.title.value.trim(),activity_at:new Date(f.elements.activity_at.value).toISOString(),details:f.elements.details.value.trim()});
    if(error)return say($('#discipleship-activity-msg'),'Publish failed: '+error.message,'bad');f.reset();await loadDiscipleshipActivities();say($('#discipleship-activity-msg'),'Activity published.','good');
  });
  $('#discipleship-assignment-form').addEventListener('submit',async function(e){
    e.preventDefault();const f=e.currentTarget;const {data:s}=await sb.auth.getSession();const due=f.elements.due_at.value;
    const {error}=await sb.from('discipleship_assignments').insert({group_id:f.elements.group_id.value,leader_id:s.session.user.id,title:f.elements.title.value.trim(),assignment_type:f.elements.assignment_type.value,instructions:f.elements.instructions.value.trim(),due_at:due?new Date(due).toISOString():null});
    if(error)return say($('#discipleship-assignment-msg'),'Publish failed: '+error.message,'bad');f.reset();await loadDiscipleshipAssignments();say($('#discipleship-assignment-msg'),'Assignment published.','good');
  });
  document.querySelectorAll('[data-discipleship-view]').forEach(b=>b.addEventListener('click',()=>showDiscipleshipView(b.dataset.discipleshipView)));
  document.addEventListener('click',async function(e){
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.dmemberId){const {error}=await sb.from('discipleship_group_members').update({status:b.dataset.dmemberStatus,updated_at:new Date().toISOString()}).eq('id',b.dataset.dmemberId);if(error)return say($('#admin-msg'),'Membership update failed: '+error.message,'bad');await loadDiscipleshipMembers();await loadDiscipleshipGroups();return;}
    if(b.dataset.toggleDgroup){const g=discipleshipGroups.find(x=>x.id===b.dataset.toggleDgroup);if(!g)return;const {error}=await sb.from('discipleship_groups').update({is_open:!g.is_open}).eq('id',g.id);if(error)return say($('#admin-msg'),'Group update failed: '+error.message,'bad');return loadDiscipleshipGroups();}
    if(b.dataset.deleteDgroup){if(!confirm('Delete this group and its linked activities, assignments, membership and check-ins?'))return;const {error}=await sb.from('discipleship_groups').delete().eq('id',b.dataset.deleteDgroup);if(error)return say($('#admin-msg'),'Group delete failed: '+error.message,'bad');await loadDiscipleship();return;}
    if(b.dataset.deleteDactivity){if(!confirm('Delete this activity?'))return;const {error}=await sb.from('discipleship_activities').delete().eq('id',b.dataset.deleteDactivity);if(error)return say($('#admin-msg'),'Delete failed: '+error.message,'bad');return loadDiscipleshipActivities();}
    if(b.dataset.deleteDassignment){if(!confirm('Delete this assignment and its submissions?'))return;const {error}=await sb.from('discipleship_assignments').delete().eq('id',b.dataset.deleteDassignment);if(error)return say($('#admin-msg'),'Delete failed: '+error.message,'bad');await loadDiscipleshipAssignments();return loadDiscipleshipSubmissions();}
    if(b.dataset.reviewDsubmission){const field=$('#dfeedback-'+b.dataset.reviewDsubmission);const {error}=await sb.from('discipleship_assignment_submissions').update({leader_feedback:field.value.trim(),reviewed_at:new Date().toISOString()}).eq('id',b.dataset.reviewDsubmission);if(error)return say($('#admin-msg'),'Could not save feedback: '+error.message,'bad');say($('#admin-msg'),'Submission feedback saved.','good');return loadDiscipleshipSubmissions();}
  });

  // ----- Admin overview -----
  const peso = function (n) { return Number(n || 0).toLocaleString('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 }); };
  async function loadOverview() {
    const set = function (id, value) { const el = $('#' + id); if (el) el.textContent = value; };
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    const year = Number(parts.find(p => p.type === 'year').value);
    const month = Number(parts.find(p => p.type === 'month').value);
    const monthStartIso = new Date(Date.UTC(year, month - 1, 1) - 8 * 60 * 60 * 1000).toISOString();
    const [members, newMembers, prayersCount, unread, giving, donationRows, recentMembers, recentPrayers, recentMessages, recentGiving] = await Promise.all([
      sb.from('members').select('id', { count: 'exact', head: true }),
      sb.from('members').select('id', { count: 'exact', head: true }).gte('created_at', monthStartIso),
      sb.from('prayer_requests').select('id', { count: 'exact', head: true }),
      sb.from('messages').select('id', { count: 'exact', head: true }).neq('sender_role', 'facilitator').eq('is_read', false),
      sb.from('donation_submissions').select('id', { count: 'exact', head: true }),
      sb.from('donation_submissions').select('amount,status').limit(10000),
      sb.from('members').select('full_name,created_at').order('created_at', { ascending: false }).limit(4),
      sb.from('prayer_requests').select('name,created_at').order('created_at', { ascending: false }).limit(4),
      sb.from('messages').select('sender_role,created_at').order('created_at', { ascending: false }).limit(4),
      sb.from('donation_submissions').select('donor_name,amount,status,created_at').order('created_at', { ascending: false }).limit(4)
    ]);
    const errors = [members,newMembers,prayersCount,unread,giving,donationRows,recentMembers,recentPrayers,recentMessages,recentGiving].filter(r => r.error);
    if (errors.length) console.error('Overview query error:', errors.map(r => r.error));
    set('ov-members', members.count == null ? '—' : members.count.toLocaleString());
    set('ov-new-members', newMembers.count == null ? '—' : newMembers.count.toLocaleString());
    set('ov-prayers', prayersCount.count == null ? '—' : prayersCount.count.toLocaleString());
    set('ov-unread', unread.count == null ? '—' : unread.count.toLocaleString());
    set('ov-giving-count', giving.count == null ? '—' : giving.count.toLocaleString());
    const rows = donationRows.data || [];
    const verified = rows.filter(d => d.status === 'confirmed').reduce((sum,d) => sum + Number(d.amount || 0),0);
    const pending = rows.filter(d => d.status !== 'confirmed').reduce((sum,d) => sum + Number(d.amount || 0),0);
    set('ov-verified', donationRows.error ? '—' : peso(verified));
    set('ov-pending', donationRows.error ? '—' : peso(pending));
    const activity = [];
    (recentMembers.data || []).forEach(x => activity.push({at:x.created_at,label:'New member registered: ' + (x.full_name || 'Member')}));
    (recentPrayers.data || []).forEach(x => activity.push({at:x.created_at,label:'Prayer request received from ' + (x.name || 'Anonymous')}));
    (recentMessages.data || []).forEach(x => activity.push({at:x.created_at,label:x.sender_role === 'facilitator' ? 'Facilitator reply sent' : 'New member message received'}));
    (recentGiving.data || []).forEach(x => activity.push({at:x.created_at,label:'Giving submission: ' + peso(x.amount) + ' • ' + (x.status || 'submitted') + ' • ' + (x.donor_name || 'Anonymous')}));
    activity.sort((a,b) => new Date(b.at) - new Date(a.at));
    $('#ov-activity').innerHTML = activity.slice(0,10).map(x => '<div class="activity-item"><span>' + esc(x.label) + '</span><time>' + esc(fmtDate(x.at)) + '</time></div>').join('') || '<p class="muted">No recent activity to show.</p>';
    set('ov-updated', 'Last refreshed: ' + fmtDate(new Date().toISOString()) + (donationRows.error ? ' • Giving totals unavailable.' : rows.length >= 10000 ? ' • Giving totals are based on the latest 10,000 submissions.' : errors.length ? ' • Some figures could not be loaded; check database permissions.' : ''));
  }
  $('#refresh-overview').addEventListener('click', loadOverview);

  // ----- Community post moderation -----
  async function loadCommunityPosts() {
    const body = $('#community-post-body');
    if (!body) return;
    const { data, error } = await sb.from('community_posts')
      .select('id,user_id,post_type,body,status,created_at')
      .eq('status', 'pending').order('created_at', { ascending: true }).limit(300);
    if (error) {
      body.innerHTML = '<tr><td colspan="5" class="muted">Could not load community submissions: ' + esc(error.message) + '</td></tr>';
      return;
    }
    const posts = data || [];
    $('#community-post-count').textContent = '(' + posts.length + ' awaiting review)';
    const ids = Array.from(new Set(posts.map(p => p.user_id)));
    let profiles = [];
    if (ids.length) {
      const result = await sb.from('member_profiles').select('user_id,display_name').in('user_id', ids);
      if (result.error) console.error('Could not load community author names:', result.error);
      profiles = result.data || [];
    }
    const names = new Map(profiles.map(p => [p.user_id, p.display_name || 'JRM Member']));
    body.innerHTML = posts.map(p => '<tr><td>' + esc(fmtDate(p.created_at)) + '</td>' +
      '<td>' + esc(names.get(p.user_id) || 'JRM Member') + '</td><td>' + esc(p.post_type) + '</td>' +
      '<td style="white-space:pre-wrap;min-width:220px;overflow-wrap:anywhere">' + esc(p.body) + '</td>' +
      '<td><div class="inline"><button class="action" type="button" data-approve-community="' + esc(p.id) + '">Approve</button>' +
      '<button class="action danger" type="button" data-reject-community="' + esc(p.id) + '">Decline</button></div></td></tr>'
    ).join('') || '<tr><td colspan="5" class="muted">No community posts are waiting for review.</td></tr>';
  }

  // ----- Prayer requests -----
  async function loadPrayers() {
    const { data, error } = await sb.from('prayer_requests')
      .select('id,name,request,created_at').order('created_at', { ascending: false }).limit(500);
    if (error) return say($('#admin-msg'), 'Could not load prayer requests: ' + error.message, 'bad');
    prayers = data || [];
    $('#prayer-count').textContent = '(' + prayers.length + ')';
    $('#prayer-body').innerHTML = prayers.map(function (p) {
      return '<tr><td>' + esc(fmtDate(p.created_at)) + '</td><td>' + esc(p.name || 'Anonymous') + '</td>' +
        '<td>' + esc(p.request) + '</td>' +
        '<td><button class="action danger" type="button" data-del-prayer="' + esc(p.id) + '">Delete</button></td></tr>';
    }).join('') || '<tr><td colspan="4" class="muted">No prayer requests yet.</td></tr>';
  }

  // ----- Event sign-ups -----
  async function loadSignups() {
    const { data, error } = await sb.from('event_signups')
      .select('id,event_slug,full_name,contact,attendees,created_at').order('created_at', { ascending: false }).limit(1000);
    if (error) return say($('#admin-msg'), 'Could not load sign-ups: ' + error.message, 'bad');
    signups = data || [];
    const total = signups.reduce(function (n, s) { return n + (s.attendees || 0); }, 0);
    $('#signup-count').textContent = '(' + signups.length + ' sign-ups, ' + total + ' attendees)';
    $('#signup-body').innerHTML = signups.map(function (s) {
      return '<tr><td>' + esc(fmtDate(s.created_at)) + '</td><td>' + esc(s.full_name) + '</td>' +
        '<td>' + esc(s.contact) + '</td><td>' + esc(s.attendees) + '</td><td>' + esc(s.event_slug) + '</td>' +
        '<td><button class="action danger" type="button" data-del-signup="' + esc(s.id) + '">Delete</button></td></tr>';
    }).join('') || '<tr><td colspan="6" class="muted">No sign-ups yet.</td></tr>';
  }

  // ----- Members (visitor accounts) -----
  async function loadMembers() {
    const { data, error } = await sb.from('members')
      .select('id,full_name,address,email,phone,outreach,created_at')
      .order('created_at', { ascending: false }).limit(1000);
    if (error) return say($('#admin-msg'), 'Could not load members: ' + error.message, 'bad');
    const members = data || [];
    $('#member-count').textContent = '(' + members.length + ')';
    $('#member-body').innerHTML = members.map(function (m) {
      return '<tr><td>' + esc(fmtDate(m.created_at)) + '</td><td>' + esc(m.full_name) + '</td>' +
        '<td>' + esc(m.address) + '</td><td>' + esc(m.email) + '</td><td>' + esc(m.phone) + '</td>' +
        '<td>' + esc(m.outreach || '') + '</td>' +
        '<td><button class="action danger" type="button" data-del-member="' + esc(m.id) + '">Remove</button></td></tr>';
    }).join('') || '<tr><td colspan="7" class="muted">No members yet.</td></tr>';
  }

  // ----- Member messages -----
  async function loadMessages() {
    const { data: msgs, error } = await sb.from('messages')
      .select('id,user_id,body,sender_role,is_read,created_at,attachment_path,attachment_type,attachment_name').order('created_at', { ascending: false }).limit(500);
    if (error) return say($('#admin-msg'), 'Could not load messages: ' + error.message, 'bad');
    const list = msgs || [];
    const ids = Array.from(new Set(list.map(function (m) { return m.user_id; })));
    const who = {};
    if (ids.length) {
      const { data: mem } = await sb.from('members').select('user_id,full_name,email,phone').in('user_id', ids);
      (mem || []).forEach(function (m) { who[m.user_id] = m; });
    }
    const unread = list.filter(function (m) { return m.sender_role !== 'facilitator' && !m.is_read; }).length;
    $('#message-count').textContent = '(' + list.length + ' messages, ' + unread + ' awaiting review)';
    $('#message-body').innerHTML = list.map(function (m) {
      const w = who[m.user_id] || {};
      const facilitator = m.sender_role === 'facilitator';
      return '<tr' + (!facilitator && !m.is_read ? ' style="background:#fff7d6"' : '') + '>' +
        '<td>' + esc(fmtDate(m.created_at)) + '</td>' +
        '<td>' + esc(w.full_name || 'Member') + '<br><span class="muted">' + esc(w.email || '') + '<br>' + esc(w.phone || '') + '</span></td>' +
        '<td style="white-space:pre-wrap">' + esc(m.body) + '</td>' +
        '<td><span class="role-pill' + (facilitator ? ' facilitator' : '') + '">' + (facilitator ? 'Facilitator' : 'Member') + '</span></td>' +
        '<td class="inline">' +
        '<button class="action" type="button" data-open-chat="' + esc(m.user_id) + '">Open Chat / Reply</button>' +
        (!facilitator && !m.is_read ? '<button class="action ghost" type="button" data-read-message="' + esc(m.id) + '">Mark read</button>' : '') +
        '</td></tr>';
    }).join('') || '<tr><td colspan="5" class="muted">No member messages yet.</td></tr>';
  }

  const CHAT_BUCKET = 'jrm-chat-attachments';
  async function loadConversation(userId) {
    activeChatUserId = userId;
    const panel = $('#facilitator-chat');
    panel.hidden = false;
    const { data: members } = await sb.from('members').select('full_name,email').eq('user_id', userId).limit(1);
    const member = members && members[0] ? members[0] : {};
    $('#facilitator-chat-title').textContent = 'Conversation with ' + (member.full_name || member.email || 'Member');
    const thread = $('#facilitator-chat-thread');
    const { data, error } = await sb.from('messages').select('id,user_id,body,sender_role,is_read,created_at')
      .eq('user_id', userId).order('created_at', { ascending: true }).limit(300);
    if (error) {
      thread.textContent = 'Could not load this conversation: ' + error.message;
      return;
    }
    const signed = await Promise.all((data || []).map(async function (m) { const result = m.attachment_path ? await sb.storage.from(CHAT_BUCKET).createSignedUrl(m.attachment_path, 3600) : null; return result && result.data ? result.data.signedUrl : ''; }));
    thread.innerHTML = (data || []).map(function (m, i) {
      const facilitator = m.sender_role === 'facilitator';
      return '<div class="facilitator-bubble' + (facilitator ? ' facilitator' : '') + '">' +
        '<strong>' + (facilitator ? 'Authorized Ministry Facilitator' : esc(member.full_name || 'Member')) + '</strong>' +
        '<span>' + esc(m.body).replace(/\n/g, '<br>') + '</span>' + (m.attachment_path && signed[i] ? (String(m.attachment_type || '').startsWith('image/') ? '<p><a href="' + esc(signed[i]) + '" target="_blank" rel="noopener"><img src="' + esc(signed[i]) + '" alt="' + esc(m.attachment_name || 'Photo') + '"></a></p>' : String(m.attachment_type || '').startsWith('video/') ? '<video controls playsinline preload="metadata" src="' + esc(signed[i]) + '"></video>' : '<p><a href="' + esc(signed[i]) + '" target="_blank" rel="noopener">' + esc(m.attachment_name || 'Attachment') + '</a></p>') : '') +
        '<time>' + esc(fmtDate(m.created_at)) + '</time></div>';
    }).join('') || '<p class="muted">No messages in this conversation yet.</p>';
    thread.scrollTop = thread.scrollHeight;
    const unreadIds = (data || []).filter(function (m) { return m.sender_role !== 'facilitator' && !m.is_read; }).map(function (m) { return m.id; });
    if (unreadIds.length) {
      await sb.from('messages').update({ is_read: true }).in('id', unreadIds);
      loadMessages();
    }
  }

  function closeConversation() {
    activeChatUserId = null;
    $('#facilitator-chat').hidden = true;
  }
  // ----- Giving submissions -----
  async function loadDonations() {
    const { data, error } = await sb.from('donation_submissions')
      .select('id,created_at,donor_name,donor_email,amount,giving_purpose,outreach_destination,payment_method,receipt_reference,status')
      .order('created_at', { ascending: false }).limit(500);
    if (error) return say($('#admin-msg'), 'Could not load giving submissions: ' + error.message, 'bad');
    donations = data || [];
    $('#donation-count').textContent = '(' + donations.length + ')';
    $('#donation-body').innerHTML = donations.map(function (d) {
      return '<tr><td>' + esc(fmtDate(d.created_at)) + '</td><td>' + esc(d.donor_name || 'Anonymous / Not provided') +
        '<br><span class="muted">' + esc(d.donor_email || '') + '</span></td><td>₱' + esc(Number(d.amount).toLocaleString('en-PH', {minimumFractionDigits:2})) +
        '</td><td>' + esc(d.giving_purpose || 'General Offering') + '</td><td>' + esc(d.outreach_destination || 'General JRM Ministry') + '</td><td>' + (d.payment_method === 'bdo' ? 'BDO' : 'InstaPay QR') + '</td><td>' + esc(d.receipt_reference || '—') +
        '</td><td><span class="role-pill">' + esc(d.status) + '</span> ' +
        (d.status !== 'confirmed' ? '<button class="action" type="button" data-confirm-donation="' + esc(d.id) + '">Mark verified</button>' : '') +
        '</td></tr>';
    }).join('') || '<tr><td colspan="8" class="muted">No giving submissions yet.</td></tr>';
  }


  async function loadStoreOrders() {
    const { data, error } = await sb.from('store_orders').select('*').order('created_at', {ascending:false}).limit(500);
    if (error) return say($('#admin-msg'), 'Could not load store orders: ' + error.message, 'bad');
    const rows = data || [];
    $('#store-order-count').textContent = '(' + rows.length + ')';
    $('#store-order-body').innerHTML = rows.map(function(o) {
      const variant = o.product_key === 'anniversary_tshirt' ? esc(o.fit || '') + ' / ' + esc(o.size || '') : '—';
      const statusOptions = ['submitted','confirmed','processing','fulfilled','cancelled'].map(function(s){return '<option value="'+s+'" '+(o.status===s?'selected':'')+'>'+s+'</option>';}).join('');
      return '<tr><td>'+esc(fmtDate(o.created_at))+'</td><td><strong>'+esc(o.product_name)+'</strong><br><span class="muted">'+esc(o.id)+'</span></td><td>'+esc(String(o.quantity))+'<br>'+variant+'</td><td>'+esc(o.buyer_name)+'<br><span class="muted">'+esc(o.buyer_phone)+'<br>'+esc(o.buyer_email||'')+'</span></td><td>'+esc(o.shipping_address)+'</td><td>₱'+esc(Number(o.total_amount).toLocaleString('en-PH',{minimumFractionDigits:2}))+'</td><td>'+ (o.payment_method==='bdo'?'BDO':'InstaPay QR')+'<br>'+esc(o.receipt_reference||'No reference')+'</td><td><select data-store-status="'+esc(o.id)+'">'+statusOptions+'</select><button class="action" type="button" data-save-store-status="'+esc(o.id)+'">Save</button></td></tr>';
    }).join('') || '<tr><td colspan="8" class="muted">No store orders yet.</td></tr>';
  }

  // ----- Devotions -----
  async function loadDevotions() {
    const { data, error } = await sb.from('devotions').select('*').order('id', { ascending: true });
    if (error) return say($('#devotion-msg'), 'Could not load devotions: ' + error.message, 'bad');
    devotions = data || [];
    $('#devotion-count').textContent = '(' + devotions.length + ')';
    $('#devotion-body').innerHTML = devotions.map(function (d) {
      return '<tr><td>' + esc(d.title) + '</td><td>' + esc(d.verse_ref) + '</td>' +
        '<td>' + (d.published ? 'Yes' : 'No') + '</td>' +
        '<td class="inline"><button class="action ghost" type="button" data-edit-devotion="' + esc(d.id) + '">Edit</button> ' +
        '<button class="action danger" type="button" data-del-devotion="' + esc(d.id) + '">Delete</button></td></tr>';
    }).join('') || '<tr><td colspan="4" class="muted">No devotions yet.</td></tr>';
  }

  function fillDevotionForm(d) {
    const f = $('#devotion-form');
    f.reset();
    f.elements.id.value = d ? d.id : '';
    ['title', 'verse_ref', 'verse_text', 'body_1', 'body_2', 'prayer'].forEach(function (k) {
      f.elements[k].value = d ? d[k] : '';
    });
    f.elements.published.checked = d ? !!d.published : true;
    say($('#devotion-msg'), d ? 'Editing: ' + d.title : 'New devotion', '');
  }

  // ----- Events -----
  document.addEventListener('click', async function (e) {
    const t = e.target.closest('button');
    if (!t) return;
    const msg = $('#admin-msg');

    if (t.dataset.tab) {
      document.querySelectorAll('[data-tab]').forEach(function (b) {
        b.setAttribute('aria-selected', String(b === t));
      });
      document.querySelectorAll('[data-panel]').forEach(function (p) {
        p.hidden = p.dataset.panel !== t.dataset.tab;
      });
      applyAdminSearch();
      if (t.dataset.tab === 'store') loadStoreOrders();
      if (t.dataset.tab === 'discipleship') { showDiscipleshipView('groups'); loadDiscipleship(); }
      return;
    }

    if (t.dataset.approveCommunity || t.dataset.rejectCommunity) {
      const id = t.dataset.approveCommunity || t.dataset.rejectCommunity;
      const nextStatus = t.dataset.approveCommunity ? 'published' : 'removed';
      const action = nextStatus === 'published' ? 'approve and publish' : 'decline';
      if (!confirm('Are you sure you want to ' + action + ' this community post?')) return;
      const { error } = await sb.from('community_posts').update({ status: nextStatus, moderation_note: null }).eq('id', id).eq('status', 'pending');
      if (error) return say(msg, 'Could not update community post: ' + error.message, 'bad');
      say(msg, nextStatus === 'published' ? 'Community post approved and published.' : 'Community post declined.', 'good');
      return loadCommunityPosts();
    }

    if (t.dataset.delPrayer || t.dataset.delSignup) {
      const isPrayer = !!t.dataset.delPrayer;
      if (!confirm(isPrayer ? 'Delete this prayer request?' : 'Delete this sign-up?')) return;
      const table = isPrayer ? 'prayer_requests' : 'event_signups';
      const id = isPrayer ? t.dataset.delPrayer : t.dataset.delSignup;
      const { error } = await sb.from(table).delete().eq('id', id);
      if (error) return say(msg, 'Delete failed: ' + error.message, 'bad');
      say(msg, 'Deleted.', 'good');
      return isPrayer ? loadPrayers() : loadSignups();
    }

    if (t.dataset.saveStoreStatus) {
      const select = document.querySelector('[data-store-status="' + t.dataset.saveStoreStatus + '"]');
      if (!select) return;
      const { error } = await sb.from('store_orders').update({status:select.value}).eq('id',t.dataset.saveStoreStatus);
      if (error) return say(msg,'Could not update order: '+error.message,'bad');
      say(msg,'Store order status updated.','good');
      return loadStoreOrders();
    }

    if (t.dataset.confirmDonation) {
      if (!confirm('Confirm that this payment has been independently verified in the bank or wallet?')) return;
      const { error } = await sb.from('donation_submissions').update({ status: 'confirmed' }).eq('id', t.dataset.confirmDonation);
      if (error) return say(msg, 'Could not update giving status: ' + error.message, 'bad');
      say(msg, 'Giving submission marked verified.', 'good');
      return loadDonations();
    }

    if (t.dataset.openChat) {
      await loadConversation(t.dataset.openChat);
      return;
    }

    if (t.id === 'close-facilitator-chat') {
      closeConversation();
      return;
    }

    if (t.dataset.readMessage) {
      const { error } = await sb.from('messages').update({ is_read: true }).eq('id', t.dataset.readMessage);
      if (error) return say(msg, 'Could not mark as read: ' + error.message, 'bad');
      return loadMessages();
    }

    if (t.dataset.delMessage) {
      if (!confirm('Delete this message?')) return;
      const { error } = await sb.from('messages').delete().eq('id', t.dataset.delMessage);
      if (error) return say(msg, 'Delete failed: ' + error.message, 'bad');
      say(msg, 'Deleted.', 'good');
      return loadMessages();
    }

    if (t.dataset.delMember) {
      if (!confirm('Remove this member record? The person can still sign in, but their details are deleted here.')) return;
      const { error } = await sb.from('members').delete().eq('id', t.dataset.delMember);
      if (error) return say(msg, 'Remove failed: ' + error.message, 'bad');
      say(msg, 'Removed.', 'good');
      return loadMembers();
    }

    if (t.dataset.editDevotion) {
      const d = devotions.find(function (x) { return String(x.id) === t.dataset.editDevotion; });
      fillDevotionForm(d);
      return;
    }

    if (t.dataset.delDevotion) {
      if (!confirm('Delete this devotion? This cannot be undone.')) return;
      const { error } = await sb.from('devotions').delete().eq('id', t.dataset.delDevotion);
      if (error) return say($('#devotion-msg'), 'Delete failed: ' + error.message, 'bad');
      fillDevotionForm(null);
      say($('#devotion-msg'), 'Devotion deleted.', 'good');
      return loadDevotions();
    }

    if (t.id === 'devotion-reset') return fillDevotionForm(null);
  });

  $('#devotion-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const f = e.currentTarget;
    const msgEl = $('#devotion-msg');
    const row = {
      title: f.elements.title.value.trim(),
      verse_ref: f.elements.verse_ref.value.trim(),
      verse_text: f.elements.verse_text.value.trim(),
      body_1: f.elements.body_1.value.trim(),
      body_2: f.elements.body_2.value.trim(),
      prayer: f.elements.prayer.value.trim(),
      published: f.elements.published.checked
    };
    const id = f.elements.id.value;
    const result = id
      ? await sb.from('devotions').update(row).eq('id', id)
      : await sb.from('devotions').insert(row);
    if (result.error) return say(msgEl, 'Save failed: ' + result.error.message, 'bad');
    say(msgEl, 'Saved. The website shows the change within a few minutes.', 'good');
    fillDevotionForm(null);
    loadDevotions();
  });

  $('#facilitator-reply-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!activeChatUserId) return;
    const field = $('#facilitator-reply-body');
    const body = field.value.trim();
    const fileField = $('#facilitator-reply-file');
    const file = fileField && fileField.files ? fileField.files[0] : null;
    if (body.length > 2000 || (!body && !file)) return say($('#admin-msg'), 'Write a message or attach a file.', 'bad');
    const allowed = ['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','application/pdf','text/plain','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-powerpoint','application/vnd.openxmlformats-officedocument.presentationml.presentation'];
    if (file && (allowed.indexOf(file.type) < 0 || file.size > 50 * 1024 * 1024)) return say($('#admin-msg'), 'Choose an image, video, PDF or Office document up to 50 MB.', 'bad');
    const btn = e.currentTarget.querySelector('button[type="submit"]');
    btn.disabled = true;
    let attachment = {};
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100);
      const path = activeChatUserId + '/' + Date.now() + '-' + safeName;
      const upload = await sb.storage.from(CHAT_BUCKET).upload(path, file, { upsert: false, contentType: file.type });
      if (upload.error) { btn.disabled = false; return say($('#admin-msg'), 'Attachment upload failed: ' + upload.error.message, 'bad'); }
      attachment = { attachment_path: path, attachment_type: file.type, attachment_name: file.name };
    }
    const { error } = await sb.from('messages').insert({ user_id: activeChatUserId, body: body, sender_role: 'facilitator', is_read: true, ...attachment });
    btn.disabled = false;
    if (error) return say($('#admin-msg'), 'Reply failed: ' + error.message, 'bad');
    field.value = '';
    if (fileField) fileField.value = '';
    say($('#admin-msg'), 'Reply sent to the member.', 'good');
    await loadConversation(activeChatUserId);
    await loadMessages();
  });

  $('#login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    const f = e.currentTarget;
    const msgEl = $('#login-msg');
    say(msgEl, 'Signing in…', '');
    const { error } = await sb.auth.signInWithPassword({
      email: f.elements.email.value.trim(),
      password: f.elements.password.value
    });
    if (error) return say(msgEl, 'Sign-in failed. Check the email and password.', 'bad');
    if (!(await isAdmin())) {
      await sb.auth.signOut();
      return say(msgEl, 'This account is not an administrator.', 'bad');
    }
    f.reset();
    say(msgEl, '', '');
    showApp();
  });

  signOutBtn.addEventListener('click', async function () {
    if (adminChatChannel) {
      sb.removeChannel(adminChatChannel);
      adminChatChannel = null;
    }
    await sb.auth.signOut();
    showLogin();
  });

  sb.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') showLogin();
  });

  // Start: restore an existing admin session, otherwise show the login form.
  isAdmin().then(function (ok) { ok ? showApp() : showLogin(); });
})();
