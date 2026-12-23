/* Visitor accounts: sign up and sign in with email and password (Supabase Auth).
 * Administrators are still limited by public.admins, so a normal account cannot
 * read or change any church data.
 */
(function () {
  const cfg = window.JRM_CONFIG;
  const form = document.getElementById('account-form');
  if (!cfg || !form || !window.supabase) return;

  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
  const status = form.querySelector('.form-status');
  const submit = form.querySelector('button[type="submit"]');
  const nameField = form.querySelector('[data-only="signup"]');
  const toggle = document.getElementById('account-toggle');
  let mode = 'signup';

  function show(text, kind) {
    status.textContent = text;
    status.className = 'form-status' + (kind ? ' ' + kind : '');
  }

  function setMode(next) {
    mode = next;
    const signup = mode === 'signup';
    nameField.hidden = !signup;
    form.elements.full_name.required = signup;
    form.elements.password.autocomplete = signup ? 'new-password' : 'current-password';
    submit.textContent = signup ? 'Sign up' : 'Sign in';
    toggle.textContent = signup ? 'Already have an account? Sign in' : 'New here? Sign up';
    show('', '');
  }

  toggle.addEventListener('click', function () {
    setMode(mode === 'signup' ? 'signin' : 'signup');
  });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    const fullName = form.elements.full_name.value.trim();

    if (mode === 'signup' && (fullName.length < 2 || fullName.length > 120)) {
      return show('Please enter your full name (2 to 120 characters).', 'err');
    }
    if (!email) return show('Please enter your email address.', 'err');
    if (password.length < 8) return show('Your password must be at least 8 characters.', 'err');

    submit.disabled = true;
    show('Please wait…', '');
    try {
      if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({
          email: email,
          password: password,
          options: { data: { full_name: fullName } }
        });
        if (error) throw error;
        show(data.session
          ? 'Welcome, ' + fullName + '! Your account is ready.'
          : 'Almost done. Check your email to confirm your account, then sign in.', 'ok');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email: email, password: password });
        if (error) throw error;
        show('Signed in. Welcome back!', 'ok');
      }
      form.reset();
    } catch (err) {
      show(err && err.message ? err.message : 'Could not complete this. Please try again.', 'err');
    } finally {
      submit.disabled = false;
    }
  });
})();
