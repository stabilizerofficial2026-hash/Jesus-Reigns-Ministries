/* JRM private devotional journal and church reminders.
 * All records are scoped by auth.uid() through Supabase RLS.
 */
(function () {
  'use strict';
  const cfg = window.JRM_CONFIG;
  if (!cfg || !window.supabase) return;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
  const $ = id => document.getElementById(id);
  const signin = $('journal-signin');
  const app = $('journal-app');
  if (!signin || !app) return;
  const noteForm = $('journal-note-form');
  const reminderForm = $('journal-reminder-form');
  let session = null;
  let notes = [];
  let reminders = [];
  let reminderTimer = null;
  const sentKey = 'jrm-reminder-notifications-sent';

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function localDate() {
    return new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  }
  function setStatus(id, message, kind) {
    const el = $(id);
    el.textContent = message;
    el.className = 'form-status' + (kind ? ' ' + kind : '');
  }
  function setSignedIn(userSession) {
    session = userSession;
    signin.hidden = !!session;
    app.hidden = !session;
    if (session) {
      if (!noteForm.elements.note_date.value) noteForm.elements.note_date.value = localDate();
      loadAll();
      startReminderChecks();
    } else {
      notes = [];
      reminders = [];
      if (reminderTimer) clearInterval(reminderTimer);
      $('journal-notes-list').innerHTML = '<p class="journal-empty">Sign in to view your private reflections.</p>';
      $('journal-reminders-list').innerHTML = '<p class="journal-empty">Sign in to view your reminders.</p>';
    }
  }
  async function loadAll() {
    if (!session) return;
    const [n, r] = await Promise.all([
      sb.from('member_devotional_notes').select('*').order('note_date',{ascending:false}).order('created_at',{ascending:false}).limit(100),
      sb.from('member_church_reminders').select('*').order('activity_at',{ascending:true}).limit(100)
    ]);
    if (n.error) setStatus('journal-note-status','Could not load notes. Please refresh.','err');
    else { notes = n.data || []; renderNotes(); }
    if (r.error) setStatus('journal-reminder-status','Could not load reminders. Please refresh.','err');
    else { reminders = r.data || []; renderReminders(); }
  }
  function renderNotes() {
    $('journal-note-count').textContent = notes.length + (notes.length === 1 ? ' entry' : ' entries');
    const host = $('journal-notes-list');
    if (!notes.length) { host.innerHTML = '<p class="journal-empty">No entries yet. Save your first reflection above.</p>'; return; }
    host.innerHTML = notes.map(n => '<article class="journal-entry"><div class="journal-entry-meta"><time>'+escapeHtml(n.note_date)+'</time><span>'+escapeHtml(n.scripture_ref || 'Personal reflection')+'</span></div><h4>'+escapeHtml(n.title)+'</h4>' +
      (n.reflection ? '<p>'+escapeHtml(n.reflection).replace(/\n/g,'<br>')+'</p>' : '') +
      (n.prayer ? '<div class="journal-prayer"><strong>Prayer</strong><p>'+escapeHtml(n.prayer).replace(/\n/g,'<br>')+'</p></div>' : '') +
      '<div class="journal-entry-actions"><button type="button" data-note-edit="'+n.id+'">Edit</button><button type="button" data-note-delete="'+n.id+'">Delete</button></div></article>').join('');
  }
  function renderReminders() {
    const host = $('journal-reminders-list');
    const upcoming = reminders.filter(r => !r.completed);
    $('journal-reminder-count').textContent = upcoming.length + (upcoming.length === 1 ? ' upcoming' : ' upcoming');
    if (!reminders.length) { host.innerHTML = '<p class="journal-empty">No activity reminders yet. Add your next church activity above.</p>'; return; }
    host.innerHTML = reminders.map(r => {
      const d = new Date(r.activity_at);
      const when = d.toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
      return '<article class="journal-reminder'+(r.completed?' is-complete':'')+'"><div><span class="journal-reminder-date">'+escapeHtml(when)+'</span><h4>'+escapeHtml(r.title)+'</h4>' +
        (r.location ? '<p><i class="fa-solid fa-location-dot"></i> '+escapeHtml(r.location)+'</p>' : '') +
        (r.details ? '<p>'+escapeHtml(r.details)+'</p>' : '') +
        '<small>Reminder: '+(r.remind_minutes===0?'at activity time':r.remind_minutes+' minutes before')+'</small></div>' +
        '<div class="journal-entry-actions"><button type="button" data-reminder-toggle="'+r.id+'">'+(r.completed?'Reopen':'Done')+'</button><button type="button" data-reminder-delete="'+r.id+'">Delete</button></div></article>';
    }).join('');
  }

  noteForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!session) return;
    const f = noteForm.elements;
    const row = {
      user_id:session.user.id,
      title:f.title.value.trim(),
      note_date:f.note_date.value || localDate(),
      scripture_ref:f.scripture_ref.value.trim(),
      reflection:f.reflection.value.trim(),
      prayer:f.prayer.value.trim()
    };
    if (!row.title) return setStatus('journal-note-status','Please enter a title.','err');
    const id = f.id.value;
    const result = id
      ? await sb.from('member_devotional_notes').update(row).eq('id',id).select().single()
      : await sb.from('member_devotional_notes').insert(row).select().single();
    if (result.error) return setStatus('journal-note-status','Could not save this entry. Please try again.','err');
    noteForm.reset();
    f.id.value = '';
    f.note_date.value = localDate();
    $('journal-note-save').textContent = 'Save Journal Entry';
    $('journal-note-cancel').hidden = true;
    setStatus('journal-note-status','Your private devotional note has been saved.','ok');
    await loadAll();
  });

  $('journal-note-cancel').addEventListener('click', () => {
    noteForm.reset();
    noteForm.elements.id.value = '';
    noteForm.elements.note_date.value = localDate();
    $('journal-note-save').textContent = 'Save Journal Entry';
    $('journal-note-cancel').hidden = true;
    setStatus('journal-note-status','','');
  });
  $('journal-notes-list').addEventListener('click', async e => {
    const edit = e.target.closest('[data-note-edit]');
    const del = e.target.closest('[data-note-delete]');
    if (edit) {
      const n = notes.find(x => x.id === edit.dataset.noteEdit);
      if (!n) return;
      noteForm.elements.id.value = n.id;
      noteForm.elements.title.value = n.title;
      noteForm.elements.note_date.value = n.note_date;
      noteForm.elements.scripture_ref.value = n.scripture_ref || '';
      noteForm.elements.reflection.value = n.reflection || '';
      noteForm.elements.prayer.value = n.prayer || '';
      $('journal-note-save').textContent = 'Update Journal Entry';
      $('journal-note-cancel').hidden = false;
      noteForm.scrollIntoView({behavior:'smooth',block:'start'});
    }
    if (del && window.confirm('Delete this devotional entry? This cannot be undone.')) {
      const {error} = await sb.from('member_devotional_notes').delete().eq('id',del.dataset.noteDelete);
      if (error) setStatus('journal-note-status','Could not delete this entry.','err');
      else await loadAll();
    }
  });

  reminderForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!session) return;
    const f = reminderForm.elements;
    const local = new Date(f.activity_date.value + 'T' + f.activity_time.value + ':00+08:00');
    if (!f.activity_date.value || !f.activity_time.value || Number.isNaN(local.getTime())) {
      return setStatus('journal-reminder-status','Please choose a valid activity date and time.','err');
    }
    if (local.getTime() < Date.now() - 60000) return setStatus('journal-reminder-status','Please choose a future activity date and time.','err');
    const row = {
      user_id:session.user.id,title:f.title.value.trim(),activity_at:local.toISOString(),
      location:f.location.value.trim(),details:f.details.value.trim(),remind_minutes:Number(f.remind_minutes.value)
    };
    const {error} = await sb.from('member_church_reminders').insert(row);
    if (error) return setStatus('journal-reminder-status','Could not save this reminder. Please try again.','err');
    reminderForm.reset();
    f.remind_minutes.value = '60';
    setStatus('journal-reminder-status','Church activity reminder saved.','ok');
    await loadAll();
  });

  $('journal-reminders-list').addEventListener('click', async e => {
    const toggle = e.target.closest('[data-reminder-toggle]');
    const del = e.target.closest('[data-reminder-delete]');
    if (toggle) {
      const item = reminders.find(x => x.id === toggle.dataset.reminderToggle);
      if (!item) return;
      const {error} = await sb.from('member_church_reminders').update({completed:!item.completed}).eq('id',item.id);
      if (!error) await loadAll();
    }
    if (del && window.confirm('Delete this activity reminder?')) {
      const {error} = await sb.from('member_church_reminders').delete().eq('id',del.dataset.reminderDelete);
      if (!error) await loadAll();
    }
  });

  $('journal-notify-enable').addEventListener('click', async () => {
    if (!('Notification' in window)) return setStatus('journal-reminder-status','This browser does not support notifications.','err');
    const permission = await Notification.requestPermission();
    setStatus('journal-reminder-status',permission === 'granted'?'Notifications enabled on this device. Keep the website open for reminders.':'Notifications were not enabled. You can still see your saved activities here.',permission === 'granted'?'ok':'');
  });

  function sentIds() { try { return JSON.parse(localStorage.getItem(sentKey)||'[]'); } catch (_) { return []; } }
  function startReminderChecks() {
    if (reminderTimer) clearInterval(reminderTimer);
    const check = () => {
      if (!session || !('Notification' in window) || Notification.permission !== 'granted') return;
      const now = Date.now();
      const sent = sentIds();
      reminders.filter(r => !r.completed).forEach(r => {
        const due = new Date(r.activity_at).getTime() - Number(r.remind_minutes)*60000;
        if (due <= now && due > now - 12*60*60*1000 && !sent.includes(r.id)) {
          const notification = new Notification('JRM Activity Reminder', {body:r.title+' • '+new Date(r.activity_at).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'}),tag:'jrm-'+r.id});
          notification.onclick = () => { window.focus(); window.location.hash = '#journal'; notification.close(); };
          sent.push(r.id);
        }
      });
      try { localStorage.setItem(sentKey,JSON.stringify(sent.slice(-300))); } catch (_) {}
    };
    check();
    reminderTimer = setInterval(check,30000);
  }

  sb.auth.getSession().then(({data}) => setSignedIn(data.session || null));
  sb.auth.onAuthStateChange((_event,s) => setSignedIn(s || null));
})();