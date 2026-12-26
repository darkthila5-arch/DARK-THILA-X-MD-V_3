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
  mountSide(active);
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

// side navigation: always open on a computer, a ☰ drawer on a phone
function mountSide(active) {
  const items = [['/', '🏠', 'Home', 'home'], ['/pair', '🔗', 'Link WhatsApp', 'pair'], ['/settings', '⚙️', 'Settings', 'settings'], ['/privacy', '🔒', 'Privacy', 'privacy']];
  if (active === 'sessions') items.splice(2, 0, ['/sessions', '📱', 'Sessions', 'sessions']);
  document.body.insertAdjacentHTML('beforeend',
    `<button type="button" id="sbtn" aria-label="Open menu" aria-expanded="false" aria-controls="side">☰</button><div id="sdim"></div>
     <aside id="side" aria-label="Site menu"><div class="sh"><img src="/hero.webp" alt=""><b>Menu</b></div>
     <nav>${items.map(([h, i, l, k]) => `<a href="${h}" class="${k === active ? 'on' : ''}"><span>${i}</span>${l}</a>`).join('')}</nav><div id="ssub"></div></aside>`);
  document.body.classList.add('has-side');
  const btn = document.getElementById('sbtn'), side = document.getElementById('side'), sub = document.getElementById('ssub');
  const open = (on) => { document.body.classList.toggle('side-open', on); btn.setAttribute('aria-expanded', on); btn.textContent = on ? '✕' : '☰'; };
  btn.onclick = () => open(!document.body.classList.contains('side-open'));
  document.getElementById('sdim').onclick = () => open(false);
  addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });
  side.addEventListener('click', (e) => { if (e.target.closest('a,button')) open(false); });

  // shortcuts to the sections of this page (they appear once the page has loaded them)
  const fill = () => {
    const tabs = [...document.querySelectorAll('#tabs button')];
    const targets = tabs.length ? tabs : active === 'settings' ? [...document.querySelectorAll('h3.card-t')].filter((h) => h.offsetParent) : [];
    const key = targets.map((x) => x.textContent.trim()).join('|');
    if (sub.dataset.k === key) return;
    sub.dataset.k = key;
    sub.innerHTML = targets.length ? '<p>On this page</p>' : '';
    for (const el of targets) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = (el.dataset.i ? el.dataset.i + ' ' : '') + el.textContent.trim();
      b.onclick = () => {
        if (tabs.length) { el.click(); scrollTo({ top: 0, behavior: 'smooth' }); return; }
        if (el.parentElement.classList.contains('folded')) el.click();
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };
      sub.appendChild(b);
    }
  };
  btn.addEventListener('click', fill);
  setTimeout(fill, 800);
  setInterval(fill, 3000);
}
