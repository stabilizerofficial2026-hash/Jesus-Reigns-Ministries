(function () {
  'use strict';
  const form = document.getElementById('store-order-form');
  if (!form || !window.supabase || !window.JRM_CONFIG) return;
  const sb = window.supabase.createClient(window.JRM_CONFIG.supabaseUrl, window.JRM_CONFIG.supabaseKey);
  const panel = document.getElementById('store-order-panel');
  const paymentStep = document.getElementById('store-payment-step');
  const status = document.getElementById('store-order-status');
  const submit = document.getElementById('store-order-submit');
  const shirtFields = document.querySelectorAll('.store-shirt-only');
  const products = {
    anniversary_tshirt: { name: 'Jesus Reigns Anniversary T-shirt', price: 380, variant: true },
    anniversary_journal: { name: '40th Anniversary Journal', price: 280, variant: false },
    anniversary_niv_bible: { name: '40th Anniversary NIV Holy Bible', price: 790, variant: false },
    anniversary_cap: { name: 'Jesus Reigns 40th Anniversary Cap', price: 480, variant: false },
    anniversary_shoulder_bag: { name: 'Jesus Reigns 40th Anniversary Shoulder Bag', price: 380, variant: false },
    anniversary_backpack: { name: 'Jesus Reigns 40th Anniversary Backpack', price: 980, variant: false }
  };
  let currentOrder = null;
  let timer = null;
  let seconds = 300;
  const peso = n => '₱' + Number(n).toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2});
  function message(text, kind) { status.textContent = text || ''; status.className = 'form-status' + (kind ? ' ' + kind : ''); }
  function product() { return products[form.elements.product_key.value]; }
  function updateTotal() {
    const p = product(); if (!p) return;
    const qty = Math.max(1,Math.min(20,Number(form.elements.quantity.value)||1));
    document.getElementById('store-order-total').textContent = peso(p.price*qty);
  }
  document.querySelectorAll('[data-store-product]').forEach(button => {
    button.addEventListener('click', function () {
      const key = button.dataset.storeProduct, p = products[key]; if (!p) return;
      form.reset(); form.elements.product_key.value = key; form.elements.quantity.value = 1;
      document.getElementById('store-selected-name').textContent = p.name;
      document.getElementById('store-selected-price').textContent = peso(p.price) + ' each';
      shirtFields.forEach(el => el.hidden = !p.variant);
      form.elements.fit.disabled = !p.variant; form.elements.size.disabled = !p.variant;
      form.hidden = false; paymentStep.hidden = true; panel.hidden = false;
      updateTotal(); panel.scrollIntoView({behavior:'smooth',block:'start'});
    });
  });
  form.elements.quantity.addEventListener('input', updateTotal);
  form.addEventListener('submit', async function (event) {
    event.preventDefault();
    const p = product(); if (!p) return message('Please select a product first.','err');
    const f = form.elements;
    const qty = Number(f.quantity.value);
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) return message('Quantity must be between 1 and 20.','err');
    const name = f.buyer_name.value.trim(), phone = f.buyer_phone.value.trim(), address = f.shipping_address.value.trim();
    if (name.length < 2 || phone.length < 7 || address.length < 5) return message('Please complete your name, mobile number, and delivery address.','err');
    const email = f.buyer_email.value.trim();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return message('Please enter a valid email address or leave the email blank.','err');
    const method = f.payment_method.value;
    if (!['instapay','bdo'].includes(method)) return message('Please choose InstaPay QR or BDO bank transfer.','err');
    submit.disabled = true; message('Submitting your order…','');
    let userId = null;
    try { const s = await sb.auth.getSession(); userId = s.data && s.data.session ? s.data.session.user.id : null; } catch (_) {}
    const orderId = (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random()*16|0; return (c==='x'?r:(r&3|8)).toString(16); });
    const payload = {
      id:orderId, product_key:f.product_key.value, product_name:p.name, unit_price:p.price, quantity:qty,
      size:p.variant?f.size.value:null, fit:p.variant?f.fit.value:null,
      buyer_name:name, buyer_email:email||null, buyer_phone:phone, shipping_address:address,
      payment_method:method, receipt_reference:f.receipt_reference.value.trim()||null,
      status:'submitted', user_id:userId
    };
    const {error} = await sb.from('store_orders').insert(payload);
    submit.disabled = false;
    if (error) { message('We could not submit your order. Please try again. '+error.message,'err'); return; }
    currentOrder = {id:orderId,total_amount:p.price*qty};
    form.hidden = true; paymentStep.hidden = false;
    document.getElementById('store-order-reference').textContent = orderId;
    const note = document.getElementById('store-payment-note');
    const qr = document.getElementById('store-payment-qr'), bdo = document.getElementById('store-payment-bdo');
    if (method === 'instapay') {
      qr.hidden = false; bdo.hidden = true;
      note.textContent = 'Scan the official Jesus Reigns Ministries InstaPay QR using GCash, Maya, PalawanPay, or a participating bank app. Please pay '+peso(p.price*qty)+'.';
    } else {
      qr.hidden = true; bdo.hidden = false;
      note.textContent = 'Transfer '+peso(currentOrder.total_amount)+' to the official JRM BDO account shown below. Confirm the recipient name before sending.';
    }
    seconds = 300;
    if (timer) clearInterval(timer);
    timer = setInterval(() => { seconds = Math.max(0,seconds-1); if (!seconds) { clearInterval(timer); timer=null; note.textContent += ' The five-minute reference window has elapsed; your order remains pending verification.'; } },1000);
    message('Order submitted. Payment is still awaiting verification.','good');
  });
  document.getElementById('store-order-done').addEventListener('click', function () {
    if (timer) clearInterval(timer); timer=null;
    paymentStep.hidden = true; panel.hidden = true; form.reset(); currentOrder=null;
    document.querySelectorAll('[data-store-product]').forEach(b=>b.blur());
    window.scrollTo({top:0,behavior:'smooth'});
  });
  document.addEventListener('click', function(e) {
    const copy = e.target.closest('[data-copy]');
    if (!copy) return;
    const text = copy.dataset.copy;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(()=>{const old=copy.textContent;copy.textContent='Copied';setTimeout(()=>copy.textContent=old,1400);}).catch(()=>{});
  });
})();