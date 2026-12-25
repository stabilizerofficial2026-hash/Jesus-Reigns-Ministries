/* Jesus Reigns Ministries: site behaviour.
 * Pages are sections with ids "page-<name>". The URL hash picks the page,
 * so links like #about work, and the browser back button works too.
 */
(function () {
  'use strict';

  const PAGES = ['home', 'about', 'mission-vision', 'devotion', 'bible', 'stories', 'journal', 'store', 'feeds', 'community', 'giving'];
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
    window.scrollTo({ top: 0, behavior: 'auto' });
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

  // ---------- Installable JRM app (PWA) ----------
  const installButton = document.getElementById('install-app-button');
  let deferredInstallPrompt = null;
  function setInstallButtonLabel(label, icon) {
    if (!installButton) return;
    const span = installButton.querySelector('span');
    const glyph = installButton.querySelector('i');
    if (span) span.textContent = label;
    if (glyph && icon) glyph.className = icon;
  }
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    deferredInstallPrompt = event;
    setInstallButtonLabel('INSTALL APP', 'fa-solid fa-download');
    if (installButton) installButton.hidden = false;
  });
  window.addEventListener('appinstalled', function () {
    deferredInstallPrompt = null;
    setInstallButtonLabel('APP INSTALLED', 'fa-solid fa-check');
    if (installButton) installButton.disabled = true;
  });
  if (installButton) {
    installButton.addEventListener('click', async function () {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (choice && choice.outcome === 'accepted') setInstallButtonLabel('INSTALLING', 'fa-solid fa-spinner fa-spin');
        return;
      }
      const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
      if (standalone) {
        setInstallButtonLabel('APP INSTALLED', 'fa-solid fa-check');
        installButton.disabled = true;
      } else if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
        window.alert('To install JRM on iPhone or iPad: tap the Share button in Safari, then choose “Add to Home Screen”.');
      } else {
        window.alert('To install JRM: open your browser menu (⋮), then choose “Install app” or “Add to Home screen”. If the option is not shown, try opening this website in Chrome.');
      }
    });
  }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' }).then(function (registration) {
        registration.update().catch(function () {});
        window.setInterval(function () { registration.update().catch(function () {}); }, 5 * 60 * 1000);
      }).catch(function (error) {
        console.warn('JRM offline support could not be registered:', error);
      });
    });
  }

  // ---------- Header world clock ----------
  const zoneSelect = document.getElementById('world-clock-zone');
  const clockTime = document.getElementById('header-clock-time');
  const clockDate = document.getElementById('header-clock-date');
  function updateWorldClock() {
    if (!zoneSelect || !clockTime || !clockDate) return;
    const zone = zoneSelect.value || 'Asia/Manila';
    try {
      clockTime.textContent = new Intl.DateTimeFormat('en-PH', {
        timeZone: zone, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
      }).format(new Date());
      clockDate.textContent = new Intl.DateTimeFormat('en-PH', {
        timeZone: zone, weekday: 'short', month: 'short', day: 'numeric'
      }).format(new Date());
    } catch (error) {
      clockTime.textContent = '--:--:--';
      clockDate.textContent = 'Time unavailable';
    }
  }
  if (zoneSelect) {
    zoneSelect.addEventListener('change', updateWorldClock);
    updateWorldClock();
    window.setInterval(updateWorldClock, 1000);
  }

  // ---------- Header notification center ----------
  const noticeToggle = document.getElementById('notification-toggle');
  const noticePanel = document.getElementById('notification-panel');
  const noticeEnable = document.getElementById('notification-enable');
  const noticePermissionText = document.getElementById('notification-permission-text');
  function refreshNotificationPermission() {
    if (!noticePermissionText || !noticeEnable) return;
    if (!('Notification' in window)) {
      noticePermissionText.textContent = 'This browser does not support notifications.';
      noticeEnable.disabled = true;
    } else if (Notification.permission === 'granted') {
      noticePermissionText.textContent = 'Browser notifications are enabled on this device.';
      noticeEnable.querySelector('strong').textContent = 'Notifications enabled';
    } else if (Notification.permission === 'denied') {
      noticePermissionText.textContent = 'Blocked by your browser. Change site permissions to allow.';
      noticeEnable.querySelector('strong').textContent = 'Browser permission blocked';
    } else {
      noticePermissionText.textContent = 'Allow personal activity reminders while the site is open.';
    }
  }
  function setNoticePanel(open) {
    if (!noticePanel || !noticeToggle) return;
    noticePanel.hidden = !open;
    noticeToggle.setAttribute('aria-expanded', String(open));
  }
  if (noticeToggle && noticePanel) {
    noticeToggle.addEventListener('click', function (event) {
      event.stopPropagation();
      setNoticePanel(noticePanel.hidden);
      refreshNotificationPermission();
    });
    noticePanel.addEventListener('click', function (event) { event.stopPropagation(); });
    document.addEventListener('click', function () { setNoticePanel(false); });
    noticePanel.querySelectorAll('a[data-page]').forEach(function (link) {
      link.addEventListener('click', function () { setNoticePanel(false); });
    });
    refreshNotificationPermission();
  }
  if (noticeEnable) {
    noticeEnable.addEventListener('click', async function () {
      if (!('Notification' in window)) {
        if (noticePermissionText) noticePermissionText.textContent = 'Notifications are not supported by this browser.';
        return;
      }
      try {
        const permission = await Notification.requestPermission();
        refreshNotificationPermission();
        if (permission === 'granted') {
          new Notification('Jesus Reigns Ministries', {
            body: 'Notifications are enabled. Keep the website open to receive your personal activity reminders.',
            icon: 'assets/brand/jrm-logo.png'
          });
        }
      } catch (error) {
        if (noticePermissionText) noticePermissionText.textContent = 'Could not request permission. Check your browser settings.';
      }
    });
  }

  // ---------- Facebook timeline loading message ----------
  const fbFrame = document.querySelector('.embed iframe');
  const fbLoading = document.querySelector('.embed-loading');
  if (fbFrame && fbLoading) {
    fbFrame.addEventListener('load', function () { fbLoading.hidden = true; });
  }
})();
