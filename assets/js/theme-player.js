/* JRM Home theme song player: auto-attempt on Home and retry after the first visitor gesture. */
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
      setUI(true, 'Now playing — Jesus Reigns');
      removeGestureRetry();
    } catch (error) {
      if (error && error.name === 'NotAllowedError') {
        setUI(false, 'Ready to play — music starts after your first tap');
        installGestureRetry();
      } else {
        setUI(false, 'Theme song is ready — please try again');
      }
    }
  }

  function installGestureRetry() {
    if (retryInstalled) return;
    retryInstalled = true;
    document.addEventListener('pointerdown', retryFromGesture, true);
    document.addEventListener('keydown', retryFromGesture, true);
    document.addEventListener('touchstart', retryFromGesture, true);
  }

  function removeGestureRetry() {
    if (!retryInstalled) return;
    retryInstalled = false;
    document.removeEventListener('pointerdown', retryFromGesture, true);
    document.removeEventListener('keydown', retryFromGesture, true);
    document.removeEventListener('touchstart', retryFromGesture, true);
  }

  function retryFromGesture() {
    if (enabled && isHome() && audio.paused) start();
  }

  function stopByPreference() {
    audio.pause();
    setUI(false, 'Theme music is off');
  }

  button.addEventListener('click', function () {
    enabled = !enabled;
    try { localStorage.setItem(KEY, String(enabled)); } catch (_) {}
    if (enabled) start();
    else stopByPreference();
  });

  audio.addEventListener('play', function () {
    setUI(true, 'Now playing — Jesus Reigns');
  });

  audio.addEventListener('error', function () {
    setUI(false, 'Song file could not be loaded — please refresh');
  });

  function onRoute() {
    if (isHome()) {
      if (enabled) start();
    } else if (!audio.paused) {
      audio.pause();
      setUI(false, 'Music paused while you browse');
    }
  }

  window.addEventListener('hashchange', onRoute);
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
