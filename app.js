'use strict';

const DB_NAME = 'works-diary-db';
const DB_VERSION = 1;
const RECORD_STORE = 'records';
const META_STORE = 'meta';
const SETTINGS_KEY = 'settings';
const BACKUP_VERSION = 1;
const GENRES = { novel: '小説', movie: '映画', anime: 'アニメ' };

let db = null;
let records = [];
let settings = { theme: 'yellow', lastBackupAt: null };
let currentView = 'record';
let recordOriginView = 'record';
let calendarMonth = firstOfMonth(new Date());
let selectedDateKey = toDateKey(new Date());
let listGenre = 'all';
let lastTap = { key: null, at: 0 };
let toastTimer = null;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

function clearChildren(element) {
  while (element.firstChild) element.removeChild(element.firstChild);
}

function toDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function parseDateKey(key) {
  const [y, m, d] = String(key).split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}
function firstOfMonth(date) { return new Date(date.getFullYear(), date.getMonth(), 1, 12, 0, 0, 0); }
function addMonths(date, amount) { return new Date(date.getFullYear(), date.getMonth() + amount, 1, 12, 0, 0, 0); }
function addDays(date, amount) { const d = new Date(date); d.setDate(d.getDate() + amount); return d; }
function monthLabel(date) { return `${date.getFullYear()}年${date.getMonth() + 1}月`; }
function dateLabel(key) {
  const d = parseDateKey(key);
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}
function shortDateLabel(key) {
  const d = parseDateKey(key);
  return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
}
function safeText(value) { return String(value == null ? '' : value); }
function formatRating(value) { return Number(value).toFixed(1); }
function nowIso() { return new Date().toISOString(); }
function randomId() {
  if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(RECORD_STORE)) {
        const store = database.createObjectStore(RECORD_STORE, { keyPath: 'id' });
        store.createIndex('date', 'date', { unique: false });
        store.createIndex('genre', 'genre', { unique: false });
      }
      if (!database.objectStoreNames.contains(META_STORE)) database.createObjectStore(META_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDBを開けませんでした'));
  });
}

function idbGetAll(storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}
function idbGet(storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function idbPut(storeName, value, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    if (key === undefined) store.put(value); else store.put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
function idbDelete(storeName, key) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
function idbClear(storeName) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function loadData() {
  db = await openDb();
  records = (await idbGetAll(RECORD_STORE)).map(normalizeRecord);
  settings = Object.assign({}, settings, (await idbGet(META_STORE, SETTINGS_KEY)) || {});
}
function normalizeRecord(raw = {}) {
  const rating = Number(raw.rating);
  return {
    id: safeText(raw.id || randomId()),
    date: /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : toDateKey(new Date()),
    genre: GENRES[raw.genre] ? raw.genre : 'novel',
    title: safeText(raw.title).slice(0, 160),
    author: safeText(raw.author).slice(0, 120),
    rating: Number.isFinite(rating) ? Math.max(0, Math.min(5, Math.round(rating * 2) / 2)) : 0,
    note: safeText(raw.note).slice(0, 240),
    createdAt: raw.createdAt || nowIso(),
    updatedAt: raw.updatedAt || nowIso()
  };
}

async function saveSettings() {
  await idbPut(META_STORE, Object.assign({}, settings, { updatedAt: nowIso() }), SETTINGS_KEY);
}

function applyTheme(theme) {
  const next = ['yellow', 'blue', 'black'].includes(theme) ? theme : 'yellow';
  settings.theme = next;
  document.body.dataset.theme = next;
  const colors = { yellow: '#f0c93d', blue: '#66b8e6', black: '#111111' };
  $('#themeColorMeta').setAttribute('content', colors[next]);
  $$('[data-theme-option]').forEach(btn => btn.classList.toggle('is-active', btn.dataset.themeOption === next));
}

function navigate(view) {
  currentView = view;
  document.body.setAttribute('data-view', view);
  $$('.view').forEach(el => el.classList.toggle('is-visible', el.id === `view-${view}`));
  $$('.nav-button').forEach(btn => btn.classList.toggle('is-active', btn.dataset.nav === view));
  var fab = $('#newRecordButton');
  var hideFab = view === 'record';
  fab.hidden = hideFab;
  fab.style.display = hideFab ? 'none' : 'flex';
  if (view === 'calendar') renderCalendar();
  if (view === 'records') renderRecordList();
  if (view === 'settings') renderSettings();
  window.scrollTo(0, 0);
}

function recordsForDate(dateKey) {
  return records.filter(r => r.date === dateKey).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function renderCalendar() {
  $('#monthTitle').textContent = monthLabel(calendarMonth);
  const grid = $('#calendarGrid');
  clearChildren(grid);
  const first = firstOfMonth(calendarMonth);
  const start = addDays(first, -first.getDay());
  const todayKey = toDateKey(new Date());

  for (let i = 0; i < 42; i++) {
    const date = addDays(start, i);
    const key = toDateKey(date);
    const dayRecords = recordsForDate(key);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'day-cell';
    button.dataset.date = key;
    button.setAttribute('aria-label', `${dateLabel(key)}${dayRecords.length ? `、記録${dayRecords.length}件` : ''}`);
    if (date.getMonth() !== calendarMonth.getMonth()) button.classList.add('is-outside');
    if (key === todayKey) button.classList.add('is-today');
    if (key === selectedDateKey) button.classList.add('is-selected');

    const num = document.createElement('span');
    num.className = 'day-number';
    num.textContent = String(date.getDate());
    button.append(num);

    if (dayRecords.length) {
      const dots = document.createElement('span');
      dots.className = 'record-dots';
      dayRecords.slice(0, 3).forEach(record => {
        const dot = document.createElement('i');
        dot.className = `record-dot ${record.genre}`;
        dots.append(dot);
      });
      if (dayRecords.length > 3) {
        const more = document.createElement('b');
        more.className = 'more-dot';
        more.textContent = '+';
        dots.append(more);
      }
      button.append(dots);
    }
    grid.append(button);
  }
  renderSelectedDay();
}

function handleCalendarTap(key) {
  const now = Date.now();
  if (lastTap.key === key && now - lastTap.at < 380) {
    lastTap = { key: null, at: 0 };
    selectedDateKey = key;
    openRecordEditor({ date: key });
    return;
  }
  lastTap = { key, at: now };
  selectedDateKey = key;
  const d = parseDateKey(key);
  if (d.getMonth() !== calendarMonth.getMonth() || d.getFullYear() !== calendarMonth.getFullYear()) calendarMonth = firstOfMonth(d);
  renderCalendar();
}

function renderSelectedDay() {
  const panel = $('#selectedDayPanel');
  const dayRecords = recordsForDate(selectedDateKey);
  clearChildren(panel);

  const head = document.createElement('div');
  head.className = 'selected-day-head';
  const h2 = document.createElement('h2');
  h2.textContent = dateLabel(selectedDateKey);
  const small = document.createElement('small');
  small.textContent = `${dayRecords.length}件`;
  head.append(h2, small);
  panel.append(head);

  if (!dayRecords.length) {
    const empty = document.createElement('button');
    empty.type = 'button';
    empty.className = 'empty-panel';
    empty.innerHTML = '<b>この日の記録はありません</b>二度タップ、または「＋ 記録」から追加できます。';
    empty.addEventListener('click', () => openRecordEditor({ date: selectedDateKey }));
    panel.append(empty);
    return;
  }

  const list = document.createElement('div');
  list.className = 'day-records';
  dayRecords.forEach(record => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'mini-record';
    const badge = document.createElement('span');
    badge.className = `genre-badge ${record.genre}`;
    badge.textContent = GENRES[record.genre];
    const title = document.createElement('strong');
    title.textContent = record.title;
    const rating = document.createElement('span');
    rating.className = 'rating';
    rating.textContent = `★ ${formatRating(record.rating)}`;
    item.append(badge, title, rating);
    item.addEventListener('click', () => openRecordEditor(record));
    list.append(item);
  });
  panel.append(list);
}

function syncFilterOptions() {
  const yearSelect = $('#yearFilter');
  const currentYear = yearSelect.value;
  const years = Array.from(new Set(records.map(r => r.date.slice(0, 4)))).sort((a, b) => b.localeCompare(a));
  yearSelect.innerHTML = '<option value="all">すべて</option>' + years.map(y => `<option value="${y}">${y}年</option>`).join('');
  if (Array.from(yearSelect.options).some(o => o.value === currentYear)) yearSelect.value = currentYear;

  const authorSelect = $('#authorFilter');
  const currentAuthor = authorSelect.value;
  const authors = Array.from(new Set(records.filter(r => r.genre === 'novel' && r.author.trim()).map(r => r.author.trim()))).sort((a,b) => a.localeCompare(b,'ja'));
  clearChildren(authorSelect);
  authorSelect.appendChild(new Option('すべて', 'all'));
  authors.forEach(a => authorSelect.appendChild(new Option(a, a)));
  if (Array.from(authorSelect.options).some(o => o.value === currentAuthor)) authorSelect.value = currentAuthor;
}

function getFilteredRecords() {
  const q = $('#searchInput').value.trim().toLocaleLowerCase('ja');
  const author = $('#authorFilter').value;
  const year = $('#yearFilter').value;
  const month = $('#monthFilter').value;
  const sortField = $('#sortField').value;
  const direction = $('#sortDirection').value === 'asc' ? 1 : -1;

  return records.filter(record => {
    if (listGenre !== 'all' && record.genre !== listGenre) return false;
    if (listGenre === 'novel' && author !== 'all' && record.author !== author) return false;
    if (year !== 'all' && record.date.slice(0, 4) !== year) return false;
    if (month !== 'all' && record.date.slice(5, 7) !== month) return false;
    if (q) {
      const haystack = `${record.title}\n${record.author}\n${record.note}`.toLocaleLowerCase('ja');
      if (!haystack.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    let cmp = 0;
    if (sortField === 'rating') cmp = a.rating - b.rating || a.date.localeCompare(b.date);
    else cmp = a.date.localeCompare(b.date) || a.updatedAt.localeCompare(b.updatedAt);
    return cmp * direction;
  });
}

function renderRecordList() {
  syncFilterOptions();
  $('#authorFilterWrap').hidden = listGenre !== 'novel';
  $$('.genre-tab').forEach(btn => btn.classList.toggle('is-active', btn.dataset.genre === listGenre));
  const filtered = getFilteredRecords();
  $('#listSummary').textContent = `${filtered.length}件の記録`;
  const list = $('#recordList');
  clearChildren(list);

  if (!filtered.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-panel';
    empty.innerHTML = '<b>該当する記録はありません</b>条件を変えるか、新しい記録を追加してください。';
    list.append(empty);
    return;
  }

  filtered.forEach(record => {
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'record-card';
    const top = document.createElement('div');
    top.className = 'record-card-top';
    const badge = document.createElement('span');
    badge.className = `genre-badge ${record.genre}`;
    badge.textContent = GENRES[record.genre];
    const rating = document.createElement('span');
    rating.className = 'rating';
    rating.textContent = `★ ${formatRating(record.rating)}`;
    top.append(badge, rating);
    const title = document.createElement('h3');
    title.textContent = record.title;
    const meta = document.createElement('p');
    meta.className = 'meta';
    meta.textContent = `${shortDateLabel(record.date)}${record.genre === 'novel' && record.author ? ` ・ ${record.author}` : ''}`;
    card.append(top, title, meta);
    if (record.note) {
      const note = document.createElement('p');
      note.className = 'note';
      note.textContent = record.note;
      card.append(note);
    }
    card.addEventListener('click', () => openRecordEditor(record));
    list.append(card);
  });
}

function renderSettings() {
  applyTheme(settings.theme);
  $('#settingsRecordCount').textContent = `${records.length}件`;
  const updatedTimes = records.map(r => r.updatedAt).sort();
  const latest = updatedTimes.length ? updatedTimes[updatedTimes.length - 1] : null;
  $('#settingsLastUpdated').textContent = latest ? new Date(latest).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  $('#backupStatus').textContent = settings.lastBackupAt ? `最終バックアップ：${new Date(settings.lastBackupAt).toLocaleString('ja-JP', { dateStyle: 'medium', timeStyle: 'short' })}` : 'バックアップはまだ作成されていません。';
}

function fillRatingOptions() {
  const select = $('#recordRating');
  for (let i = 0; i <= 10; i++) {
    const value = i / 2;
    select.append(new Option(value.toFixed(1), String(value)));
  }
}
function syncAuthorField() {
  const isNovel = $('#recordGenre').value === 'novel';
  $('#authorField').hidden = !isNovel;
  if (!isNovel) $('#recordAuthor').value = '';
}
function updateNoteCount() { $('#noteCount').textContent = `${$('#recordNote').value.length} / 240`; }

function fillRecordForm(recordOrSeed = {}) {
  const existing = recordOrSeed.id ? normalizeRecord(recordOrSeed) : null;
  $('#recordId').value = (existing && existing.id) || '';
  $('#recordDate').value = (existing && existing.date) || recordOrSeed.date || toDateKey(new Date());
  $('#recordGenre').value = (existing && existing.genre) || 'novel';
  $('#recordTitle').value = (existing && existing.title) || '';
  $('#recordAuthor').value = (existing && existing.author) || '';
  $('#recordRating').value = String(existing && existing.rating != null ? existing.rating : 0);
  $('#recordNote').value = (existing && existing.note) || '';
  $('#dialogTitle').textContent = existing ? '記録を編集' : '新しい記録';
  $('#deleteRecord').hidden = !existing;
  syncAuthorField();
  updateNoteCount();
}

function openRecordEditor(recordOrSeed = {}) {
  recordOriginView = currentView;
  fillRecordForm(recordOrSeed);
  navigate('record');
  requestAnimationFrame(() => $('#recordTitle').focus());
}

function startNewRecord(date = toDateKey(new Date())) {
  recordOriginView = 'record';
  fillRecordForm({ date });
  navigate('record');
}

async function saveRecordFromForm(event) {
  event.preventDefault();
  const id = $('#recordId').value || randomId();
  const old = records.find(r => r.id === id);
  const record = normalizeRecord({
    id,
    date: $('#recordDate').value,
    genre: $('#recordGenre').value,
    title: $('#recordTitle').value.trim(),
    author: $('#recordGenre').value === 'novel' ? $('#recordAuthor').value.trim() : '',
    rating: Number($('#recordRating').value),
    note: $('#recordNote').value.trim(),
    createdAt: (old && old.createdAt) || nowIso(),
    updatedAt: nowIso()
  });
  if (!record.title) return;
  await idbPut(RECORD_STORE, record);
  records = records.filter(r => r.id !== id).concat(record);
  selectedDateKey = record.date;
  calendarMonth = firstOfMonth(parseDateKey(record.date));
  const returnView = recordOriginView;
  renderCalendar();
  if (returnView && returnView !== 'record') navigate(returnView);
  else startNewRecord();
  showToast('保存しました');
}

async function deleteCurrentRecord() {
  const id = $('#recordId').value;
  if (!id) return;
  const record = records.find(r => r.id === id);
  if (!record) return;
  if (!confirm(`「${record.title}」を削除しますか？`)) return;
  await idbDelete(RECORD_STORE, id);
  records = records.filter(r => r.id !== id);
  const returnView = recordOriginView;
  renderCalendar();
  if (returnView && returnView !== 'record') navigate(returnView);
  else startNewRecord();
  showToast('削除しました');
}

async function exportBackup() {
  const exportedAt = nowIso();
  const payload = {
    app: 'works-diary',
    backupVersion: BACKUP_VERSION,
    exportedAt,
    settings: { theme: settings.theme },
    records: records.map(r => Object.assign({}, r))
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `works-diary-backup-${toDateKey(new Date())}.json`;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  settings.lastBackupAt = exportedAt;
  await saveSettings();
  renderSettings();
  showToast('バックアップを作成しました');
}

async function importBackup(file) {
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    if (!raw || raw.app !== 'works-diary' || !Array.isArray(raw.records)) throw new Error('このアプリのバックアップ形式ではありません');
    const incoming = raw.records.map(normalizeRecord).filter(r => r.title);
    const mode = $('#importMode').value;
    if (mode === 'replace') {
      if (!confirm(`現在の${records.length}件を消して、バックアップの${incoming.length}件に置き換えますか？`)) return;
      await idbClear(RECORD_STORE);
      records = [];
    }
    const map = new Map(records.map(r => [r.id, r]));
    for (const record of incoming) {
      const prev = map.get(record.id);
      if (!prev || record.updatedAt >= prev.updatedAt) map.set(record.id, record);
    }
    records = Array.from(map.values());
    await idbClear(RECORD_STORE);
    for (const record of records) await idbPut(RECORD_STORE, record);
    if (raw.settings && raw.settings.theme && ['yellow', 'blue', 'black'].includes(raw.settings.theme)) {
      settings.theme = raw.settings.theme;
      applyTheme(settings.theme);
      await saveSettings();
    }
    renderCalendar();
    renderRecordList();
    renderSettings();
    showToast(`${incoming.length}件を読み込みました`);
  } catch (error) {
    console.error(error);
    alert(`読み込みに失敗しました。\n${error.message || error}`);
  } finally {
    $('#importFile').value = '';
  }
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('is-showing');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-showing'), 2200);
}

function isKeyboardField(element) {
  if (!element || !element.tagName) return false;
  var tag = element.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag !== 'INPUT') return false;
  var type = String(element.type || 'text').toLowerCase();
  return ['text', 'search', 'email', 'url', 'tel', 'number', 'password'].indexOf(type) !== -1;
}

function dismissKeyboard() {
  var active = document.activeElement;
  if (isKeyboardField(active) && typeof active.blur === 'function') active.blur();
}

function dismissKeyboardOnOutsideInteraction(event) {
  var active = document.activeElement;
  if (!isKeyboardField(active)) return;
  var target = event.target;
  // 別の入力欄を選んだときはブラウザ本来のフォーカス移動に任せる。
  if (target && target.tagName) {
    var tag = target.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  }
  dismissKeyboard();
}

function bindEvents() {
  // iOS Safariでは、入力欄の外を触ったら明示的にblurしてキーボードを閉じる。
  document.addEventListener('touchstart', dismissKeyboardOnOutsideInteraction, true);
  document.addEventListener('mousedown', dismissKeyboardOnOutsideInteraction, true);

  $$('[data-nav]').forEach(btn => btn.addEventListener('click', () => {
    if (btn.dataset.nav === 'record') startNewRecord();
    else navigate(btn.dataset.nav);
  }));
  $('#todayButton').addEventListener('click', () => {
    const today = new Date();
    selectedDateKey = toDateKey(today);
    calendarMonth = firstOfMonth(today);
    if (currentView === 'calendar') renderCalendar();
    else startNewRecord(selectedDateKey);
  });
  $('#monthTitle').addEventListener('click', () => {
    const today = new Date();
    selectedDateKey = toDateKey(today);
    calendarMonth = firstOfMonth(today);
    renderCalendar();
  });
  $('#prevMonth').addEventListener('click', () => { calendarMonth = addMonths(calendarMonth, -1); renderCalendar(); });
  $('#nextMonth').addEventListener('click', () => { calendarMonth = addMonths(calendarMonth, 1); renderCalendar(); });
  $('#calendarGrid').addEventListener('click', event => {
    const cell = event.target.closest('.day-cell');
    if (cell) handleCalendarTap(cell.dataset.date);
  });
  $('#newRecordButton').addEventListener('click', () => openRecordEditor({ date: currentView === 'calendar' ? selectedDateKey : toDateKey(new Date()) }));

  $('#genreTabs').addEventListener('click', event => {
    const btn = event.target.closest('[data-genre]');
    if (!btn) return;
    listGenre = btn.dataset.genre;
    $('#authorFilter').value = 'all';
    renderRecordList();
  });
  ['searchInput', 'authorFilter', 'yearFilter', 'monthFilter', 'sortField', 'sortDirection'].forEach(id => {
    const el = $(`#${id}`);
    el.addEventListener(id === 'searchInput' ? 'input' : 'change', renderRecordList);
  });

  $('#detailSearchToggle').addEventListener('click', () => {
    const panel = $('#advancedFilters');
    const button = $('#detailSearchToggle');
    const willOpen = panel.hidden;
    panel.hidden = !willOpen;
    button.setAttribute('aria-expanded', String(willOpen));
    button.classList.toggle('is-open', willOpen);
    $('.detail-search-label', button).textContent = willOpen ? '詳細検索を閉じる' : '詳細検索';
  });

  $('#themeOptions').addEventListener('click', async event => {
    const btn = event.target.closest('[data-theme-option]');
    if (!btn) return;
    applyTheme(btn.dataset.themeOption);
    await saveSettings();
  });
  $('#exportBackup').addEventListener('click', exportBackup);
  $('#importFile').addEventListener('change', event => importBackup(event.target.files && event.target.files[0]));

  $('#recordGenre').addEventListener('change', syncAuthorField);
  $('#recordNote').addEventListener('input', updateNoteCount);
  $('#recordForm').addEventListener('submit', saveRecordFromForm);
  $('#deleteRecord').addEventListener('click', deleteCurrentRecord);
}

async function init() {
  fillRatingOptions();
  for (let m = 1; m <= 12; m++) $('#monthFilter').append(new Option(`${m}月`, String(m).padStart(2, '0')));
  bindEvents();
  // 初期画面は同期的に記録画面へ固定。IndexedDBの読み込み待ちでもFABを出さない。
  navigate('record');
  try {
    await loadData();
    applyTheme(settings.theme);
    renderCalendar();
    fillRecordForm({ date: toDateKey(new Date()) });
  } catch (error) {
    console.error(error);
    alert('IndexedDBを利用できません。このブラウザのプライベートモードや保存設定をご確認ください。');
  }
}

document.addEventListener('DOMContentLoaded', init);
