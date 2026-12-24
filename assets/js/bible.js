/* JRM built-in Holy Bible reader. KJV + public-domain Ang Dating Biblia 1905
   via GetBible; Cebuano is discovered from the open-translation catalogue. */
(function () {
  'use strict';
  const GB = 'https://api.getbible.net/v2';
  const AO = 'https://bible.helloao.org/api';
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
  const cache = new Map();
  let gbTranslations = {};
  let aoTranslations = [];
  let selected = null;
  let books = [];
  let chapters = [];
  let chapterData = null;
  let fontSize = 1.12;

  const escapeHtml = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function json(url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Bible service error: ' + response.status);
    return response.json();
  }
  function option(text, value) {
    const node = document.createElement('option');
    node.textContent = text;
    node.value = value;
    return node;
  }
  function setStatus(text) { status.textContent = text; }
  function gbLicenseOpen(t) { return /public domain|\bGPL\b/i.test(t && t.distribution_license || ''); }
  function aoLicenseOpen(t) {
    const l = t && t.license;
    return !!(l && (l.publicDomain === true || (l.commercialUse === 'allowed' && l.derivatives === 'allowed')));
  }
  function translationLabel(t) { return t.translation || t.name || t.englishName || t.abbreviation; }

  async function init() {
    try {
      setStatus('Finding available Bible translations…');
      const [gbData, aoData] = await Promise.all([
        json(GB + '/translations.json'),
        json(AO + '/available_translations.json').catch(() => ({ translations: [] }))
      ]);
      gbTranslations = gbData || {};
      aoTranslations = Array.isArray(aoData.translations) ? aoData.translations : [];
      const kjv = gbTranslations.kjv;
      const tagalog = gbTranslations.tagalog;
      translationSelect.innerHTML = '';
      const entries = [];
      if (kjv && gbLicenseOpen(kjv)) entries.push({ key:'gb:kjv', label:'English — King James Version (KJV)', data:kjv, source:'gb' });
      if (tagalog && gbLicenseOpen(tagalog)) entries.push({ key:'gb:tagalog', label:'Tagalog — Ang Dating Biblia (1905)', data:tagalog, source:'gb' });

      // Add every AO Lab translation whose machine-readable license explicitly
      // permits redistribution (public domain) or both commercial use and derivatives.
      // This intentionally excludes copyrighted/unclear-license editions.
      const openAo = aoTranslations.filter(aoLicenseOpen).sort((a,b) => {
        const languageA = a.languageEnglishName || a.languageName || '';
        const languageB = b.languageEnglishName || b.languageName || '';
        return languageA.localeCompare(languageB) ||
          String(a.englishName || a.shortName || a.name || a.id).localeCompare(String(b.englishName || b.shortName || b.name || b.id));
      });
      openAo.forEach(t => {
        const language = t.languageEnglishName || t.languageName || t.language || 'Other language';
        const version = t.shortName || t.englishName || t.name || t.id;
        entries.push({
          key:'ao:' + t.id,
          label:language + ' — ' + version + (t.abbreviation ? ' (' + t.abbreviation + ')' : ''),
          data:t,
          source:'ao'
        });
      });
      entries.forEach(entry => translationSelect.appendChild(option(entry.label, entry.key)));
      if (!entries.length) throw new Error('No public-domain or approved Bible translations were found.');
      selected = entries[0];
      translationSelect.value = selected.key;
      translationSelect.addEventListener('change', () => {
        selected = entries.find(entry => entry.key === translationSelect.value);
        loadBooks();
      });
      bookSelect.addEventListener('change', () => loadChapters(Number(bookSelect.value)));
      chapterSelect.addEventListener('change', () => loadChapter(Number(chapterSelect.value)));
      prevButton.addEventListener('click', () => move(-1));
      nextButton.addEventListener('click', () => move(1));
      searchInput.addEventListener('input', renderChapter);
      $('bible-font-down').addEventListener('click', () => changeFont(-0.08));
      $('bible-font-up').addEventListener('click', () => changeFont(0.08));
      bookmarkButton.addEventListener('click', saveBookmark);
      copyButton.addEventListener('click', copyChapter);
      renderBookmarks();
      await loadBooks();
    } catch (error) {
      setStatus('The Bible reader could not connect. Please refresh and try again.');
      reading.innerHTML = '<p class="bible-placeholder">Scripture could not be loaded right now. Please try again later.</p>';
      console.error('JRM Bible reader:', error);
    }
  }

  async function loadBooks(preferredBook, preferredChapter) {
    if (!selected) return;
    setStatus('Loading ' + translationLabel(selected.data) + ' books…');
    reading.innerHTML = '<p class="bible-placeholder">Loading Scripture…</p>';
    try {
      if (selected.source === 'gb') {
        const data = await json(GB + '/' + selected.data.abbreviation + '/books.json');
        books = Object.values(data).sort((a,b) => a.nr - b.nr).map(b => ({ id:String(b.nr), name:b.name, number:b.nr }));
      } else {
        const data = await json(AO + '/' + encodeURIComponent(selected.data.id) + '/books.json');
        books = (data.books || []).map(b => ({ id:b.id, name:b.commonName || b.name, number:b.order, chapterCount:b.numberOfChapters }));
      }
      bookSelect.innerHTML = '';
      books.forEach(book => bookSelect.appendChild(option(book.name, book.id)));
      bookSelect.disabled = !books.length;
      const chosen = books.find(b => b.id === String(preferredBook)) || books[0];
      if (!chosen) throw new Error('No books available in this translation.');
      bookSelect.value = chosen.id;
      await loadChapters(chosen.id, preferredChapter || 1);
    } catch (error) {
      setStatus('Unable to load books for this translation. Please try another translation.');
      console.error(error);
    }
  }

  async function loadChapters(bookId, preferredChapter) {
    const book = books.find(b => b.id === String(bookId));
    if (!book) return;
    try {
      if (selected.source === 'gb') {
        const data = await json(GB + '/' + selected.data.abbreviation + '/' + book.number + '/chapters.json');
        chapters = Object.keys(data).map(Number).sort((a,b) => a-b);
      } else {
        chapters = Array.from({length:book.chapterCount || 1}, (_,i) => i + 1);
      }
      chapterSelect.innerHTML = '';
      chapters.forEach(n => chapterSelect.appendChild(option('Chapter ' + n, String(n))));
      chapterSelect.disabled = !chapters.length;
      const target = chapters.includes(Number(preferredChapter)) ? Number(preferredChapter) : chapters[0];
      chapterSelect.value = String(target);
      await loadChapter(target);
    } catch (error) {
      setStatus('Unable to load chapter list. Please try again.');
      console.error(error);
    }
  }

  async function loadChapter(number) {
    const book = books.find(b => b.id === bookSelect.value);
    if (!book || !selected) return;
    const key = selected.key + '/' + book.id + '/' + number;
    setStatus('Loading ' + book.name + ' ' + number + '…');
    reading.innerHTML = '<p class="bible-placeholder">Loading Scripture…</p>';
    try {
      chapterData = cache.get(key);
      if (!chapterData) {
        const url = selected.source === 'gb'
          ? GB + '/' + selected.data.abbreviation + '/' + book.number + '/' + number + '.json'
          : AO + '/' + encodeURIComponent(selected.data.id) + '/' + encodeURIComponent(book.id) + '/' + number + '.simple.json';
        chapterData = await json(url);
        cache.set(key, chapterData);
      }
      chapterSelect.value = String(number);
      searchInput.value = '';
      renderChapter();
      const sourceNotice = selected.source === 'gb'
        ? (selected.key === 'gb:tagalog' ? 'Ang Dating Biblia (1905), Philippine Bible Society. Public Domain; source module curated by CrossWire / GetBible.' : 'King James Version (1769). CrossWire Bible Society KJV2003 Project distribution under GPL; source and license details are listed in the translation catalogue.')
        : (selected.data.licenseNotice || selected.data.englishName || selected.data.name) + ' • License details: ' + (selected.data.licenseUrl || 'see source catalogue');
      attribution.textContent = sourceNotice + ' Scripture data supplied by ' + (selected.source === 'gb' ? 'GetBible' : 'Free Use Bible API / AO Lab') + '.';
      bookmarkButton.disabled = false;
      copyButton.disabled = false;
      updateNavigation();
      const count = selected.source === 'gb' ? (chapterData.verses || []).length : (chapterData.chapter.content || []).filter(x => x.type === 'verse').length;
      setStatus(book.name + ' ' + number + ' • ' + count + ' verses');
    } catch (error) {
      chapterData = null;
      reading.innerHTML = '<p class="bible-placeholder">This chapter could not be loaded. Please try again.</p>';
      setStatus('Unable to load this chapter. Check your connection and try again.');
      bookmarkButton.disabled = true;
      copyButton.disabled = true;
      console.error(error);
    }
  }

  function getVerses() {
    if (!chapterData) return [];
    if (selected.source === 'gb') return (chapterData.verses || []).map(v => ({ number:v.verse, text:v.text }));
    return (chapterData.chapter.content || []).filter(v => v.type === 'verse').map(v => ({ number:v.number, text:v.text }));
  }
  function renderChapter() {
    if (!chapterData) return;
    const query = searchInput.value.trim().toLocaleLowerCase();
    const verses = getVerses().filter(v => !query || v.text.toLocaleLowerCase().includes(query));
    reading.innerHTML = verses.length ? verses.map(v => {
      let text = escapeHtml(v.text).replace(/\n/g, '<br>');
      if (query) {
        const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        try { text = text.replace(new RegExp('(' + escaped + ')', 'ig'), '<mark>$1</mark>'); } catch (_) {}
      }
      return '<p class="bible-verse"><sup>' + v.number + '</sup>' + text + '</p>';
    }).join('') : '<p class="bible-placeholder">No matching verses found in this chapter.</p>';
    reading.style.fontSize = fontSize + 'rem';
  }
  function changeFont(delta) {
    fontSize = Math.max(.9, Math.min(1.55, fontSize + delta));
    reading.style.fontSize = fontSize + 'rem';
  }
  function updateNavigation() {
    const bookIndex = books.findIndex(b => b.id === bookSelect.value);
    const chapterIndex = chapters.indexOf(Number(chapterSelect.value));
    prevButton.disabled = bookIndex === 0 && chapterIndex <= 0;
    nextButton.disabled = bookIndex === books.length - 1 && chapterIndex >= chapters.length - 1;
  }
  async function move(direction) {
    let bookIndex = books.findIndex(b => b.id === bookSelect.value);
    let chapterIndex = chapters.indexOf(Number(chapterSelect.value));
    chapterIndex += direction;
    if (chapterIndex < 0) {
      bookIndex--;
      if (bookIndex < 0) return;
      bookSelect.value = books[bookIndex].id;
      await loadChapters(books[bookIndex].id, Number.MAX_SAFE_INTEGER);
      const last = chapters[chapters.length - 1];
      chapterSelect.value = String(last);
      await loadChapter(last);
    } else if (chapterIndex >= chapters.length) {
      bookIndex++;
      if (bookIndex >= books.length) return;
      bookSelect.value = books[bookIndex].id;
      await loadChapters(books[bookIndex].id, 1);
    } else {
      const next = chapters[chapterIndex];
      chapterSelect.value = String(next);
      await loadChapter(next);
    }
  }
  function getBookmarks() {
    try { return JSON.parse(localStorage.getItem('jrm-bible-bookmarks') || '[]'); } catch (_) { return []; }
  }
  function saveBookmark() {
    if (!chapterData) return;
    const item = { key:selected.key, label:selected.label, book:bookSelect.value, chapter:Number(chapterSelect.value) };
    const list = getBookmarks().filter(x => !(x.key === item.key && x.book === item.book && x.chapter === item.chapter));
    list.unshift(item);
    try {
      localStorage.setItem('jrm-bible-bookmarks', JSON.stringify(list.slice(0,30)));
      renderBookmarks();
      setStatus('Reading place saved on this device.');
    } catch (_) { setStatus('Your browser could not save this reading place.'); }
  }
  function renderBookmarks() {
    const host = $('bible-bookmarks');
    const list = getBookmarks();
    if (!list.length) { host.innerHTML = '<span class="bible-muted">No saved passages yet.</span>'; return; }
    host.innerHTML = list.map((x,i) => '<div class="bible-bookmark-item"><span>' + escapeHtml(x.label) + ' • ' + escapeHtml(x.book) + ' ' + escapeHtml(x.chapter) + '</span><button type="button" data-bible-bookmark="' + i + '">Open</button></div>').join('');
    host.querySelectorAll('[data-bible-bookmark]').forEach(button => button.addEventListener('click', async () => {
      const item = getBookmarks()[Number(button.dataset.bibleBookmark)];
      const entry = item && (item.key.startsWith('gb:') ? {
        key:item.key, label:item.label, source:'gb', data:gbTranslations[item.key.slice(3)]
      } : {
        key:item.key, label:item.label, source:'ao', data:aoTranslations.find(t => 'ao:' + t.id === item.key)
      });
      if (!entry || !entry.data) return;
      selected = entry;
      translationSelect.value = entry.key;
      await loadBooks(item.book, item.chapter);
    }));
  }
  async function copyChapter() {
    if (!chapterData) return;
    const book = books.find(b => b.id === bookSelect.value);
    const text = (book ? book.name : '') + ' ' + chapterSelect.value + '\n' +
      getVerses().map(v => v.number + '. ' + v.text).join('\n');
    try { await navigator.clipboard.writeText(text); setStatus('Chapter copied to clipboard.'); }
    catch (_) { setStatus('Copy is unavailable in this browser.'); }
  }
  init();
})();