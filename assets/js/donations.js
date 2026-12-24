(function () {
  'use strict';
  const form = document.getElementById('donation-form');
  if (!form || !window.supabase || !window.JRM_CONFIG) return;
  const sb = window.supabase.createClient(window.JRM_CONFIG.supabaseUrl, window.JRM_CONFIG.supabaseKey);
  const donorMode = form.elements.donor_mode;
  const donorDetails = document.getElementById('donor-details');
  const purposeSelect = form.elements.giving_purpose;
  const purposeOtherWrap = document.getElementById('giving-purpose-other-wrap');
  const status = document.getElementById('donation-status');
  const scan = document.getElementById('donation-scan-step');
  const thanks = document.getElementById('donation-thanks');
  const qrPanel = document.getElementById('donation-qr-panel');
  const bdoPanel = document.getElementById('donation-bdo-panel');
  const paymentSelect = form.elements.payment_method;
  const methodsToggle = document.getElementById('giving-methods-toggle');
  const methodsContent = document.getElementById('giving-methods-content');
  const methodDetail = document.getElementById('giving-method-detail');
  const instapayDetail = document.getElementById('giving-instapay-detail');
  const bdoDetail = document.getElementById('giving-bdo-detail');
  const methodNote = document.getElementById('donation-method-note');
  const countdown = document.getElementById('donation-countdown');
  let timer = null;
  let secondsLeft = 300;
  let receipt = null;
  let selectedPaymentMethod = null;

  function selectPaymentMethod(method, revealDetails) {
    selectedPaymentMethod = method;
    paymentSelect.value = method;
    document.querySelectorAll('[data-payment-choice]').forEach(function (button) {
      button.setAttribute('aria-pressed', button.dataset.paymentChoice === method ? 'true' : 'false');
    });
    if (revealDetails) {
      methodDetail.hidden = false;
      instapayDetail.hidden = method !== 'instapay';
      bdoDetail.hidden = method !== 'bdo';
    }
  }

  if (methodsToggle && methodsContent) {
    methodsToggle.addEventListener('click', function () {
      const expanded = methodsToggle.getAttribute('aria-expanded') === 'true';
      methodsToggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
      methodsContent.hidden = expanded;
    });
  }
  document.querySelectorAll('[data-payment-choice]').forEach(function (button) {
    button.addEventListener('click', function () {
      selectPaymentMethod(button.dataset.paymentChoice, true);
    });
  });
  document.querySelectorAll('[data-open-payment-method]').forEach(function (button) {
    button.addEventListener('click', function () {
      if (methodsToggle && methodsContent) {
        methodsToggle.setAttribute('aria-expanded', 'true');
        methodsContent.hidden = false;
      }
      selectPaymentMethod(button.dataset.openPaymentMethod, true);
      const section = document.getElementById('giving-methods-toggle');
      if (section) section.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  function showStatus(message, kind) {
    status.textContent = message;
    status.className = 'form-status' + (kind ? ' ' + kind : '');
  }
  purposeSelect.addEventListener('change', function () {
    purposeOtherWrap.hidden = purposeSelect.value !== 'Other';
    form.elements.giving_purpose_other.required = purposeSelect.value === 'Other';
  });
  donorMode.addEventListener('change', function () {
    donorDetails.hidden = donorMode.value !== 'named';
  });
  function tick() {
    secondsLeft = Math.max(0, secondsLeft - 1);
    countdown.textContent = String(Math.floor(secondsLeft / 60)).padStart(2, '0') + ':' + String(secondsLeft % 60).padStart(2, '0');
    if (secondsLeft === 0) {
      clearInterval(timer);
      timer = null;
      methodNote.textContent += ' The five-minute scan window has ended. If you still need to pay, please start a new submission.';
    }
  }
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    const amount = Number(form.elements.amount.value);
    const method = selectedPaymentMethod;
    if (!method) {
      showStatus('Please open Payment Methods above and choose InstaPay QR or Send to BDO before continuing.', 'err');
      if (methodsToggle && methodsContent) {
        methodsToggle.setAttribute('aria-expanded', 'true');
        methodsContent.hidden = false;
      }
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
      showStatus('Enter a valid amount greater than ₱0.', 'err');
      return;
    }
    const purpose = purposeSelect.value === 'Other' ? form.elements.giving_purpose_other.value.trim() : purposeSelect.value;
    if (!purpose) { showStatus('Please select or specify what your giving is for.', 'err'); purposeSelect.focus(); return; }
    const mode = donorMode.value;
    const donorName = mode === 'anonymous' ? 'Anonymous' : (mode === 'named' ? form.elements.donor_name.value.trim() || null : null);
    const donorEmail = mode === 'named' ? form.elements.donor_email.value.trim() || null : null;
    const email = donorEmail || '';
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showStatus('Please enter a valid email address or leave it blank.', 'err');
      return;
    }
    const button = document.getElementById('donation-send');
    button.disabled = true;
    showStatus('Submitting your giving reference…', '');
    let userId = null;
    try {
      const sessionResult = await sb.auth.getSession();
      userId = sessionResult.data && sessionResult.data.session ? sessionResult.data.session.user.id : null;
    } catch (_) {}
    const reference = form.elements.receipt_reference.value.trim() || null;
    const submissionId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
    const payload = {
      id: submissionId,
      donor_name: donorName,
      donor_email: donorEmail,
      amount: amount,
      giving_purpose: purpose,\n      outreach_destination: form.elements.outreach_destination.value || null,
      payment_method: method,
      receipt_reference: reference,
      status: 'submitted',
      user_id: userId
    };
    const { error } = await sb.from('donation_submissions').insert(payload);
    button.disabled = false;
    if (error) {
      showStatus('We could not submit this reference. Please try again. ' + error.message, 'err');
      return;
    }
    receipt = { id: submissionId, created_at: new Date().toISOString(), donor_name: donorName || 'Not provided', amount: amount, purpose: purpose, destination: form.elements.outreach_destination.value || 'General JRM Ministry', method: method, reference: reference || 'Not provided' };
    form.hidden = true;
    scan.hidden = false;
    thanks.hidden = true;
    if (method === 'instapay') {
      qrPanel.hidden = false;
      if (bdoPanel) bdoPanel.hidden = true;
      methodNote.textContent = 'Open GCash, Maya, PalawanPay, or your participating bank app. Choose Scan / QR and scan the official Jesus Reigns Ministries InstaPay QR below.';
    } else {
      qrPanel.hidden = true;
      if (bdoPanel) bdoPanel.hidden = false;
      methodNote.textContent = 'Open your bank or e-wallet app, choose Send Money / Bank Transfer, select BDO Unibank, and enter the account details below. Verify the recipient before confirming.';
    }
    secondsLeft = 300;
    countdown.textContent = '05:00';
    if (timer) clearInterval(timer);
    timer = setInterval(tick, 1000);
    showStatus('', '');
  });

  document.getElementById('donation-complete').addEventListener('click', function () {
    if (timer) clearInterval(timer);
    timer = null;
    scan.hidden = true;
    thanks.hidden = false;
    if (bdoPanel) bdoPanel.hidden = true;
  });
  document.getElementById('donation-download').addEventListener('click', function () {
    if (!receipt) return;
    const text = [
      'JESUS REIGNS MINISTRIES',
      'GIVING SUBMISSION REFERENCE',
      'Reference ID: ' + receipt.id,
      'Date: ' + new Date(receipt.created_at).toLocaleString('en-PH', { timeZone: 'Asia/Manila' }),
      'Donor: ' + receipt.donor_name,
      'Giving purpose: ' + receipt.purpose,\n      'Designated church / outreach: ' + receipt.destination,
      'Amount: PHP ' + Number(receipt.amount).toFixed(2),
      'Payment method: ' + (receipt.method === 'bdo' ? 'BDO bank transfer' : 'InstaPay QR'),
      'Transaction reference: ' + receipt.reference,
      '',
      'This is a submission reference only, not an official receipt or proof of cleared payment.',
      'Payment remains subject to verification by Jesus Reigns Ministries.'
    ].join('\n');
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'JRM-Giving-Reference-' + receipt.id.slice(0, 8) + '.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  });
  document.getElementById('donation-new').addEventListener('click', function () {
    if (timer) clearInterval(timer);
    timer = null;
    receipt = null;
    selectedPaymentMethod = null;
    paymentSelect.value = '';
    document.querySelectorAll('[data-payment-choice]').forEach(function (button) { button.setAttribute('aria-pressed', 'false'); });
    methodDetail.hidden = true;
    form.reset();
    donorDetails.hidden = true;
    purposeOtherWrap.hidden = true;
    form.elements.giving_purpose_other.required = false;
    form.hidden = false;
    thanks.hidden = true;
    scan.hidden = true;
    if (qrPanel) qrPanel.hidden = false;
    if (bdoPanel) bdoPanel.hidden = true;
    showStatus('', '');
  });
})();