/* Visitor accounts: sign up and sign in from a glass panel opened in the navigation.
 * Sign-up details are saved to public.members by a database trigger. Only admins
 * can read them (row-level security), so visitors never see each other's details.
 */
(function () {
  const cfg = window.JRM_CONFIG;
  if (!cfg || !window.supabase) return;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);

  const modal = document.getElementById('auth-modal');
  if (!modal) return;
  const form = document.getElementById('account-form');
  const status = form.querySelector('.form-status');
  const submit = form.querySelector('button[type="submit"]');
  const toggle = document.getElementById('account-toggle');
  const titleEl = document.getElementById('auth-title');
  const signedInBox = document.getElementById('auth-signed-in');
  const signedEmail = document.getElementById('auth-email');
  const signOutBtn = document.getElementById('auth-signout');
  const closeBtn = document.getElementById('auth-close');
  const openBtns = document.querySelectorAll('[data-auth-open]');
  let mode = 'signup';
  let session = null;
  let lastFocus = null;

  function show(text, kind) {
    status.textContent = text;
    status.className = 'form-status' + (kind ? ' ' + kind : '');
  }

  function setMode(next) {
    mode = next;
    const signup = mode === 'signup';
    modal.querySelectorAll('[data-only="signup"]').forEach(function (el) { el.hidden = !signup; });
    form.elements.password.autocomplete = signup ? 'new-password' : 'current-password';
    titleEl.textContent = signup ? 'Create your account' : 'Sign in';
    submit.textContent = signup ? 'Sign up' : 'Sign in';
    toggle.textContent = signup ? 'Already have an account? Sign in' : 'New here? Sign up';
    show('', '');
  }

  function open() {
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.classList.add('auth-open');
    const first = modal.querySelector('form:not([hidden]) input:not([hidden])');
    if (first) first.focus();
  }

  function close() {
    modal.hidden = true;
    document.body.classList.remove('auth-open');
    if (lastFocus) lastFocus.focus();
  }

  function refresh(newSession) {
    session = newSession;
    const signedIn = !!session;
    form.hidden = signedIn;
    signedInBox.hidden = !signedIn;
    signedEmail.textContent = signedIn ? session.user.email : '';
    titleEl.textContent = signedIn ? 'Your account' : titleEl.textContent;
    openBtns.forEach(function (b) {
      b.textContent = signedIn ? 'Sign out' : 'Sign in / Sign up';
    });
  }

  openBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      if (session) sb.auth.signOut();
      else open();
    });
  });
  closeBtn.addEventListener('click', close);
  toggle.addEventListener('click', function () { setMode(mode === 'signup' ? 'signin' : 'signup'); });
  signOutBtn.addEventListener('click', function () { sb.auth.signOut().then(close); });
  modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !modal.hidden) close();
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const val = function (name) { return form.elements[name].value.trim(); };
    const email = val('email');
    const password = form.elements.password.value;
    const fullName = val('full_name');
    const address = val('address');
    const phone = val('phone');
    const outreach = val('outreach');

    if (mode === 'signup') {
      if (fullName.length < 2 || fullName.length > 120) return show('Please enter your name (2 to 120 characters).', 'err');
      if (address.length < 5 || address.length > 300) return show('Please enter your address.', 'err');
      if (phone.length < 7 || phone.length > 30) return show('Please enter a phone number.', 'err');
      if (outreach.length > 120) return show('Outreach / church should be under 120 characters.', 'err');
    }
    if (email.length < 5 || email.length > 254 || email.indexOf('@') < 1) return show('Please enter a valid email address.', 'err');
    if (password.length < 8) return show('Your password must be at least 8 characters.', 'err');

    submit.disabled = true;
    show('Please wait…', '');
    try {
      if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({
          email: email,
          password: password,
          options: { data: { full_name: fullName, address: address, phone: phone, outreach: outreach } }
        });
        if (error) throw error;
        if (data.session) {
          form.reset();
          close();
        } else {
          form.reset();
          show('Thank you, ' + fullName + '. Check your email to confirm your account, then sign in.', 'ok');
        }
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

  setMode('signup');
  sb.auth.onAuthStateChange(function (_event, s) { refresh(s || null); });
})();
