/* Jesus Reigns Ministries: site behaviour.
 * Pages are sections with ids "page-<name>". The URL hash picks the page,
 * so links like #about work, and the browser back button works too.
 */
(function () {
  'use strict';

  const PAGES = ['home', 'about', 'mission-vision', 'devotion', 'bible', 'journal', 'store', 'feeds', 'giving'];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Routing ----------
  const menuToggle = document.getElementById('menu-toggle');
  const mobileMenu = document.getElementById('mobile-menu');

  function currentPage() {
    const id = window.location.hash.slice(1);
    return PAGES.indexOf(id) !== -1 ? id : 'home';
  }

  function setMenu(open) {
    mobileMenu.classList.toggle('open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
    menuToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }

  function route() {
    const id = currentPage();
    document.querySelectorAll('.page').forEach(function (section) {
      section.classList.toggle('active', section.id === 'page-' + id);
    });
    document.querySelectorAll('[data-page]').forEach(function (link) {
      if (link.dataset.page === id) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    setMenu(false);
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  menuToggle.addEventListener('click', function () {
    setMenu(!mobileMenu.classList.contains('open'));
  });
  window.addEventListener('hashchange', route);
  route();

  // ---------- Copy to clipboard ----------
  let toastTimer;
  function toast(message) {
    const el = document.getElementById('toast');
    document.getElementById('toast-msg').textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 3000);
  }

  async function copyText(text) {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (err) {
      // Fallback for browsers or contexts without the Clipboard API
      const field = document.createElement('textarea');
      field.value = text;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      field.remove();
    }
    toast(ok ? 'Copied: ' + text : 'Copy unavailable. Please copy manually: ' + text);
  }

  document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-copy]');
    if (button) copyText(button.dataset.copy);
  });

  // ---------- Livestream modal ----------
  const modal = document.getElementById('live-modal');
  let liveTrigger = null;

  function openLive(event) {
    liveTrigger = event.currentTarget;
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    modal.querySelector('.modal-close').focus();
  }
  function closeLive() {
    if (!modal.classList.contains('open')) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (liveTrigger && typeof liveTrigger.focus === 'function') liveTrigger.focus();
  }
  function keepLiveFocus(event) {
    if (event.key !== 'Tab' || !modal.classList.contains('open')) return;
    const items = Array.from(modal.querySelectorAll('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'))
      .filter(function (item) { return item.getClientRects().length > 0; });
    if (!items.length) { event.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  document.addEventListener('keydown', keepLiveFocus);

  document.querySelectorAll('[data-open-live]').forEach(function (b) {
    b.addEventListener('click', openLive);
  });
  modal.addEventListener('click', function (event) {
    if (event.target === modal || event.target.closest('[data-close-live]')) closeLive();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      closeLive();
      setMenu(false);
    }
  });

  // ---------- Floating chat widget and back-to-top ----------
  const chatToggle = document.getElementById('chat-toggle');
  const chatPanel = document.getElementById('chat-panel');
  const chatClose = document.getElementById('chat-close');
  const backTop = document.getElementById('back-top');

  function setChat(open) {
    chatPanel.hidden = !open;
    chatToggle.setAttribute('aria-expanded', String(open));
    if (open) chatPanel.querySelector('.chat-opt').focus();
  }
  chatToggle.addEventListener('click', function () { setChat(chatPanel.hidden); });
  chatClose.addEventListener('click', function () { setChat(false); chatToggle.focus(); });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !chatPanel.hidden) { setChat(false); chatToggle.focus(); }
  });

  function updateBackTop() {
    backTop.hidden = window.scrollY < 600;
  }
  backTop.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  });
  window.addEventListener('scroll', updateBackTop, { passive: true });
  updateBackTop();

  // ---------- Facebook timeline loading message ----------
  const fbFrame = document.querySelector('.embed iframe');
  const fbLoading = document.querySelector('.embed-loading');
  if (fbFrame && fbLoading) {
    fbFrame.addEventListener('load', function () { fbLoading.hidden = true; });
  }
})();
