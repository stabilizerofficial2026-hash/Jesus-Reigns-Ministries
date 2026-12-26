/* Visitor accounts: sign in, sign up, password reset, and Google sign-in.
 * Sign-up details are saved to public.members by a database trigger. Only admins
 * can read them (row-level security), so visitors never see each other's details.
 */
(function () {
  const cfg = window.JRM_CONFIG;
  if (!cfg || !window.supabase) return;
  const sb = window.JRM_SUPABASE || (window.JRM_SUPABASE = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey));

  const modal = document.getElementById('auth-modal');
  if (!modal) return;
  const card = modal.querySelector('.auth-card');
  const form = document.getElementById('account-form');
  const formsWrap = document.getElementById('auth-forms');
  const signedInBox = document.getElementById('auth-signed-in');
  const signedEmail = document.getElementById('auth-email');
  const signOutBtn = document.getElementById('auth-signout');
  const closeBtn = document.getElementById('auth-close');
  const titleEl = document.getElementById('auth-title');
  const subEl = document.getElementById('auth-sub');
  const submit = document.getElementById('auth-submit');
  const status = form.querySelector('.form-status');
  const switchText = document.getElementById('auth-switch-text');
  const toggle = document.getElementById('account-toggle');
  const tabs = document.querySelectorAll('#auth-tabs [data-mode]');
  const googleBtn = document.getElementById('auth-google');
  const forgotBtn = document.getElementById('auth-forgot');
  const openBtns = document.querySelectorAll('[data-auth-open]');
  const PH_PREFIX = '+63';

  let mode = 'signin';
  let session = null;
  let lastFocus = null;

  function show(text, kind) {
    status.textContent = text;
    status.className = 'form-status' + (kind ? ' ' + kind : '');
  }

  function isEmail(v) {
    return v.length >= 5 && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  }

  function setMode(next) {
    mode = next;
    const signup = mode === 'signup';
    card.dataset.mode = mode;
    titleEl.textContent = signup ? 'Create Account' : 'Welcome Back';
    subEl.textContent = signup ? 'Join Jesus Reigns Ministries' : 'Sign in to Jesus Reigns Ministries';
    submit.querySelector('.label').textContent = signup ? 'Register & Join JRM' : 'Sign In to Account';
    switchText.textContent = signup ? 'Already have an account?' : "Don't have an account?";
    toggle.textContent = signup ? 'Sign In' : 'Sign Up';
    form.elements.password.autocomplete = signup ? 'new-password' : 'current-password';
    modal.querySelectorAll('[data-only]').forEach(function (el) {
      el.hidden = el.dataset.only !== mode;
    });
    tabs.forEach(function (t) { t.setAttribute('aria-selected', String(t.dataset.mode === mode)); });
    show('', '');
  }

  function open() {
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('auth-open');
    const first = Array.from(form.querySelectorAll('input')).find(function (i) { return !i.closest('[hidden]'); });
    if (first) first.focus();
  }

  function close() {
    modal.hidden = true;
    document.body.classList.remove('auth-open');
    if (lastFocus) lastFocus.focus();
  }

  let memberChatChannel = null;
  const memberChatThread = document.getElementById('member-chat-thread');
  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function formatChatTime(value) {
    return new Date(value).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'short', timeStyle: 'short' });
  }
  const CHAT_BUCKET = 'jrm-chat-attachments';
  async function loadMemberChat() {
    if (!session || !memberChatThread) return;
    const { data, error } = await sb.from('messages')
      .select('id,user_id,body,sender_role,is_read,created_at,attachment_path,attachment_type,attachment_name')
      .eq('user_id', session.user.id).order('created_at', { ascending: true }).limit(300);
    if (error) {
      memberChatThread.innerHTML = '<p class="jrm-chat-empty">Your conversation could not be loaded. Please refresh and try again.</p>';
      return;
    }
    const rows = data || [];
    const signedUrls = await Promise.all(rows.map(async function (m) {
      if (!m.attachment_path) return '';
      const result = await sb.storage.from(CHAT_BUCKET).createSignedUrl(m.attachment_path, 3600);
      return result.data ? result.data.signedUrl : '';
    }));
    memberChatThread.innerHTML = rows.map(function (m, index) {
      const mine = m.sender_role !== 'facilitator';
      const url = signedUrls[index];
      let attachment = '';
      if (url && String(m.attachment_type || '').startsWith('image/')) attachment = '<p><a href="' + escapeHtml(url) + '" target="_blank" rel="noopener"><img src="' + escapeHtml(url) + '" alt="' + escapeHtml(m.attachment_name || 'Photo attachment') + '" style="max-width:220px;max-height:220px;object-fit:contain;border-radius:8px"></a></p>';
      else if (url && String(m.attachment_type || '').startsWith('video/')) attachment = '<video controls playsinline preload="metadata" src="' + escapeHtml(url) + '" style="max-width:240px;max-height:220px"></video>';
      else if (url) attachment = '<p><a href="' + escapeHtml(url) + '" target="_blank" rel="noopener">' + escapeHtml(m.attachment_name || 'Download attachment') + '</a></p>';
      return '<div class="jrm-chat-bubble' + (mine ? ' mine' : '') + '">' +
        '<strong>' + (mine ? 'You' : 'Authorized Ministry Facilitator') + '</strong>' +
        '<span>' + escapeHtml(m.body).replace(/\n/g, '<br>') + '</span>' + attachment +
        '<time>' + escapeHtml(formatChatTime(m.created_at)) + '</time></div>';
    }).join('') || '<p class="jrm-chat-empty">Welcome. Send a message to start your conversation with the ministry facilitator.</p>';
    memberChatThread.scrollTop = memberChatThread.scrollHeight;
  }
  function refresh(newSession) {
    session = newSession;
    const signedIn = !!session;
    formsWrap.hidden = signedIn;
    signedInBox.hidden = !signedIn;
    signedEmail.textContent = signedIn ? session.user.email : '';
    openBtns.forEach(function (b) {
      b.textContent = signedIn ? 'Sign out' : 'Sign in / Sign up';
    });
    if (memberChatChannel) {
      sb.removeChannel(memberChatChannel);
      memberChatChannel = null;
    }
    if (signedIn) {
      loadMemberChat();
      memberChatChannel = sb.channel('member-live-chat-' + session.user.id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'user_id=eq.' + session.user.id }, function () {
          loadMemberChat();
        }).subscribe();
    } else if (memberChatThread) {
      memberChatThread.innerHTML = '<p class="jrm-chat-empty">Sign in to view your ministry conversation.</p>';
    }
  }

  openBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      if (session) sb.auth.signOut();
      else open();
    });
  });

  const openMemberChatBtn = document.getElementById('open-member-chat');
  if (openMemberChatBtn) openMemberChatBtn.addEventListener('click', open);

  tabs.forEach(function (t) { t.addEventListener('click', function () { setMode(t.dataset.mode); }); });
  toggle.addEventListener('click', function () { setMode(mode === 'signup' ? 'signin' : 'signup'); });
  closeBtn.addEventListener('click', close);
  signOutBtn.addEventListener('click', function () { sb.auth.signOut().then(close); });
  modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !modal.hidden) close();
  });

  modal.querySelectorAll('[data-eye]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      const input = btn.closest('.auth-input').querySelector('input');
      const reveal = input.type === 'password';
      input.type = reveal ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(reveal));
      btn.setAttribute('aria-label', reveal ? 'Hide password' : 'Show password');
    });
  });

  forgotBtn.addEventListener('click', async function () {
    const email = form.elements.email.value.trim();
    if (!isEmail(email)) return show('Enter your email above, then tap Forgot Password again.', 'err');
    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: window.location.origin + '/index.html'
    });
    if (error) return show(error.message, 'err');
    show('If an account exists for that email, a reset link is on its way.', 'ok');
  });

  googleBtn.addEventListener('click', async function () {
    const { error } = await sb.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + '/index.html' }
    });
    if (error) show('Google sign-in is not set up yet. Please use your email and password.', 'err');
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const val = function (name) { return form.elements[name].value.trim(); };
    const email = val('email');
    const password = form.elements.password.value;
    if (!isEmail(email)) return show('Please enter a valid email address.', 'err');
    if (password.length < 8) return show('Your password must be at least 8 characters.', 'err');

    const signup = mode === 'signup';
    let fullName = '', address = '', outreach = '', phone = '';
    if (signup) {
      fullName = val('full_name');
      address = val('address');
      outreach = val('outreach');
      const digits = val('phone').replace(/\D/g, '').replace(/^0/, '');
      if (fullName.length < 2 || fullName.length > 120) return show('Please enter your name (2 to 120 characters).', 'err');
      if (address.length < 5 || address.length > 300) return show('Please enter your address.', 'err');
      if (digits.length < 9 || digits.length > 10) return show('Please enter your mobile number (9 or 10 digits after +63).', 'err');
      if (outreach.length > 120) return show('Outreach / church should be under 120 characters.', 'err');
      phone = PH_PREFIX + digits;
    }

    submit.disabled = true;
    show('Please wait…', '');
    try {
      if (signup) {
        const { data, error } = await sb.auth.signUp({
          email: email,
          password: password,
          options: { data: { full_name: fullName, address: address, phone: phone, outreach: outreach } }
        });
        if (error) throw error;
        form.reset();
        if (data.session) close();
        else show('Thank you, ' + fullName + '. Check your email to confirm your account, then sign in.', 'ok');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email: email, password: password });
        if (error) throw error;
        form.reset();
        close();
      }
    } catch (err) {
      show(err && err.message ? err.message : 'Could not complete this. Please try again.', 'err');
    } finally {
      submit.disabled = false;
    }
  });

  // ----- Member message to the church -----
  const messageForm = document.getElementById('message-form');
  const messageStatus = document.getElementById('message-status');
  if (messageForm) {
    messageForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      const body = messageForm.elements.body.value.trim();
      if (!session) return;
      if (body.length < 2 || body.length > 2000) {
        messageStatus.textContent = 'Please write a message between 2 and 2,000 characters.';
        messageStatus.className = 'form-status err';
        return;
      }
      const btn = messageForm.querySelector('button[type="submit"]');
      btn.disabled = true;
      messageStatus.textContent = 'Sending…';
      messageStatus.className = 'form-status';
      const { error } = await sb.from('messages').insert({ user_id: session.user.id, body: body, sender_role: 'member' });
      btn.disabled = false;
      if (error) {
        messageStatus.textContent = 'Your message could not be sent. Please try again.';
        messageStatus.className = 'form-status err';
        return;
      }
      messageForm.reset();
      messageStatus.textContent = 'Message sent. A ministry facilitator will reply here when available.';
      messageStatus.className = 'form-status ok';
      await loadMemberChat();
    });
  }

  setMode('signin');
  sb.auth.onAuthStateChange(function (_event, s) { refresh(s || null); });
})();
