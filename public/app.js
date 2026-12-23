const $ = (s, r = document) => r.querySelector(s);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function api(path, opt = {}) {
  const r = await fetch(path, {
    ...opt,
    headers: { 'Content-Type': 'application/json', 'x-admin-password': sessionStorage.getItem('pw') || '', ...(opt.headers || {}) }
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Request failed');
  return j;
}

function toast(msg, type = 'ok') {
  let box = $('#toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.append(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + type; t.textContent = msg; box.append(t);
  setTimeout(() => t.remove(), 3200);
}

function mountNav(active, showLinks = true) {
  document.body.insertAdjacentHTML('afterbegin',
    `<div class="bg"><i></i><i></i><i></i></div><div class="fx">${Array.from({length:34},()=>`<b class="rd" style="left:${Math.random()*100}%;height:${18+Math.random()*26}px;opacity:${.25+Math.random()*.45};animation-duration:${.8+Math.random()*.9}s;animation-delay:${-Math.random()*2}s"></b>`).join('')}</div>
     <header class="nav">
       <a class="brand" href="/"><img class="logo" src="/hero.webp" alt=""><span id="brandName">DARK THILA X MD V_3</span></a>
       <nav class="links ${showLinks ? '' : 'hide'}">
         <a href="/" class="${active === 'home' ? 'on' : ''}">Home</a>
         <a href="/pair">Pair</a>
         ${active === 'sessions' ? '<a href="/sessions" class="on">Sessions</a>' : ''}
         <a href="/settings" class="${active === 'settings' ? 'on' : ''}">Settings</a>
       </nav>
     </header>`);
}
// real bot name in the header + banner image as the browser tab icon
document.addEventListener('DOMContentLoaded', () => {
  if (!$('link[rel=icon]')) document.head.insertAdjacentHTML('beforeend', '<link rel="icon" href="/og.jpg">');
  const b = $('#brandName');
  if (b) fetch('/api/status').then((r) => r.json()).then((s) => { if (s.botName && b.textContent === 'DARK THILA X MD V_3') b.textContent = s.botName; }).catch(() => {});
});

function setBrand(name) { const b = $('#brandName'); if (b) b.textContent = name; const t = $('#hTitle'); if (t) t.textContent = name; document.title = name; }

// hero image banner (same art as the Link page) at the top of the page
function mountHero(title, sub) {
  const w = $('.wrap'); if (!w) return;
  w.insertAdjacentHTML('afterbegin',
    `<div class="banner"><div class="bimg"><img src="/banner.webp" alt=""></div>
       <div class="bt"><h1 class="grad" id="hTitle">${esc(title)}</h1><p>${esc(sub || '')}</p></div></div>`);
}

function fmtUp(s) {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${Math.floor(s % 60)}s`;
}
function avatarInto(el, url) {
  el.innerHTML = url ? `<img src="${esc(url)}" alt="">` : '🤖';
}
