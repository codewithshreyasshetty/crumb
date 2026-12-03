const LANGS = ['plaintext','typescript','javascript','python','java','c','cpp','csharp','go','rust','php','ruby','swift','kotlin','sql','html','css','json','yaml','bash','markdown'];
const EXT = { ts:'typescript', tsx:'typescript', js:'javascript', jsx:'javascript', mjs:'javascript', cjs:'javascript', py:'python', java:'java', c:'c', h:'c', cpp:'cpp', cc:'cpp', hpp:'cpp', cs:'csharp', go:'go', rs:'rust', php:'php', rb:'ruby', swift:'swift', kt:'kotlin', sql:'sql', html:'html', htm:'html', css:'css', json:'json', yml:'yaml', yaml:'yaml', sh:'bash', bash:'bash', zsh:'bash', md:'markdown', markdown:'markdown', txt:'plaintext', log:'plaintext', env:'plaintext', ini:'plaintext', toml:'plaintext', csv:'plaintext' };
const LANG_EXT = { typescript:'ts', javascript:'js', python:'py', java:'java', c:'c', cpp:'cpp', csharp:'cs', go:'go', rust:'rs', php:'php', ruby:'rb', swift:'swift', kotlin:'kt', sql:'sql', html:'html', css:'css', json:'json', yaml:'yml', bash:'sh', markdown:'md', plaintext:'txt' };

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const counts = t => `${t ? t.split('\n').length : 0} lines • ${t.length} chars`;
const gutterFor = n => Array.from({ length: Math.max(n, 1) }, (_, i) => i + 1).join('\n');
const extOf = name => (name.includes('.') ? name.split('.').pop() : '').toLowerCase();

function fmtBytes(n) { return n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(1) + ' MB'; }
function fmtIn(ms) {
  const s = Math.max(0, Math.round(ms / 1000)); if (s < 120) return s + 's';
  const m = Math.round(s / 60); if (m < 120) return m + 'm';
  const h = Math.round(m / 60); return h < 48 ? h + 'h' : Math.round(h / 24) + 'd';
}
function ago(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + 'm ago';
  if (s < 86400) return Math.round(s / 3600) + 'h ago'; return Math.round(s / 86400) + 'd ago';
}

// ---- snippets created in this browser: [{ id, token, t }] ----
const KEY = 'crumb:mine2';
const mine = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
const saveMine = list => { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 200))); } catch {} };
const remember = (id, token) => saveMine([{ id, token, t: Date.now() }, ...mine().filter(x => x.id !== id)]);
const forget = id => saveMine(mine().filter(x => x.id !== id));
const tokenFor = id => (mine().find(x => x.id === id) || {}).token || '';
// unlock tokens for password-protected snippets (per tab)
const getTok = id => { try { return sessionStorage.getItem('crumb:tok:' + id) || ''; } catch { return ''; } };
const setTok = (id, t) => { try { sessionStorage.setItem('crumb:tok:' + id, t); } catch {} };
const clearTok = id => { try { sessionStorage.removeItem('crumb:tok:' + id); } catch {} };

function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 2400);
}
function fillSelect(sel, items, value) {
  sel.innerHTML = items.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
  sel.value = value;
}
const fillLangs = (sel, value) => fillSelect(sel, LANGS.map(l => [l, l]), value);

// theme: auto -> light -> dark
(function () {
  const nav = $('header nav'); if (!nav) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small'; nav.appendChild(b);
  const cur = () => document.documentElement.dataset.theme || 'auto';
  const paint = () => { b.textContent = cur(); b.title = 'Change theme'; };
  b.onclick = () => {
    const next = { auto: 'light', light: 'dark', dark: 'auto' }[cur()];
    if (next === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = next;
    try { next === 'auto' ? localStorage.removeItem('crumb:theme') : localStorage.setItem('crumb:theme', next); } catch {}
    paint();
  };
  paint();
})();
