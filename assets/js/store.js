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
    anniversary_backpack: { name: 'Jesus Reigns 40th Anniversary Backpack', price: 980, variant: false },
    anniversary_polo_shirt: { name: 'Jesus Reigns 40th Anniversary Polo Shirt', price: 480, variant: true }
  };

  const galleries = {
    anniversary_tshirt:{name:'40th Anniversary T-shirt',images:[['1798097227933.jpg','T-shirt front product view'],['1798097431816.jpg','T-shirt back product view'],['1798098027993.jpg','Men’s model — front'],['1798097844693.jpg','Men’s model — back'],['1798098036442.jpg','Women’s model — front'],['1798098041586.jpg','Women’s model — back']]},
    anniversary_journal:{name:'40th Anniversary Journal',images:[['1798097402027.jpg','Journal cover'],['1798097407645.jpg','Journal alternate view']]},
    anniversary_niv_bible:{name:'40th Anniversary NIV Bible',images:[['1798098426233.jpg','Bible cover view'],['1798098564322.jpg','Bible alternate view']]},
    anniversary_cap:{name:'40th Anniversary Cap',images:[['1798099094876.jpg','Cap front'],['1798099089994.jpg','Cap back']]},
    anniversary_shoulder_bag:{name:'40th Anniversary Shoulder Bag',images:[['1798098872870.jpg','Shoulder bag front — 40 Years design'],['1798098879955.jpg','Shoulder bag reverse — Jesus Reigns design']]},
    anniversary_backpack:{name:'40th Anniversary Backpack',images:[['1798098914045.jpg','Backpack front'],['1798098934576.jpg','Backpack back']]},
    anniversary_polo_shirt:{name:'40th Anniversary Polo Shirt',images:[['1798099228199.jpg','Polo shirt front'],['1798099235333.jpg','Polo shirt back']]}
  };
  const galleryModal=document.getElementById('store-gallery-modal');
  const galleryMain=document.getElementById('store-gallery-main');
  const galleryName=document.getElementById('store-gallery-name');
  const galleryCount=document.getElementById('store-gallery-count');
  const galleryThumbs=document.getElementById('store-gallery-thumbs');
  let activeGallery=null,activePhoto=0,lastGalleryTrigger=null;
  function renderGallery(){
    const g=galleries[activeGallery];if(!g)return;
    const item=g.images[activePhoto];galleryName.textContent=g.name;
    galleryCount.textContent=(activePhoto+1)+' / '+g.images.length;
    galleryMain.src=item[0];galleryMain.alt=g.name+' — '+item[1];galleryThumbs.innerHTML='';
    g.images.forEach((photo,index)=>{
      const button=document.createElement('button');button.type='button';
      button.className='store-gallery-thumb'+(index===activePhoto?' is-active':'');
      button.setAttribute('aria-label','Show '+photo[1]);button.setAttribute('aria-pressed',index===activePhoto?'true':'false');
      const img=document.createElement('img');img.src=photo[0];img.alt='';button.appendChild(img);
      button.addEventListener('click',()=>{activePhoto=index;renderGallery();});galleryThumbs.appendChild(button);
    });
  }
  function openGallery(key,trigger){
    if(!galleries[key]||!galleryModal)return;
    activeGallery=key;activePhoto=0;lastGalleryTrigger=trigger||null;renderGallery();
    galleryModal.hidden=false;document.body.classList.add('store-gallery-open');
    galleryModal.querySelector('.store-gallery-close').focus();
  }
  function closeGallery(){
    if(!galleryModal)return;galleryModal.hidden=true;document.body.classList.remove('store-gallery-open');
    if(lastGalleryTrigger)lastGalleryTrigger.focus();activeGallery=null;
  }
  document.querySelectorAll('[data-store-gallery]').forEach(button=>button.addEventListener('click',()=>openGallery(button.dataset.storeGallery,button)));
  galleryModal.querySelectorAll('[data-gallery-close]').forEach(button=>button.addEventListener('click',closeGallery));
  galleryModal.querySelector('[data-gallery-prev]').addEventListener('click',()=>{const g=galleries[activeGallery];if(g){activePhoto=(activePhoto+g.images.length-1)%g.images.length;renderGallery();}});
  galleryModal.querySelector('[data-gallery-next]').addEventListener('click',()=>{const g=galleries[activeGallery];if(g){activePhoto=(activePhoto+1)%g.images.length;renderGallery();}});
  document.addEventListener('keydown',event=>{
    if(galleryModal.hidden)return;
    if(event.key==='Escape')closeGallery();
    else if(event.key==='ArrowLeft')galleryModal.querySelector('[data-gallery-prev]').click();
    else if(event.key==='ArrowRight')galleryModal.querySelector('[data-gallery-next]').click();
  });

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