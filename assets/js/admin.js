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
    await Promise.all([loadPrayers(), loadSignups(), loadMembers(), loadMessages(), loadDevotions()]);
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
      .select('id,user_id,body,is_read,created_at').order('created_at', { ascending: false }).limit(500);
    if (error) return say($('#admin-msg'), 'Could not load messages: ' + error.message, 'bad');
    const list = msgs || [];
    const ids = Array.from(new Set(list.map(function (m) { return m.user_id; })));
    const who = {};
    if (ids.length) {
      const { data: mem } = await sb.from('members').select('user_id,full_name,email,phone').in('user_id', ids);
      (mem || []).forEach(function (m) { who[m.user_id] = m; });
    }
    const unread = list.filter(function (m) { return !m.is_read; }).length;
    $('#message-count').textContent = '(' + list.length + ' total, ' + unread + ' unread)';
    $('#message-body').innerHTML = list.map(function (m) {
      const w = who[m.user_id] || {};
      return '<tr' + (m.is_read ? '' : ' style="background:#fff7d6"') + '>' +
        '<td>' + esc(fmtDate(m.created_at)) + '</td>' +
        '<td>' + esc(w.full_name || 'Member') + '<br><span class="muted">' + esc(w.email || '') + '<br>' + esc(w.phone || '') + '</span></td>' +
        '<td style="white-space:pre-wrap">' + esc(m.body) + '</td>' +
        '<td class="inline">' +
        (m.is_read ? '' : '<button class="action ghost" type="button" data-read-message="' + esc(m.id) + '">Mark read</button> ') +
        '<button class="action danger" type="button" data-del-message="' + esc(m.id) + '">Delete</button></td></tr>';
    }).join('') || '<tr><td colspan="4" class="muted">No messages yet.</td></tr>';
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
      return;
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
    await sb.auth.signOut();
    showLogin();
  });

  sb.auth.onAuthStateChange(function (event) {
    if (event === 'SIGNED_OUT') showLogin();
  });

  // Start: restore an existing admin session, otherwise show the login form.
  isAdmin().then(function (ok) { ok ? showApp() : showLogin(); });
})();
