/* JRM Home theme song player.
   Expected behavior: the song starts automatically when someone opens Home.
   Browsers block sound until the visitor interacts with the page, so if the
   start is blocked, the song begins on the visitor's first tap, click or key press.
   The on/off button always works, and the choice is remembered. */
(function () {
  'use strict';

  const audio = document.getElementById('jrm-theme-audio');
  const button = document.getElementById('jrm-theme-toggle');
  const status = document.getElementById('jrm-theme-status');
  const player = document.getElementById('jrm-theme-player');
  if (!audio || !button || !status || !player) return;

  const KEY = 'jrm-theme-music-enabled';
  let enabled = true;
  let retryInstalled = false;

  try {
    const saved = localStorage.getItem(KEY);
    if (saved !== null) enabled = saved === 'true';
  } catch (_) {}

  audio.preload = 'auto';

  function isHome() {
    return !location.hash || location.hash === '#home';
  }

  function setUI(playing, message) {
    button.setAttribute('aria-pressed', String(playing));
    button.innerHTML = playing
      ? '<i class="fa-solid fa-pause" aria-hidden="true"></i><span>Turn music off</span>'
      : '<i class="fa-solid fa-play" aria-hidden="true"></i><span>Turn music on</span>';
    status.textContent = message;
  }

  async function start() {
    if (!enabled || !isHome() || !audio.paused) return;
    try {
      await audio.play();
      removeGestureRetry();
    } catch (error) {
      if (error && error.name === 'NotAllowedError') {
        setUI(false, 'Music starts after your first tap');
        installGestureRetry();
      } else {
        setUI(false, 'Song file could not be loaded — please refresh');
      }
    }
  }

  function installGestureRetry() {
    if (retryInstalled) return;
    retryInstalled = true;
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (type) {
      document.addEventListener(type, retryFromGesture, true);
    });
  }

  function removeGestureRetry() {
    if (!retryInstalled) return;
    retryInstalled = false;
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (type) {
      document.removeEventListener(type, retryFromGesture, true);
    });
  }

  function retryFromGesture() {
    if (enabled && isHome() && audio.paused) start();
  }

  function stopMusic(message) {
    audio.pause();
    setUI(false, message);
  }

  button.addEventListener('click', function () {
    enabled = !enabled;
    try { localStorage.setItem(KEY, String(enabled)); } catch (_) {}
    if (enabled) {
      if (isHome()) start();
    } else {
      removeGestureRetry();
      stopMusic('Theme music is off');
    }
  });

  audio.addEventListener('play', function () {
    setUI(true, 'Now playing — Jesus Reigns');
  });

  audio.addEventListener('pause', function () {
    if (!retryInstalled) setUI(false, 'Theme music is off');
  });

  audio.addEventListener('error', function () {
    setUI(false, 'Song file could not be loaded — please refresh');
  });

  window.addEventListener('hashchange', function () {
    if (isHome()) {
      if (enabled) start();
    } else if (!audio.paused) {
      removeGestureRetry();
      stopMusic('Music paused while you browse');
    }
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      if (!audio.paused) audio.pause();
    } else if (enabled && isHome()) {
      start();
    }
  });

  if (enabled) {
    setUI(false, 'Starting JRM theme music…');
    start();
  } else {
    setUI(false, 'Theme music is off');
  }
})();
