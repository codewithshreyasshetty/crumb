(() => {
  const el = id => document.getElementById(id);
  const code = el('code'), gutter = el('gutter'), lang = el('lang'), title = el('title'), expires = el('expires');
  const share = el('share'), tray = el('tray'), fileInput = el('fileInput'), pw = el('pw'), burn = el('burn');
  const optPanel = el('optPanel'), optBtn = el('optBtn'), drop = el('drop'), info = el('info');
  let cfg = { maxFileBytes: 10 * 1024 * 1024, maxFiles: 10 };
  let files = [];
  fetch('/api/config').then(r => r.json()).then(c => { cfg = c; }).catch(() => {});

  fillLangs(lang, localStorage.getItem('crumb:lang') || 'typescript');
  fillSelect(expires, [['never', 'never expires'], ['10m', '10 minutes'], ['1h', '1 hour'], ['1d', '1 day'], ['1w', '1 week'], ['30d', '30 days']], localStorage.getItem('crumb:exp') || 'never');

  // ---------- editor ----------
  let draftTimer;
  function saveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => { try { localStorage.setItem('crumb:draft', JSON.stringify({ c: code.value, t: title.value, l: lang.value })); } catch {} }, 400);
  }
  function update() {
    gutter.textContent = gutterFor(code.value.split('\n').length);
    el('count').textContent = counts(code.value);
    const done = files.filter(f => f.status === 'done');
    info.textContent = files.length ? `${done.length}/${files.length} file(s) ready • ${fmtBytes(done.reduce((s, f) => s + f.size, 0))}` : 'Ctrl/⌘ + Enter to share';
    code.style.height = 'auto';
    code.style.height = Math.max(code.scrollHeight, Math.max(300, window.innerHeight - 260)) + 'px';
    optBtn.textContent = pw.value || burn.checked ? 'options •' : 'options';
    saveDraft();
  }
  code.addEventListener('input', update);
  title.addEventListener('input', saveDraft);
  pw.addEventListener('input', update); burn.addEventListener('change', update);
  lang.addEventListener('change', () => { localStorage.setItem('crumb:lang', lang.value); update(); });
  expires.addEventListener('change', () => localStorage.setItem('crumb:exp', expires.value));
  window.addEventListener('resize', update);

  code.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Tab') { e.preventDefault(); code.setRangeText('  ', code.selectionStart, code.selectionEnd, 'end'); update(); }
    else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
      const s = code.selectionStart, before = code.value.slice(0, s);
      const indent = before.slice(before.lastIndexOf('\n') + 1).match(/^[ \t]*/)[0];
      if (indent) { e.preventDefault(); code.setRangeText('\n' + indent, s, code.selectionEnd, 'end'); update(); }
    }
  });
  document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); doShare(); } });

  // options panel
  optBtn.addEventListener('click', e => { e.stopPropagation(); optPanel.hidden = !optPanel.hidden; optBtn.setAttribute('aria-expanded', String(!optPanel.hidden)); });
  document.addEventListener('click', e => { if (!optPanel.hidden && !optPanel.contains(e.target)) { optPanel.hidden = true; optBtn.setAttribute('aria-expanded', 'false'); } });

  // ---------- attachments ----------
  const textish = f => f.size <= 200 * 1024 && !f.type.startsWith('image/') && (f.type.startsWith('text/') || EXT[extOf(f.name)]);
  async function addFiles(list, forceAttach) {
    for (const f of list) {
      if (!forceAttach && !code.value.trim() && textish(f)) { await loadText(f); continue; }
      if (files.length >= cfg.maxFiles) { toast(`You can attach up to ${cfg.maxFiles} files.`); break; }
      if (f.size > cfg.maxFileBytes) { toast(`${f.name} is over ${fmtBytes(cfg.maxFileBytes)}.`); continue; }
      if (!f.size) { toast(`${f.name} is empty.`); continue; }
      const item = { file: f, name: f.name, size: f.size, isImage: f.type.startsWith('image/'), status: 'uploading', pct: 0 };
      if (item.isImage) item.url = URL.createObjectURL(f);
      files.push(item); upload(item);
    }
    renderTray(); update();
  }
  async function loadText(f) {
    code.value = await f.text();
    const l = EXT[extOf(f.name)]; if (l) { lang.value = l; localStorage.setItem('crumb:lang', l); }
    if (!title.value) title.value = f.name;
    update(); toast(`Loaded ${f.name} into the editor`);
  }
  function upload(f) {
    const xhr = new XMLHttpRequest(); f.xhr = xhr;
    xhr.open('POST', '/api/files');
    xhr.setRequestHeader('x-filename', encodeURIComponent(f.name));
    xhr.setRequestHeader('content-type', 'application/octet-stream');
    xhr.upload.onprogress = e => { if (e.lengthComputable) { f.pct = Math.round(e.loaded / e.total * 100); if (f.subEl) f.subEl.textContent = `uploading ${f.pct}%`; } };
    xhr.onload = () => {
      let d = {}; try { d = JSON.parse(xhr.responseText); } catch {}
      if (xhr.status === 201) { f.status = 'done'; f.id = d.id; } else { f.status = 'error'; f.error = d.error || 'Upload failed'; }
      renderTray(); update();
    };
    xhr.onerror = () => { f.status = 'error'; f.error = 'Upload failed'; renderTray(); update(); };
    xhr.send(f.file);
  }
  function renderTray() {
    tray.hidden = !files.length; tray.innerHTML = '';
    files.forEach(f => {
      const d = document.createElement('div'); d.className = 'att' + (f.status === 'error' ? ' err' : '');
      const th = document.createElement('div'); th.className = 'thumb';
      if (f.isImage) { const i = document.createElement('img'); i.src = f.url; i.alt = ''; th.appendChild(i); } else th.textContent = (extOf(f.name) || 'file').slice(0, 4);
      const meta = document.createElement('div'); meta.className = 'cmeta';
      const n = document.createElement('span'); n.className = 'cname'; n.textContent = f.name;
      const s = document.createElement('span'); s.className = 'csub'; f.subEl = s;
      s.textContent = f.status === 'uploading' ? `uploading ${f.pct}%` : f.status === 'error' ? f.error : fmtBytes(f.size);
      meta.append(n, s);
      const x = document.createElement('button'); x.type = 'button'; x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove ' + f.name);
      x.onclick = () => { if (f.status === 'uploading' && f.xhr) f.xhr.abort(); if (f.url) URL.revokeObjectURL(f.url); files = files.filter(z => z !== f); renderTray(); update(); };
      d.append(th, meta, x); tray.appendChild(d);
    });
  }
  el('attach').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => { addFiles([...fileInput.files], true); fileInput.value = ''; });

  // paste images/files from the clipboard
  document.addEventListener('paste', e => {
    const list = [...(e.clipboardData && e.clipboardData.files || [])];
    if (!list.length) return;
    e.preventDefault();
    addFiles(list.map(f => (!f.name || f.name === 'image.png') ? new File([f], `image-${Date.now()}.${(f.type.split('/')[1] || 'png')}`, { type: f.type }) : f), true);
  });
  // drag and drop anywhere
  let depth = 0;
  const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', e => { if (hasFiles(e)) { depth++; drop.hidden = false; } });
  window.addEventListener('dragleave', e => { if (hasFiles(e) && --depth <= 0) { depth = 0; drop.hidden = true; } });
  window.addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; drop.hidden = true; addFiles([...e.dataTransfer.files]); });

  // ---------- share ----------
  async function doShare() {
    if (share.disabled) return;
    if (files.some(f => f.status === 'uploading')) return toast('Wait for uploads to finish.');
    const ready = files.filter(f => f.status === 'done');
    if (!code.value.trim() && !ready.length) return toast('Add code or attach a file before sharing.');
    share.disabled = true; share.textContent = 'sharing…';
    try {
      const r = await fetch('/api/pastes', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: title.value.trim(), content: code.value, language: lang.value, expires: expires.value, burn: burn.checked, password: pw.value, files: ready.map(f => f.id) })
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'Could not share.');
      remember(d.id, d.deleteToken);
      localStorage.removeItem('crumb:draft');
      try { await navigator.clipboard.writeText(location.origin + d.url); } catch {}
      location.href = d.url;
    } catch (err) { toast(err.message); share.disabled = false; share.textContent = 'share'; }
  }
  share.addEventListener('click', doShare);

  // ---------- fork / restore draft ----------
  const fork = new URLSearchParams(location.search).get('fork');
  if (fork) {
    const tok = getTok(fork), dt = tokenFor(fork);
    fetch(`/api/pastes/${encodeURIComponent(fork)}` + (tok ? `?token=${encodeURIComponent(tok)}` : ''), { headers: dt ? { 'x-delete-token': dt } : {} })
      .then(r => r.ok ? r.json() : Promise.reject())
      .then(p => { code.value = p.content; lang.value = p.language; title.value = p.title ? p.title + ' (fork)' : ''; update(); toast('Forked. Edit and share your own copy.'); })
      .catch(() => toast('Could not fork that snippet.'));
    history.replaceState(null, '', '/');
  } else {
    try { const d = JSON.parse(localStorage.getItem('crumb:draft')); if (d && d.c) { code.value = d.c; title.value = d.t || ''; if (LANGS.includes(d.l)) lang.value = d.l; toast('Restored your last draft'); } } catch {}
  }
  update();
})();
