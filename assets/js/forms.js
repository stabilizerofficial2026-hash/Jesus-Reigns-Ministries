/* Public forms: prayer requests and event sign-ups.
 * Validation mirrors the database constraints. A hidden honeypot field
 * ("website") catches most bots; bots that fill it see a fake success.
 */
(function () {
  const cfg = window.JRM_CONFIG || {};

  function setStatus(el, text, kind) {
    el.textContent = text;
    el.className = 'form-status' + (kind ? ' ' + kind : '');
  }

  function fieldError(form, name, message) {
    const err = form.querySelector('[data-error="' + name + '"]');
    if (err) err.textContent = message || '';
  }

  function clearErrors(form) {
    form.querySelectorAll('[data-error]').forEach(function (el) { el.textContent = ''; });
  }

  function validatePrayer(form) {
    const name = form.elements.name.value.trim();
    const request = form.elements.request.value.trim();
    let ok = true;
    if (name.length > 120) { fieldError(form, 'name', 'Please keep your name under 120 characters.'); ok = false; }
    if (request.length < 5) { fieldError(form, 'request', 'Please share a little more so we can pray with you (at least 5 characters).'); ok = false; }
    if (request.length > 2000) { fieldError(form, 'request', 'Please keep your request under 2,000 characters.'); ok = false; }
    return ok ? { name: name || null, request: request } : null;
  }

  function validateSignup(form) {
    const fullName = form.elements.full_name.value.trim();
    const contact = form.elements.contact.value.trim();
    const attendees = parseInt(form.elements.attendees.value, 10);
    let ok = true;
    if (fullName.length < 2 || fullName.length > 120) { fieldError(form, 'full_name', 'Please enter your full name (2 to 120 characters).'); ok = false; }
    if (contact.length < 5 || contact.length > 120) { fieldError(form, 'contact', 'Please enter a phone number or email we can reach you at.'); ok = false; }
    if (!Number.isInteger(attendees) || attendees < 1 || attendees > 20) { fieldError(form, 'attendees', 'Choose between 1 and 20 attendees.'); ok = false; }
    return ok ? { event_slug: cfg.eventSlug, full_name: fullName, contact: contact, attendees: attendees } : null;
  }

  const handlers = {
    prayer: {
      validate: validatePrayer,
      table: 'prayer_requests',
      success: 'Thank you. Your prayer request has been received, and our team will pray with you.',
      reset: 'Could not send your request right now. Please try again, or message us on Messenger.'
    },
    signup: {
      validate: validateSignup,
      table: 'event_signups',
      success: 'You are signed up for the 40th Anniversary celebration. See you on September 13, 2026!',
      reset: 'Could not save your sign-up right now. Please try again, or message us on Messenger.'
    }
  };

  document.querySelectorAll('form[data-form]').forEach(function (form) {
    const handler = handlers[form.dataset.form];
    if (!handler) return;
    const status = form.querySelector('.form-status');
    const submit = form.querySelector('button[type="submit"]');

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      clearErrors(form);
      if (!status) return;

      // Honeypot: pretend success without sending anything.
      if (form.elements.website && form.elements.website.value) {
        setStatus(status, handler.success, 'ok');
        form.reset();
        return;
      }

      const row = handler.validate(form);
      if (!row) { setStatus(status, 'Please check the highlighted fields.', 'err'); return; }
      if (!window.JRM_API) { setStatus(status, handler.reset, 'err'); return; }

      submit.disabled = true;
      setStatus(status, 'Sending…', '');
      try {
        await window.JRM_API.insert(handler.table, row);
        form.reset();
        setStatus(status, handler.success, 'ok');
      } catch (err) {
        setStatus(status, handler.reset, 'err');
      } finally {
        submit.disabled = false;
      }
    });
  });
})();
