/* JRM Built-in Holy Bible reader — Free Use Bible API */
(function () {
  'use strict';
  const API = 'https://bible.helloao.org/api';
  const $ = id => document.getElementById(id);
  const translationSelect = $('bible-translation');
  if (!translationSelect) return;
  const bookSelect = $('bible-book');
  const chapterSelect = $('bible-chapter');
  const reading = $('bible-reading');
  const status = $('bible-status');
  const attribution = $('bible-attribution');
  const prevButton = $('bible-prev');
  const nextButton = $('bible-next');
  const bookmarkButton = $('bible-bookmark');
  const copyButton = $('bible-copy-chapter');
  const searchInput = $('bible-search');
  const CACHE = new Map();
  let translations = [];
  let books = [];
  let currentTranslation = null;
  let currentChapter = null;
  let fontSize = 1.12;

  function safeText(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function isOpenLicense(t) {
    const l = t.license;
    return !!(l && (l.publicDomain === true || (l.commercialUse === 'allowed' && l.derivatives === 'allowed')));
  }
  function languageOf(t) {
    return String(t.languageEnglishName || t.languageName || '').toLowerCase();
  }
  function findTranslation(kind) {
    if (kind === 'english') {
      return translations.find(t => t.id === 'engKJV') ||
        translations.find(t => /king james/i.test((t.englishName || '') + ' ' + (t.name || '')) && languageOf(t) === 'english');
    }
    if (kind === 'tagalog') {
      return translations.find(t => /tagalog/i.test(languageOf(t)) && isOpenLicense(t));
    }
    return translations.find(t => /cebuano/i.test(languageOf(t)) && isOpenLicense(t));
  }
  function option(label, value) {
    const el = document.createElement('option');
    el.value = value;
    el.textContent = label;
    return el;
  }
  async function getJson(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Scripture service returned ' + response.status);
    return response.json();
  }
  function setStatus(message) { status.textContent = message; }

  async function init() {
    try {
      setStatus('Loading approved Bible translations…');
      const data = await getJson(API + '/available_translations.json');
      translations = Array.isArray(data.translations) ? data.translations : [];
      const english = findTranslation('english');
      const tagalog = findTranslation('tagalog');
      const bisaya = findTranslation('bisaya');
      translationSelect.innerHTML = '';
      translationSelect.appendChild(option('English — King James Version (KJV)', english ? english.id : ''));
      translationSelect.options[0].disabled = !english;
      translationSelect.appendChild(option(tagalog ? 'Tagalog — ' + (tagalog.shortName || tagalog.englishName || tagalog.name) : 'Tagalog — awaiting an approved open translation', tagalog ? tagalog.id : 'tagalog-unavailable'));
      if (!tagalog) translationSelect.options[1].disabled = true;
      translationSelect.appendChild(option(bisaya ? 'Bisaya / Cebuano — ' + (bisaya.shortName || bisaya.englishName || bisaya.name) : 'Bisaya — approved translation not available', bisaya ? bisaya.id : 'bisaya-unavailable'));
      if (!bisaya) translationSelect.options[2].disabled = true;
      currentTranslation = english || bisaya || tagalog;
      if (!currentTranslation) throw new Error('No approved Bible translation is currently available.');
      translationSelect.value = currentTranslation.id;
      translationSelect.addEventListener('change', () => {
        currentTranslation = translations.find(t => t.id === translationSelect.value);
        loadBooks();
      });
      bookSelect.addEventListener('change', () => loadChapter(Number(chapterSelect.value) || 1));
      chapterSelect.addEventListener('change', () => loadChapter(Number(chapterSelect.value) || 1));
      prevButton.addEventListener('click', () => moveChapter(-1));
      nextButton.addEventListener('click', () => moveChapter(1));
      searchInput.addEventListener('input', renderChapter);
      $('bible-font-down').addEventListener('click', () => changeFont(-0.08));
      $('bible-font-up').addEventListener('click', () => changeFont(0.08));
      bookmarkButton.addEventListener('click', saveBookmark);
      copyButton.addEventListener('click', copyChapter);
      renderBookmarks();
      await loadBooks();
    } catch (error) {
      setStatus('The Bible reader could not connect. Please check your internet connection and try again.');
      reading.innerHTML = '<p class="bible-placeholder">Scripture could not be loaded right now. Please refresh the page.</p>';
      console.error('JRM Bible reader:', error);
    }
  }

  async function loadBooks(preferredBook, preferredChapter) {
    if (!currentTranslation) return;
    setStatus('Loading books of ' + (currentTranslation.shortName || currentTranslation.name) + '…');
    reading.innerHTML = '<p class="bible-placeholder">Loading Scripture…</p>';
    try {
      const data = await getJson(API + '/' + encodeURIComponent(currentTranslation.id) + '/books.json');
      books = Array.isArray(data.books) ? data.books : [];
      bookSelect.innerHTML = '';
      books.forEach(book => bookSelect.appendChild(option(book.commonName || book.name, book.id)));
      bookSelect.disabled = !books.length;
      const selected = books.find(b => b.id === preferredBook) || books[0];
      if (!selected) throw new Error('No books were returned for this translation.');
      bookSelect.value = selected.id;
      fillChapters(selected, preferredChapter || 1);
      await loadChapter(preferredChapter || 1);
    } catch (error) {
      setStatus('Unable to load this translation. Please choose another language or try again later.');
      console.error(error);
    }
  }
  function fillChapters(book, selected) {
    chapterSelect.innerHTML = '';
    for (let n = book.firstChapterNumber || 1; n <= book.lastChapterNumber; n++) chapterSelect.appendChild(option('Chapter ' + n, String(n)));
    chapterSelect.disabled = false;
    chapterSelect.value = String(Math.min(Math.max(selected, book.firstChapterNumber || 1), book.lastChapterNumber));
  }
  async function loadChapter(number) {
    const book = books.find(b => b.id === bookSelect.value);
    if (!book || !currentTranslation) return;
    const key = currentTranslation.id + '/' + book.id + '/' + number;
    setStatus('Loading ' + (book.commonName || book.name) + ' ' + number + '…');
    reading.innerHTML = '<p class="bible-placeholder">Loading Scripture…</p>';
    try {
      currentChapter = CACHE.get(key) || await getJson(API + '/' + encodeURIComponent(currentTranslation.id) + '/' + encodeURIComponent(book.id) + '/' + number + '.simple.json');
      CACHE.set(key, currentChapter);
      chapterSelect.value = String(number);
      searchInput.value = '';
      renderChapter();
      const licenseText = currentTranslation.licenseNotice || ((currentTranslation.englishName || currentTranslation.name || '') + ' — see translation license');
      attribution.textContent = licenseText + ' • Scripture data: Free Use Bible API (AO Lab).';
      bookmarkButton.disabled = false;
      copyButton.disabled = false;
      prevButton.disabled = !currentChapter.previousChapterReference;
      nextButton.disabled = !currentChapter.nextChapterReference;
      setStatus((book.commonName || book.name) + ' ' + number + ' • ' + currentChapter.numberOfVerses + ' verses');
    } catch (error) {
      currentChapter = null;
      reading.innerHTML = '<p class="bible-placeholder">This chapter could not be loaded. Please try again.</p>';
      setStatus('Unable to load this chapter. Check your connection and try again.');
      bookmarkButton.disabled = true;
      copyButton.disabled = true;
      console.error(error);
    }
  }
  function renderChapter() {
    if (!currentChapter || !currentChapter.chapter) return;
    const query = searchInput.value.trim().toLocaleLowerCase();
    const content = currentChapter.chapter.content || [];
    let html = '';
    content.forEach(item => {
      if (item.type === 'heading') {
        if (!query || item.text.toLocaleLowerCase().includes(query)) html += '<h3>' + safeText(item.text) + '</h3>';
      } else if (item.type === 'verse') {
        if (!query || item.text.toLocaleLowerCase().includes(query)) {
          let text = safeText(item.text).replace(/\n/g, '<br>');
          if (query) {
            const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            try { text = text.replace(new RegExp('(' + escapedQuery + ')', 'ig'), '<mark>$1</mark>'); } catch (_) {}
          }
          html += '<p class="bible-verse"><sup>' + item.number + '</sup>' + text + '</p> ';
        }
      }
    });
    reading.innerHTML = html || '<p class="bible-placeholder">No matching verses found in this chapter.</p>';
    reading.style.fontSize = fontSize + 'rem';
  }
  function changeFont(delta) {
    fontSize = Math.max(.9, Math.min(1.55, fontSize + delta));
    reading.style.fontSize = fontSize + 'rem';
  }
  function moveChapter(direction) {
    if (!currentChapter) return;
    const ref = direction > 0 ? currentChapter.nextChapterReference : currentChapter.previousChapterReference;
    if (!ref) return;
    const targetBook = books.find(b => b.id === ref.book);
    if (!targetBook) return;
    bookSelect.value = targetBook.id;
    fillChapters(targetBook, ref.chapter);
    loadChapter(ref.chapter);
  }
  function getBookmarks() {
    try { return JSON.parse(localStorage.getItem('jrm-bible-bookmarks') || '[]'); } catch (_) { return []; }
  }
  function saveBookmark() {
    if (!currentChapter) return;
    const ref = currentChapter.thisChapterReference;
    const book = books.find(b => b.id === ref.book);
    const item = { translation: currentTranslation.id, translationName: currentTranslation.shortName || currentTranslation.name, book: ref.book, bookName: book ? (book.commonName || book.name) : ref.book, chapter: ref.chapter, savedAt: new Date().toISOString() };
    const list = getBookmarks().filter(x => !(x.translation === item.translation && x.book === item.book && x.chapter === item.chapter));
    list.unshift(item);
    try { localStorage.setItem('jrm-bible-bookmarks', JSON.stringify(list.slice(0,30))); renderBookmarks(); setStatus('Reading place saved on this device.'); } catch (_) { setStatus('Your browser could not save this reading place.'); }
  }
  function renderBookmarks() {
    const host = $('bible-bookmarks');
    const list = getBookmarks();
    if (!list.length) { host.innerHTML = '<span class="bible-muted">No saved passages yet.</span>'; return; }
    host.innerHTML = list.map((x,i) => '<div class="bible-bookmark-item"><span>' + safeText(x.bookName) + ' ' + safeText(x.chapter) + ' <small>(' + safeText(x.translationName) + ')</small></span><button type="button" data-bible-bookmark="' + i + '">Open</button></div>').join('');
    host.querySelectorAll('[data-bible-bookmark]').forEach(button => button.addEventListener('click', async () => {
      const item = getBookmarks()[Number(button.dataset.bibleBookmark)];
      if (!item) return;
      const t = translations.find(x => x.id === item.translation);
      if (!t) return;
      currentTranslation = t;
      translationSelect.value = t.id;
      await loadBooks(item.book, item.chapter);
    }));
  }
  async function copyChapter() {
    if (!currentChapter) return;
    const book = books.find(b => b.id === bookSelect.value);
    const verses = (currentChapter.chapter.content || []).filter(x => x.type === 'verse').map(x => x.number + '. ' + x.text).join('\n');
    const text = (book ? book.commonName || book.name : '') + ' ' + currentChapter.chapter.number + '\n' + verses;
    try {
      await navigator.clipboard.writeText(text);
      setStatus('Chapter copied to clipboard.');
    } catch (_) { setStatus('Copy is unavailable in this browser.'); }
  }
  init();
})();