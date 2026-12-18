(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = document.documentElement;
  const editor = $('#editor');
  const panel = $('#panel');
  const menuBtn = $('#menuBtn');

  /* ---------------- Avisos ---------------- */

  let toastTimer = null;
  function toast(text) {
    const el = $('#toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4500);
  }

  /* ---------------- Almacenamiento (IndexedDB) ---------------- */

  const mem = { docs: new Map(), fonts: new Map() };
  let idb = null;

  function openDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('sin IndexedDB'));
      const req = indexedDB.open('hoja', 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('docs', { keyPath: 'id' });
        req.result.createObjectStore('fonts', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('bloqueada'));
    });
  }

  const store = {
    all(name) {
      if (!idb) return Promise.resolve([...mem[name].values()]);
      return new Promise((resolve, reject) => {
        const req = idb.transaction(name).objectStore(name).getAll();
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    },
    put(name, value) {
      if (!idb) { mem[name].set(value.id, value); return Promise.resolve(); }
      return new Promise((resolve, reject) => {
        const t = idb.transaction(name, 'readwrite');
        t.objectStore(name).put(value);
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    },
    del(name, id) {
      if (!idb) { mem[name].delete(id); return Promise.resolve(); }
      return new Promise((resolve, reject) => {
        const t = idb.transaction(name, 'readwrite');
        t.objectStore(name).delete(id);
        t.oncomplete = () => resolve();
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      });
    },
  };

  /* ---------------- Ajustes ---------------- */

  const DEFAULTS = { font: 'def:serif', size: 19, lh: 1.6, tab: 'format', last: null };
  const settings = { ...DEFAULTS };
  try {
    Object.assign(settings, JSON.parse(localStorage.getItem('hoja.settings') || '{}'));
  } catch (_) { /* sin localStorage: se usan los valores por defecto */ }

  function saveSettings() {
    try { localStorage.setItem('hoja.settings', JSON.stringify(settings)); } catch (_) { /* nada */ }
  }

  /* ---------------- Fuentes ---------------- */

  const DEFAULT_FONTS = [
    { id: 'def:serif', label: 'Serif', css: '"Noto Serif", Georgia, "Times New Roman", serif' },
    { id: 'def:sans', label: 'Sans', css: 'system-ui, Roboto, "Helvetica Neue", Arial, sans-serif' },
    { id: 'def:mono', label: 'Monoespaciada', css: 'ui-monospace, "Roboto Mono", Menlo, Consolas, monospace' },
  ];
  const customFonts = []; // { id, name, family, face }

  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

  function prettyName(file) {
    return file.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[_]+/g, ' ').trim() || 'Fuente';
  }

  async function registerFont(rec) {
    const url = URL.createObjectURL(rec.blob);
    const family = 'hoja-' + rec.id;
    const face = new FontFace(family, `url(${url})`);
    try {
      await face.load();
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
    document.fonts.add(face);
    customFonts.push({ id: rec.id, name: rec.name, family, face });
  }

  function fontCss() {
    const def = DEFAULT_FONTS.find((f) => f.id === settings.font);
    if (def) return def.css;
    const cust = customFonts.find((f) => 'cust:' + f.id === settings.font);
    if (cust) return `"${cust.family}", ${DEFAULT_FONTS[0].css}`;
    return DEFAULT_FONTS[0].css;
  }

  function applyType() {
    root.style.setProperty('--font', fontCss());
    root.style.setProperty('--size', settings.size + 'px');
    root.style.setProperty('--lh', String(settings.lh));
  }

  function buildFontSelect() {
    const sel = $('#fontSel');
    sel.textContent = '';
    const g1 = document.createElement('optgroup');
    g1.label = 'Predeterminadas';
    DEFAULT_FONTS.forEach((f) => g1.append(new Option(f.label, f.id)));
    sel.append(g1);
    if (customFonts.length) {
      const g2 = document.createElement('optgroup');
      g2.label = 'Mis fuentes';
      customFonts.forEach((f) => g2.append(new Option(f.name, 'cust:' + f.id)));
      sel.append(g2);
    }
    sel.value = settings.font;
    $('#fontDel').hidden = !settings.font.startsWith('cust:');
  }

  function syncTypeControls() {
    $('#sizeR').value = settings.size;
    $('#sizeO').textContent = settings.size + ' px';
    $('#lhR').value = settings.lh;
    $('#lhO').textContent = String(Number(settings.lh).toFixed(2)).replace('.', ',');
  }

  $('#fontSel').addEventListener('change', (e) => {
    settings.font = e.target.value;
    saveSettings();
    $('#fontDel').hidden = !settings.font.startsWith('cust:');
    applyType();
  });

  $('#sizeR').addEventListener('input', (e) => {
    settings.size = Number(e.target.value);
    saveSettings();
    syncTypeControls();
    applyType();
  });

  $('#lhR').addEventListener('input', (e) => {
    settings.lh = Number(e.target.value);
    saveSettings();
    syncTypeControls();
    applyType();
  });

  $('#fontAdd').addEventListener('click', () => $('#fontFile').click());

  $('#fontFile').addEventListener('change', async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    let last = null;
    const bad = [];
    for (const file of files) {
      if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) { bad.push(file.name); continue; }
      const rec = { id: uid(), name: prettyName(file.name), blob: file };
      try {
        await registerFont(rec);
        last = rec.id;
        try { await store.put('fonts', rec); }
        catch (_) { toast('La fuente funciona ahora, pero no se pudo guardar en la app.'); }
      } catch (_) {
        bad.push(file.name);
      }
    }
    if (last) {
      settings.font = 'cust:' + last;
      saveSettings();
      buildFontSelect();
      applyType();
    }
    if (bad.length) {
      toast('No se pudo usar: ' + bad.join(', ') + '. Elige archivos .ttf, .otf, .woff o .woff2 válidos.');
    }
  });

  // Botón de dos toques: el primero pide confirmar, el segundo ejecuta.
  function armable(btn, confirmText, action) {
    const original = btn.textContent;
    let timer = null;
    function disarm() {
      clearTimeout(timer);
      delete btn.dataset.armed;
      btn.textContent = original;
    }
    btn.addEventListener('click', () => {
      if (btn.dataset.armed) { disarm(); action(); return; }
      btn.dataset.armed = '1';
      btn.textContent = confirmText;
      timer = setTimeout(disarm, 3500);
    });
  }

  armable($('#fontDel'), 'Toca otra vez para quitar', async () => {
    const id = settings.font.replace('cust:', '');
    const i = customFonts.findIndex((f) => f.id === id);
    if (i >= 0) {
      try { document.fonts.delete(customFonts[i].face); } catch (_) { /* nada */ }
      customFonts.splice(i, 1);
    }
    try { await store.del('fonts', id); } catch (_) { /* nada */ }
    settings.font = 'def:serif';
    saveSettings();
    buildFontSelect();
    applyType();
  });

  /* ---------------- Documentos ---------------- */

  let docs = [];
  let current = null;
  let dirty = false;
  let saveTimer = null;

  const blankHtml = () => '<p><br></p>';
  const byRecent = (a, b) => b.updated - a.updated;

  function titleFromText(text) {
    const line = (text || '').split('\n').map((s) => s.trim()).find(Boolean);
    return line ? line.slice(0, 60) : 'Sin título';
  }

  function htmlIsBlank(html) {
    const d = document.createElement('div');
    d.innerHTML = html || '';
    return d.textContent.trim() === '' && !d.querySelector('li');
  }

  function setPageTitle(title) {
    document.title = !title || title === 'Sin título' ? 'Hoja' : title;
  }

  async function persist() {
    if (!current) return;
    clearTimeout(saveTimer);
    saveTimer = null;
    if (!dirty) return;
    dirty = false;
    current.html = editor.innerHTML;
    current.title = titleFromText(editor.innerText);
    current.updated = Date.now();
    setPageTitle(current.title);
    try {
      await store.put('docs', { ...current });
    } catch (_) {
      dirty = true;
      toast('No se pudo guardar. Revisa el espacio libre del teléfono.');
    }
  }

  function markDirty() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persist, 500);
  }

  async function openDoc(id) {
    await persist();
    const d = docs.find((x) => x.id === id);
    if (!d) return;
    const prev = current;
    if (prev && prev.id !== id && docs.length > 1 && htmlIsBlank(prev.html)) {
      docs = docs.filter((x) => x.id !== prev.id);
      try { await store.del('docs', prev.id); } catch (_) { /* nada */ }
    }
    current = d;
    settings.last = id;
    saveSettings();
    editor.innerHTML = d.html || blankHtml();
    dirty = false;
    setPageTitle(d.title);
    updateEmpty();
    updateCount();
    window.scrollTo(0, 0);
  }

  async function newDoc() {
    await persist();
    if (current && htmlIsBlank(current.html) && editor.innerText.trim() === '') {
      return; // ya hay una hoja en blanco abierta
    }
    const d = { id: uid(), html: blankHtml(), title: 'Sin título', created: Date.now(), updated: Date.now() };
    docs.push(d);
    try { await store.put('docs', { ...d }); } catch (_) { /* se guardará al escribir */ }
    await openDoc(d.id);
  }

  async function removeDoc(id) {
    const wasCurrent = current && current.id === id;
    docs = docs.filter((d) => d.id !== id);
    try { await store.del('docs', id); } catch (_) { /* nada */ }
    if (wasCurrent) {
      dirty = false;
      clearTimeout(saveTimer);
      current = null;
      if (docs.length) await openDoc([...docs].sort(byRecent)[0].id);
      else await newDoc();
    }
    renderDocs();
  }

  const dateFmt = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function renderDocs() {
    const list = $('#docList');
    list.textContent = '';
    [...docs].sort(byRecent).forEach((d) => {
      const isCurrent = current && d.id === current.id;
      const title = isCurrent ? titleFromText(editor.innerText) : (d.title || 'Sin título');

      const li = document.createElement('li');
      li.className = 'doc';

      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'doc-open';
      if (isCurrent) open.setAttribute('aria-current', 'true');
      const t = document.createElement('span');
      t.className = 'doc-title';
      t.textContent = title;
      const s = document.createElement('span');
      s.className = 'doc-sub';
      s.textContent = dateFmt.format(new Date(d.updated));
      open.append(t, s);
      open.addEventListener('click', async () => {
        await openDoc(d.id);
        closePanel();
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'doc-del';
      del.textContent = 'Eliminar';
      del.setAttribute('aria-label', 'Eliminar «' + title + '»');
      armable(del, '¿Seguro?', () => removeDoc(d.id));

      li.append(open, del);
      list.append(li);
    });
  }

  $('#newDoc').addEventListener('click', async () => {
    await newDoc();
    closePanel();
    editor.focus();
  });

  /* ---------------- Editor ---------------- */

  function updateEmpty() {
    editor.classList.toggle('is-empty', editor.textContent.trim() === '' && !editor.querySelector('li'));
  }

  function wordCount() {
    const t = editor.innerText.trim();
    return t ? t.split(/\s+/).length : 0;
  }

  function updateCount() {
    if (panel.hidden) return;
    const n = wordCount();
    $('#count').textContent = n + (n === 1 ? ' palabra' : ' palabras');
  }

  let countTimer = null;
  const countSoon = () => {
    if (panel.hidden) return;
    clearTimeout(countTimer);
    countTimer = setTimeout(updateCount, 300);
  };

  editor.addEventListener('input', () => {
    const html = editor.innerHTML;
    if (html === '' || html === '<br>') {
      editor.innerHTML = blankHtml();
      const r = document.createRange();
      r.setStart(editor.firstChild, 0);
      r.collapse(true);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    }
    updateEmpty();
    markDirty();
    countSoon();
  });

  // Siempre se pega como texto simple, para que la hoja no herede estilos ajenos.
  editor.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    if (text) document.execCommand('insertText', false, text);
  });
  editor.addEventListener('drop', (e) => e.preventDefault());

  /* ---------------- Formato ---------------- */

  function exec(cmd, value) {
    editor.focus({ preventScroll: true });
    document.execCommand(cmd, false, value);
    updateEmpty();
    markDirty();
    syncTools();
  }

  function currentBlock() {
    let v = '';
    try { v = document.queryCommandValue('formatBlock') || ''; } catch (_) { /* nada */ }
    v = v.toLowerCase().replace(/[<>]/g, '');
    return v === 'div' || v === '' ? 'p' : v;
  }

  function setBlock(tag) {
    exec('formatBlock', currentBlock() === tag && tag !== 'p' ? 'p' : tag);
  }

  function stateOf(cmd) {
    try { return document.queryCommandState(cmd); } catch (_) { return false; }
  }

  let syncQueued = false;
  function syncTools() {
    if (panel.hidden || tab !== 'format') return;
    const sel = document.getSelection();
    if (!sel || !sel.anchorNode || !editor.contains(sel.anchorNode)) return;
    $$('#tab-format [data-cmd][aria-pressed]').forEach((b) => {
      b.setAttribute('aria-pressed', String(stateOf(b.dataset.cmd)));
    });
    const cur = currentBlock();
    $$('#tab-format [data-block]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.block === cur));
    });
  }

  document.addEventListener('selectionchange', () => {
    if (syncQueued) return;
    syncQueued = true;
    requestAnimationFrame(() => { syncQueued = false; syncTools(); });
  });

  // Los botones de formato no le quitan el foco al texto, así el teclado sigue abierto.
  $('#tab-format').addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) e.preventDefault();
  });
  $('#tab-format').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.cmd) exec(b.dataset.cmd);
    else if (b.dataset.block) setBlock(b.dataset.block);
  });

  /* ---------------- Menú ---------------- */

  const TABS = ['format', 'text', 'docs', 'file'];
  let tab = TABS.includes(settings.tab) ? settings.tab : 'format';

  function showTab(name) {
    tab = name;
    settings.tab = name;
    saveSettings();
    $$('[role="tab"]', panel).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === name)));
    TABS.forEach((t) => { $('#tab-' + t).hidden = t !== name; });
    if (name === 'docs') renderDocs();
    if (name === 'format') { updateCount(); syncTools(); }
    measurePanel();
  }

  function measurePanel() {
    root.style.setProperty('--panel-h', panel.hidden ? '0px' : panel.offsetHeight + 'px');
  }
  new ResizeObserver(measurePanel).observe(panel);

  function openPanel(fromKeyboard) {
    panel.hidden = false;
    menuBtn.hidden = true;
    menuBtn.setAttribute('aria-expanded', 'true');
    document.body.classList.add('menu-open');
    showTab(tab);
    if (fromKeyboard) $('[role="tab"][aria-selected="true"]', panel).focus();
  }

  function closePanel() {
    panel.hidden = true;
    menuBtn.hidden = false;
    menuBtn.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-open');
    root.style.setProperty('--panel-h', '0px');
  }

  // El botón no le quita el foco al texto, así el teclado no se cierra al abrir el menú.
  menuBtn.addEventListener('pointerdown', (e) => e.preventDefault());
  menuBtn.addEventListener('click', (e) => openPanel(e.detail === 0));
  $('#closeBtn').addEventListener('click', closePanel);
  $$('[role="tab"]', panel).forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !panel.hidden) { closePanel(); editor.focus(); }
  });

  /* ---------------- Exportar ---------------- */

  function toPlain(rootEl) {
    const out = [];
    rootEl.childNodes.forEach((n) => {
      if (n.nodeType === 3) { out.push(n.textContent); return; }
      if (n.nodeType !== 1) return;
      if (n.tagName === 'UL' || n.tagName === 'OL') {
        let i = 1;
        n.querySelectorAll(':scope > li').forEach((li) => {
          out.push((n.tagName === 'OL' ? (i++) + '. ' : '• ') + li.innerText.replace(/\n+$/, ''));
        });
        return;
      }
      out.push(n.innerText.replace(/\n+$/, ''));
    });
    return out.join('\n').replace(/\n+$/, '') + '\n';
  }

  function slug(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 40) || 'documento';
  }

  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  $('#expTxt').addEventListener('click', () => {
    const text = toPlain(editor);
    download(slug(titleFromText(text)) + '.txt', new Blob([text], { type: 'text/plain;charset=utf-8' }));
    toast('Archivo .txt generado. Búscalo en tus descargas.');
  });

  $('#expPdf').addEventListener('click', async () => {
    await persist();
    closePanel();
    setTimeout(() => window.print(), 150);
  });

  /* ---------------- Instalación ---------------- */

  let installEvent = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installEvent = e;
    $('#installRow').hidden = false;
    $('#installHint').hidden = true;
  });
  window.addEventListener('appinstalled', () => {
    installEvent = null;
    $('#installRow').hidden = true;
    $('#installHint').hidden = true;
  });
  $('#installBtn').addEventListener('click', async () => {
    if (!installEvent) return;
    installEvent.prompt();
    try { await installEvent.userChoice; } catch (_) { /* nada */ }
    installEvent = null;
    $('#installRow').hidden = true;
  });
  if (window.matchMedia('(display-mode: standalone)').matches) $('#installHint').hidden = true;

  /* ---------------- Guardado al salir ---------------- */

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist();
  });
  window.addEventListener('pagehide', () => { persist(); });
  window.addEventListener('beforeprint', () => { if (!panel.hidden) closePanel(); });

  /* ---------------- Inicio ---------------- */

  async function init() {
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (_) { /* nada */ }

    try {
      idb = await openDB();
    } catch (_) {
      idb = null;
      toast('Este navegador no deja guardar documentos. Lo que escribas se perderá al cerrar la app.');
    }

    try {
      const fonts = await store.all('fonts');
      for (const rec of fonts) {
        try { await registerFont(rec); } catch (_) { /* fuente dañada: se omite */ }
      }
    } catch (_) { /* nada */ }

    const known = DEFAULT_FONTS.some((f) => f.id === settings.font)
      || customFonts.some((f) => 'cust:' + f.id === settings.font);
    if (!known) settings.font = 'def:serif';
    buildFontSelect();
    syncTypeControls();
    applyType();

    try { docs = await store.all('docs'); } catch (_) { docs = []; }
    if (docs.length) {
      const start = docs.find((d) => d.id === settings.last) || [...docs].sort(byRecent)[0];
      await openDoc(start.id);
    } else {
      await newDoc();
    }

    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(() => { /* sin uso offline */ });
    }
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => { /* nada */ });
    }
  }

  init().catch(() => { /* la hoja igual queda usable */ }).finally(() => {
    updateEmpty();
    document.body.classList.add('ready');
  });
})();
