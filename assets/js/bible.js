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
  let translationEntries = [];
  let allTranslationEntries = [];
  let bibleSb = null;
  let bibleUser = null;
  let highlightRows = [];
  const highlightKey = (r) => [r.translation_key,r.book_name,r.chapter,r.verse].join('|');
  let gbTranslations = {};
  let aoTranslations = [];
  let selected = null;
  let books = [];
  let selectedBookId = '';
  let chapters = [];
  let selectedChapterNumber = '';
  let chapterData = null;
  let fontSize = 1.12;
  let booksRequestId = 0;
  let chaptersRequestId = 0;
  let chapterRequestId = 0;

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
      entries.sort((a,b) => {
        const lang = e => e.source === 'gb' ? (e.key === 'gb:kjv' ? 'eng' : 'tgl') : (e.data.language || 'zzz');
        const rank = code => code === 'eng' ? 0 : code === 'tgl' ? 1 : code === 'ceb' ? 2 : 3;
        return rank(lang(a)) - rank(lang(b)) || a.label.localeCompare(b.label);
      });
      translationEntries = entries;
      allTranslationEntries = entries.slice();
      renderTranslationOptions('');
      const translationSearch = $('bible-translation-search');
      if (translationSearch) translationSearch.addEventListener('input', () => renderTranslationOptions(translationSearch.value));
      initBibleHighlights();
      if (!entries.length) throw new Error('No public-domain or approved Bible translations were found.');
      selected = entries[0];
      translationSelect.value = selected.key;
      translationSelect.addEventListener('change', () => {
        const entry = entries.find(item => item.key === translationSelect.value);
        if (!entry) return;
        selected = entry;
        loadBooks();
      });
      bookSelect.addEventListener('change', () => {
        selectedBookId = String(bookSelect.value || '');
        if (selectedBookId) loadChapters(Number(selectedBookId));
      });
      const bookSearch = $('bible-book-search');
      if (bookSearch) bookSearch.addEventListener('input', () => {
        renderBookNavigator();
        const activeBook = String(bookSelect.value || '');
        if (!activeBook || activeBook !== String(selectedBookId)) {
          selectedBookId = '';
          selectedChapterNumber = '';
          chapters = [];
          chapterData = null;
          $('bible-chapters-panel').hidden = true;
        }
      });
      const testamentTabs = document.querySelectorAll('[data-bible-testament]');
      testamentTabs.forEach(button => button.addEventListener('click', () => {
        testamentTabs.forEach(tab => {
          const active = tab === button;
          tab.classList.toggle('is-active', active);
          tab.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        selectedBookId = '';
        selectedChapterNumber = '';
        chapters = [];
        chapterData = null;
        $('bible-chapters-panel').hidden = true;
        renderBookNavigator(false);
      }));
      const bookButtons = $('bible-book-buttons');
      if (bookButtons) bookButtons.addEventListener('click', event => {
        const button = event.target.closest('[data-bible-book]');
        if (!button) return;
        const bookId = String(button.dataset.bibleBook);
        bookSelect.value = bookId;
        selectedBookId = bookId;
        bookButtons.querySelectorAll('[data-bible-book]').forEach(item => {
          const active = item === button;
          item.classList.toggle('is-current', active);
          item.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        loadChapters(bookId);
      });
      const chapterButtons = $('bible-chapter-grid');
      if (chapterButtons) chapterButtons.addEventListener('click', event => {
        const button = event.target.closest('[data-bible-chapter]');
        if (!button) return;
        const number = String(button.dataset.bibleChapter);
        chapterSelect.value = number;
        selectedChapterNumber = number;
        chapterButtons.querySelectorAll('[data-bible-chapter]').forEach(item => {
          const active = item === button;
          item.classList.toggle('is-current', active);
          item.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        loadChapter(Number(number));
      });
      bookSelect.addEventListener('change', () => {
        selectedBookId = String(bookSelect.value || '');
        if (selectedBookId) loadChapters(Number(selectedBookId));
      });
      chapterSelect.addEventListener('change', () => {
        selectedChapterNumber = String(chapterSelect.value || '');
        if (selectedChapterNumber) loadChapter(Number(selectedChapterNumber));
      });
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

  function renderTranslationOptions(query) {
    const q = String(query || '').trim().toLocaleLowerCase();
    const filtered = !q ? allTranslationEntries : allTranslationEntries.filter(e =>
      e.label.toLocaleLowerCase().includes(q) ||
      String(e.data.language || e.data.languageEnglishName || '').toLocaleLowerCase().includes(q) ||
      String(e.data.abbreviation || '').toLocaleLowerCase().includes(q)
    );
    const current = selected && selected.key;
    translationSelect.innerHTML = '';
    if (!filtered.length) {
      translationSelect.appendChild(option('No openly licensed match — try another search', ''));
      translationSelect.disabled = true;
      return;
    }
    translationSelect.disabled = false;
    if (!filtered.some(e => e.key === current)) {
      translationSelect.appendChild(option('Choose a matching translation…', ''));
    }
    filtered.forEach(entry => translationSelect.appendChild(option(entry.label,entry.key)));
    // Searching only filters the list. It must never switch the Bible version
    // until the reader explicitly chooses a result.
    translationSelect.value = filtered.some(e => e.key === current) ? current : '';
  }

  async function loadBooks(preferredBook, preferredChapter) {
    if (!selected) return;
    const requestId = ++booksRequestId;
    ++chaptersRequestId;
    ++chapterRequestId;
    const translationKey = selected.key;
    setStatus('Loading ' + translationLabel(selected.data) + ' books…');
    reading.innerHTML = '<p class="bible-placeholder">Loading Scripture…</p>';
    try {
      if (selected.source === 'gb') {
        const data = await json(GB + '/' + selected.data.abbreviation + '/books.json');
        if (requestId !== booksRequestId || selected.key !== translationKey) return;
        books = Object.values(data).sort((a,b) => a.nr - b.nr).map(b => ({ id:String(b.nr), name:b.name, number:b.nr }));
      } else {
        const data = await json(AO + '/' + encodeURIComponent(selected.data.id) + '/books.json');
        if (requestId !== booksRequestId || selected.key !== translationKey) return;
        books = (data.books || []).map(b => ({ id:b.id, name:b.commonName || b.name, number:b.order, chapterCount:b.numberOfChapters }));
      }
      if (requestId !== booksRequestId || selected.key !== translationKey) return;
      bookSelect.innerHTML = '';
      books.forEach(book => bookSelect.appendChild(option(book.name, book.id)));
      bookSelect.disabled = !books.length;
      const chosen = books.find(b => b.id === String(preferredBook)) || books[0];
      if (!chosen) throw new Error('No books available in this translation.');
      bookSelect.value = chosen.id;
      selectedBookId = String(chosen.id);
      renderBookNavigator();
      await loadChapters(chosen.id, preferredChapter || 1);
    } catch (error) {
      if (requestId !== booksRequestId || selected.key !== translationKey) return;
      setStatus('Unable to load books for this translation. Please try another translation.');
      console.error(error);
    }
  }

  function renderBookNavigator() {
    const host = $('bible-book-grid');
    const buttons = $('bible-book-buttons');
    if (!host || !buttons) return;
    const query = String(($('bible-book-search') || {}).value || '').trim().toLocaleLowerCase();
    const activeTab = document.querySelector('[data-bible-testament].is-active');
    const testament = activeTab ? activeTab.dataset.bibleTestament : 'all';
    const visible = books.filter(book => {
      const number = Number(book.number);
      const matchesTestament = testament === 'all' || (testament === 'old' ? number <= 39 : number > 39);
      return matchesTestament && book.name.toLocaleLowerCase().includes(query);
    });
    if (!visible.length) {
      host.textContent = 'No matching books.';
      buttons.innerHTML = '<p class="bible-muted">Try another search or testament.</p>';
      return;
    }
    const current = String(bookSelect.value || selectedBookId || '');
    bookSelect.innerHTML = '';
    visible.forEach(book => bookSelect.appendChild(option(book.name, book.id)));
    const currentVisible = visible.some(book => String(book.id) === current);
    if (currentVisible) bookSelect.value = current;
    else bookSelect.value = '';
    buttons.innerHTML = visible.map(book => {
      const active = String(book.id) === current;
      return '<button type="button" class="bible-book-button'+(active?' is-current':'')+'" data-bible-book="'+escapeHtml(book.id)+'" aria-pressed="'+(active?'true':'false')+'">'+escapeHtml(book.name)+'</button>';
    }).join('');
    host.textContent = visible.length + ' books';
  }

  function renderChapterOptions() {
    const host = $('bible-chapter-grid');
    const panel = $('bible-chapters-panel');
    if (!host || !panel) return;
    const book = books.find(item => String(item.id) === String(bookSelect.value || selectedBookId));
    if (!book || !chapters.length) {
      panel.hidden = true;
      host.innerHTML = '';
      return;
    }
    panel.hidden = false;
    $('bible-chapters-title').textContent = book.name + ' — Chapters';
    const current = String(chapterSelect.value || selectedChapterNumber || '');
    chapterSelect.innerHTML = '';
    chapters.forEach(number => chapterSelect.appendChild(option('Chapter ' + number, String(number))));
    chapterSelect.disabled = false;
    if (chapters.some(number => String(number) === current)) chapterSelect.value = current;
    host.innerHTML = chapters.map(number => {
      const active = String(number) === current;
      return '<button type="button" class="bible-chapter-button'+(active?' is-current':'')+'" data-bible-chapter="'+number+'" aria-pressed="'+(active?'true':'false')+'">'+number+'</button>';
    }).join('');
  }

  async function loadChapters(bookId, preferredChapter) {
    const requestId = ++chaptersRequestId;
    ++chapterRequestId;
    const translationKey = selected && selected.key;
    const book = books.find(b => b.id === String(bookId));
    if (!book) return;
    try {
      let nextChapters;
      if (selected.source === 'gb') {
        const data = await json(GB + '/' + selected.data.abbreviation + '/' + book.number + '/chapters.json');
        nextChapters = Object.keys(data).map(Number).sort((a,b) => a-b);
      } else {
        nextChapters = Array.from({length:book.chapterCount || 1}, (_,i) => i + 1);
      }
      if (requestId !== chaptersRequestId || selected.key !== translationKey || bookSelect.value !== String(bookId)) return;
      chapters = nextChapters;
      selectedChapterNumber = '';
      renderChapterOptions();
      const requestedChapter = Number(preferredChapter);
      const target = chapters.includes(requestedChapter) ? requestedChapter : chapters[0];
      chapterSelect.value = String(target);
      selectedChapterNumber = String(target);
      renderChapterOptions();
      await loadChapter(target);
    } catch (error) {
      if (requestId !== chaptersRequestId || selected.key !== translationKey) return;
      setStatus('Unable to load chapter list. Please try again.');
      console.error(error);
    }
  }

  async function loadChapter(number) {
    const requestId = ++chapterRequestId;
    const book = books.find(b => b.id === bookSelect.value);
    if (!book || !selected) return;
    const translationKey = selected.key;
    const bookId = book.id;
    const key = translationKey + '/' + book.id + '/' + number;
    setStatus('Loading ' + book.name + ' ' + number + '…');
    reading.innerHTML = '<p class="bible-placeholder">Loading Scripture…</p>';
    try {
      let result = cache.get(key);
      if (!result) {
        const url = selected.source === 'gb'
          ? GB + '/' + selected.data.abbreviation + '/' + book.number + '/' + number + '.json'
          : AO + '/' + encodeURIComponent(selected.data.id) + '/' + encodeURIComponent(book.id) + '/' + number + '.simple.json';
        result = await json(url);
        cache.set(key, result);
      }
      if (requestId !== chapterRequestId || selected.key !== translationKey || bookSelect.value !== String(bookId) || chapterSelect.value !== String(number)) return;
      chapterData = result;
      chapterSelect.value = String(number);
      renderChapterOptions();
      selectedChapterNumber = String(number);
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
      if (requestId !== chapterRequestId || selected.key !== translationKey) return;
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
      const row = {translation_key:selected.key,book_name:(books.find(b => b.id === bookSelect.value) || {}).name || '',chapter:Number(chapterSelect.value),verse:Number(v.number)};
      const saved = highlightRows.some(x => highlightKey(x) === highlightKey(row));
      return '<p class="bible-verse'+(saved?' is-highlighted':'')+'"><sup>' + v.number + '</sup>' + text +
        '<button type="button" class="bible-highlight-toggle" data-bible-highlight="'+v.number+'" aria-label="'+(saved?'Remove highlight':'Highlight verse')+'" title="'+(saved?'Remove highlight':'Highlight verse')+'"><i class="fa-solid fa-highlighter"></i></button></p>';
    }).join('') : '<p class="bible-placeholder">No matching verses found in this chapter.</p>';
    reading.style.fontSize = fontSize + 'rem';
    renderBookNavigator();
  }
  function initBibleHighlights() {
    const cfg = window.JRM_CONFIG;
    if (!cfg || !window.supabase) return;
    bibleSb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey);
    bibleSb.auth.getSession().then(({data}) => {
      bibleUser = data.session ? data.session.user : null;
      refreshHighlights();
    });
    bibleSb.auth.onAuthStateChange((_event, session) => {
      bibleUser = session ? session.user : null;
      refreshHighlights();
    });
    reading.addEventListener('click', async event => {
      const button = event.target.closest('[data-bible-highlight]');
      if (!button) return;
      const verseNumber = Number(button.dataset.bibleHighlight);
      const verse = getVerses().find(v => Number(v.number) === verseNumber);
      const book = books.find(b => b.id === bookSelect.value);
      if (!verse || !book) return;
      if (!bibleUser) {
        setStatus('Sign in to save highlighted verses to your account.');
        const authButton = document.querySelector('[data-auth-open]');
        if (authButton) authButton.click();
        return;
      }
      const row = {translation_key:selected.key,book_name:book.name,chapter:Number(chapterSelect.value),verse:verseNumber};
      const existing = highlightRows.find(x => highlightKey(x) === highlightKey(row));
      let result;
      if (existing) result = await bibleSb.from('member_bible_highlights').delete().eq('id',existing.id);
      else result = await bibleSb.from('member_bible_highlights').upsert({
        user_id:bibleUser.id,translation_key:row.translation_key,book_name:row.book_name,
        chapter:row.chapter,verse:row.verse,verse_text:verse.text,color:'gold'
      },{onConflict:'user_id,translation_key,book_name,chapter,verse'});
      if (result.error) { setStatus('Could not save this highlight. Please try again.'); return; }
      await refreshHighlights();
      setStatus(existing ? 'Verse highlight removed.' : 'Verse highlighted and saved to your account.');
    });
  }
  async function refreshHighlights() {
    if (!bibleSb || !bibleUser) {
      highlightRows = [];
      renderSavedHighlights();
      if (chapterData) renderChapter();
      return;
    }
    const {data,error} = await bibleSb.from('member_bible_highlights').select('*').order('created_at',{ascending:false}).limit(300);
    if (error) { console.warn('JRM Bible highlights:',error); return; }
    highlightRows = data || [];
    renderSavedHighlights();
    if (chapterData) renderChapter();
  }
  function renderSavedHighlights() {
    const host = $('bible-highlights');
    if (!host) return;
    if (!bibleUser) { host.innerHTML = '<span class="bible-muted">Sign in to save highlighted verses across devices.</span>'; return; }
    if (!highlightRows.length) { host.innerHTML = '<span class="bible-muted">No highlighted verses yet. Tap the highlighter beside a verse.</span>'; return; }
    host.innerHTML = highlightRows.map(row =>
      '<div class="bible-highlight-item"><button type="button" data-highlight-open="'+escapeHtml(row.id)+'"><strong>'+escapeHtml(row.book_name)+' '+row.chapter+':'+row.verse+'</strong><span>'+escapeHtml(row.verse_text)+'</span></button><button type="button" data-highlight-remove="'+escapeHtml(row.id)+'" aria-label="Remove highlight">×</button></div>'
    ).join('');
    host.querySelectorAll('[data-highlight-open]').forEach(button => button.addEventListener('click', async () => {
      const row = highlightRows.find(x => x.id === button.dataset.highlightOpen);
      if (!row) return;
      const entry = translationEntries.find(x => x.key === row.translation_key);
      if (!entry) return;
      selected = entry;
      translationSelect.value = entry.key;
      await loadBooks();
      const book = books.find(x => x.name === row.book_name);
      if (book) {
        bookSelect.value = book.id;
        await loadChapters(book.id,row.chapter);
      }
    }));
    host.querySelectorAll('[data-highlight-remove]').forEach(button => button.addEventListener('click', async () => {
      const row = highlightRows.find(x => x.id === button.dataset.highlightRemove);
      if (!row || !bibleSb) return;
      const {error} = await bibleSb.from('member_bible_highlights').delete().eq('id',row.id);
      if (!error) await refreshHighlights();
    }));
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