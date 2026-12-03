(async () => {
  const box = document.getElementById('items'), search = document.getElementById('search');
  const ids = mine().map(m => m.id);
  if (!ids.length) { box.innerHTML = '<div class="empty">Nothing shared yet. <a href="/">Paste your first snippet</a>.</div>'; return; }
  let items = [];
  try { items = await (await fetch('/api/pastes?ids=' + ids.join(','))).json(); } catch { box.innerHTML = '<div class="empty">Can’t reach the server.</div>'; return; }
  const order = new Map(ids.map((x, i) => [x, i]));
  items.sort((a, b) => order.get(a.id) - order.get(b.id));
  const alive = new Set(items.map(i => i.id)), dead = ids.filter(i => !alive.has(i));
  if (dead.length) {
    document.getElementById('gone').hidden = false;
    document.getElementById('goneText').textContent = `${dead.length} snippet${dead.length > 1 ? 's' : ''} expired or deleted`;
    document.getElementById('clear').onclick = () => { dead.forEach(forget); location.reload(); };
  }
  if (!items.length) { box.innerHTML = '<div class="empty">Everything you shared has expired. <a href="/">Share something new</a>.</div>'; return; }
  search.hidden = false;

  function draw() {
    const term = search.value.trim().toLowerCase();
    const shown = items.filter(p => !term || [p.title, p.language, p.preview].join(' ').toLowerCase().includes(term));
    box.innerHTML = shown.length ? shown.map(p => `
      <article class="item">
        <a class="main" href="/p/${p.id}">
          <div class="name">${esc(p.title || (p.locked ? 'Protected snippet' : p.burn ? 'Burn after reading' : p.preview.split('\n')[0].slice(0, 70) || (p.files + ' attached file(s)')))}</div>
          <div class="meta"><span>${esc(p.language)}</span><span>${p.lines} lines</span>${p.files ? `<span>${p.files} file${p.files > 1 ? 's' : ''}</span>` : ''}<span>${p.views} view${p.views === 1 ? '' : 's'}</span>
            <span>${ago(p.createdAt)}</span><span>${p.expiresAt ? 'expires in ' + fmtIn(p.expiresAt - Date.now()) : 'never expires'}</span>${p.locked ? '<span>protected</span>' : ''}${p.burn ? '<span>burn after reading</span>' : ''}</div>
          ${p.preview ? `<pre>${esc(p.preview)}</pre>` : ''}
        </a>
        <div class="acts"><button class="btn small" data-copy="${p.id}" type="button">copy link</button><button class="btn small danger" data-del="${p.id}" type="button">delete</button></div>
      </article>`).join('') : '<div class="empty">No matches.</div>';
  }
  box.addEventListener('click', async e => {
    const c = e.target.dataset.copy, d = e.target.dataset.del;
    if (c) { await navigator.clipboard.writeText(`${location.origin}/p/${c}`); toast('Link copied'); }
    if (d && confirm('Delete this snippet and its files permanently?')) {
      const r = await fetch('/api/pastes/' + d, { method: 'DELETE', headers: { 'x-delete-token': tokenFor(d) } });
      if (r.ok || r.status === 404) { forget(d); items = items.filter(i => i.id !== d); draw(); toast('Deleted'); } else toast('Could not delete.');
    }
  });
  search.addEventListener('input', draw);
  draw();
})();
