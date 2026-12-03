(() => {
  const id = location.pathname.split('/').pop();
  const app = document.getElementById('app');
  let paste = null, token = getTok(id), mode = 'code', timer = null;

  async function load() {
    const dt = tokenFor(id);
    let r;
    try { r = await fetch(`/api/pastes/${encodeURIComponent(id)}` + (token ? `?token=${encodeURIComponent(token)}` : ''), { headers: dt ? { 'x-delete-token': dt } : {} }); }
    catch { return state('Can’t reach the server', 'Check your connection and reload.'); }
    if (r.status === 401) { token = ''; clearTok(id); return gate(); }
    if (!r.ok) return state('Snippet not found', 'It may have expired, been deleted, or burned after reading.');
    paste = await r.json();
    if (paste.token) { token = paste.token; setTok(id, token); }
    render();
  }

  function state(h, p) {
    clearInterval(timer);
    app.innerHTML = `<div class="state"><h1>${esc(h)}</h1><p>${esc(p)}</p><a class="btn primary" style="justify-content:center" href="/">New snippet</a></div>`;
  }

  function gate() {
    app.innerHTML = `<form class="gate"><h1>This snippet is protected</h1><p>Enter the password to view it.</p>
      <input type="password" id="gpw" placeholder="Password" autocomplete="off" autofocus aria-label="Password">
      <div class="err-text" id="gerr" role="alert"></div><button class="btn primary" style="justify-content:center">Unlock</button></form>`;
    app.querySelector('form').addEventListener('submit', async e => {
      e.preventDefault();
      const r = await fetch(`/api/pastes/${encodeURIComponent(id)}/unlock`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: document.getElementById('gpw').value }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { document.getElementById('gerr').textContent = d.error || 'Could not unlock.'; return; }
      token = d.token; setTok(id, token); load();
    });
  }

  const q = (extra = '') => { const p = [extra, token ? 'token=' + encodeURIComponent(token) : ''].filter(Boolean).join('&'); return p ? '?' + p : ''; };

  function render() {
    const p = paste, hasCode = !!p.content.trim(), lines = p.content.split('\n').length;
    const imgs = p.files.filter(f => f.type.startsWith('image/')), others = p.files.filter(f => !f.type.startsWith('image/'));
    const isMd = p.language === 'markdown' && hasCode;
    mode = isMd ? 'preview' : 'code';
    app.innerHTML = `
      <div class="vhead">
        ${p.title ? `<h1>${esc(p.title)}</h1>` : ''}
        <div class="tags">
          ${hasCode ? `<span class="tag">${esc(p.language)}</span><span class="tag">${lines} lines</span><span class="tag">${p.content.length} chars</span>` : ''}
          ${p.files.length ? `<span class="tag">${p.files.length} file${p.files.length > 1 ? 's' : ''}</span>` : ''}
          <span class="tag">${p.views} view${p.views === 1 ? '' : 's'}</span>
          <span class="tag">${ago(p.createdAt)}</span>
          <span class="tag" id="exp">${p.expiresAt ? '' : 'never expires'}</span>
          ${p.locked ? '<span class="tag">password protected</span>' : ''}
        </div>
      </div>
      <div id="banner"></div>
      ${p.files.length ? `<section class="atts">
        ${imgs.length ? `<div class="imgs">${imgs.map(f => `<button type="button" class="imgbtn" data-src="/f/${f.id}${q()}" data-dl="/f/${f.id}${q('dl=1')}" data-name="${esc(f.name)}"><img loading="lazy" src="/f/${f.id}${q()}" alt="${esc(f.name)}"><span>${esc(f.name)} • ${fmtBytes(f.size)}</span></button>`).join('')}</div>` : ''}
        ${others.length ? `<div class="files">${others.map(f => `<a class="filecard" href="/f/${f.id}${q('dl=1')}" download="${esc(f.name)}"><span class="ext">${esc((extOf(f.name) || 'file').slice(0, 4))}</span><span>${esc(f.name)}</span><small>${fmtBytes(f.size)}</small></a>`).join('')}</div>` : ''}
      </section>` : ''}
      <div class="toolbar">
        ${isMd ? '<button class="btn" id="mdToggle" type="button">view source</button>' : ''}
        <span class="spacer"></span>
        ${hasCode ? '<button class="btn" id="copy" type="button">copy code</button><button class="btn" id="dl" type="button">download</button>' : ''}
        <button class="btn" id="link" type="button">copy link</button>
        ${hasCode ? `<a class="btn" href="/raw/${id}${q()}" target="_blank" rel="noopener">raw</a><a class="btn" href="/?fork=${id}">fork</a>` : ''}
        ${p.owner ? '<button class="btn danger" id="del" type="button">delete</button>' : ''}
        <a class="btn primary" href="/">new</a>
      </div>
      ${hasCode ? `<div class="editor" id="editor" ${isMd ? 'hidden' : ''}><div class="codewrap"><div id="hl"></div><pre class="gutter click" id="gutter" title="Click a line number to link to it" aria-label="Line numbers">${gutterFor(lines)}</pre><pre class="code"><code id="out"></code></pre></div></div><div class="md" id="md" ${isMd ? '' : 'hidden'}></div>` : ''}
      <div class="statusbar"><span>${hasCode ? counts(p.content) : ''}</span><span>${new Date(p.createdAt).toLocaleString()}</span></div>`;
    if (hasCode) { highlight(); if (isMd) renderMd(); bindLines(lines); }
    bind(); banner(); startTimer();
    document.title = `${p.title || p.language + ' snippet'} • crumb`;
  }

  function highlight() {
    const out = document.getElementById('out'), p = paste;
    try {
      out.innerHTML = p.language === 'plaintext' || !window.hljs ? esc(p.content)
        : hljs.highlight(p.content, { language: p.language === 'html' ? 'xml' : p.language, ignoreIllegals: true }).value;
    } catch { out.textContent = p.content; }
  }
  function renderMd() {
    const box = document.getElementById('md');
    if (!window.marked || !window.DOMPurify) { box.textContent = paste.content; return; }
    box.innerHTML = DOMPurify.sanitize(marked.parse(paste.content, { gfm: true }));
    box.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer nofollow'; });
  }

  // line linking: #L5 or #L5-L9, shift+click extends
  function bindLines(total) {
    const gutter = document.getElementById('gutter');
    gutter.addEventListener('click', e => {
      const n = Math.floor((e.clientY - gutter.getBoundingClientRect().top - 18) / 22) + 1;
      if (n < 1 || n > total) return;
      const cur = /^#L(\d+)/.exec(location.hash);
      history.replaceState(null, '', e.shiftKey && cur ? `#L${Math.min(+cur[1], n)}-L${Math.max(+cur[1], n)}` : `#L${n}`);
      applyHash(false);
    });
    applyHash(true);
  }
  function applyHash(scroll) {
    const layer = document.getElementById('hl'); if (!layer) return;
    layer.innerHTML = '';
    const m = /^#L(\d+)(?:-L?(\d+))?$/.exec(location.hash); if (!m) return;
    let a = +m[1], b = +(m[2] || m[1]); if (b < a) [a, b] = [b, a];
    const bar = document.createElement('div'); bar.className = 'hl';
    bar.style.top = (18 + (a - 1) * 22) + 'px'; bar.style.height = ((b - a + 1) * 22) + 'px';
    layer.appendChild(bar);
    if (scroll && mode === 'code') bar.scrollIntoView({ block: 'center' });
  }
  window.addEventListener('hashchange', () => applyHash(true));

  function bind() {
    const on = (i, fn) => { const e = document.getElementById(i); if (e) e.addEventListener('click', fn); };
    on('copy', async () => { await navigator.clipboard.writeText(paste.content); toast('Code copied'); });
    on('link', async () => { await navigator.clipboard.writeText(location.origin + location.pathname); toast('Link copied'); });
    on('dl', () => {
      const base = (paste.title || 'snippet').replace(/[^\w.-]+/g, '_').replace(/\.[a-z0-9]{1,5}$/i, '').slice(0, 60) || 'snippet';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([paste.content], { type: 'text/plain' }));
      a.download = `${base}.${LANG_EXT[paste.language] || 'txt'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    on('mdToggle', () => {
      mode = mode === 'preview' ? 'code' : 'preview';
      document.getElementById('md').hidden = mode !== 'preview'; document.getElementById('editor').hidden = mode === 'preview';
      document.getElementById('mdToggle').textContent = mode === 'preview' ? 'view source' : 'view preview';
    });
    on('del', async () => {
      if (!confirm('Delete this snippet and its files permanently?')) return;
      const r = await fetch(`/api/pastes/${id}`, { method: 'DELETE', headers: { 'x-delete-token': tokenFor(id) } });
      if (r.ok) { forget(id); location.href = '/me'; } else toast('Could not delete.');
    });
    app.querySelectorAll('.imgbtn').forEach(b => b.addEventListener('click', () => lightbox(b.dataset)));
  }

  function lightbox(d) {
    const box = document.createElement('div'); box.className = 'lightbox';
    box.innerHTML = `<img alt="${esc(d.name)}" src="${esc(d.src)}"><a href="${esc(d.dl)}" download="${esc(d.name)}">Download ${esc(d.name)}</a>`;
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    box.addEventListener('click', e => { if (e.target.tagName !== 'A') close(); });
    document.addEventListener('keydown', onKey); document.body.appendChild(box);
  }

  function banner() {
    const b = document.getElementById('banner'); if (!b) return;
    if (!paste.burn) { b.innerHTML = ''; return; }
    b.innerHTML = `<div class="banner">${paste.owner
      ? 'Burn after reading is on. It will be deleted about a minute after someone else opens this link.'
      : 'This snippet burns after reading. It will be deleted shortly, so copy anything you need now.'}</div>`;
  }
  function startTimer() {
    clearInterval(timer);
    if (!paste.expiresAt) return;
    const tick = () => {
      const ms = paste.expiresAt - Date.now();
      if (ms <= 0) { clearInterval(timer); return state('This snippet has expired', 'It was removed automatically.'); }
      const e = document.getElementById('exp'); if (e) e.textContent = 'expires in ' + fmtIn(ms);
    };
    tick(); timer = setInterval(tick, 1000);
  }

  load();
})();
