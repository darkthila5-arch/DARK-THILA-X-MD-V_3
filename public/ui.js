// Small usability helpers for Settings and Sessions (nothing here changes what gets saved)
(() => {
  const store = (k, v) => { try { return v === undefined ? localStorage.getItem(k) : localStorage.setItem(k, v); } catch { return null; } };
  const css = document.createElement('style');
  css.textContent = `
    .fold-h{cursor:pointer;display:flex;justify-content:space-between;align-items:center;min-height:36px}
    .fold-h::after{content:'▾';opacity:.6;margin-left:10px}
    .folded>.fold-h{margin-bottom:0}.folded>.fold-h::after{content:'▸'}
    .folded>:not(.fold-h){display:none!important}
    #tabs{position:sticky;top:env(safe-area-inset-top,0px);z-index:9;background:var(--bg,#0b0b12);padding:8px 0}
    #tabs button[data-i]::before{content:attr(data-i) ' '}
    #ufind{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}#ufind input{flex:1;min-width:180px;margin:0}
    #utop{position:fixed;right:14px;bottom:calc(84px + env(safe-area-inset-bottom,0px));z-index:20;display:none}`;
  document.head.appendChild(css);

  // "back to top" button
  const top = Object.assign(document.createElement('button'), { id: 'utop', type: 'button', className: 'btn sm', textContent: '↑' });
  top.setAttribute('aria-label', 'Back to top');
  top.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
  document.body.appendChild(top);
  addEventListener('scroll', () => { top.style.display = scrollY > 500 ? 'block' : 'none'; }, { passive: true });

  // Sessions page: icons on the tabs, and come back to the tab used last
  const tabs = document.getElementById('tabs');
  if (tabs) {
    const icons = { Sessions: '📱', Server: '🖥️', Channels: '📢', Commands: '🧩', Premium: '⭐', Logs: '🧾', Defaults: '🎨' };
    new MutationObserver((_, ob) => {
      if (!tabs.children.length) return;
      ob.disconnect();
      setTimeout(() => {
        for (const b of tabs.children) b.dataset.i = icons[b.textContent] || '';
        const last = [...tabs.children].find((b) => b.textContent === store('tab'));
        tabs.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) store('tab', b.textContent); });
        if (last) last.click();
      });
    }).observe(tabs, { childList: true });
    return;
  }

  // Settings page: sections fold, with a search box on top
  const titles = [...document.querySelectorAll('h3.card-t')];
  const cards = new Map();
  for (const h of titles) if (!cards.has(h.parentElement)) cards.set(h.parentElement, h);
  if (!cards.size) return;
  const open = new Set(JSON.parse(store('open') || 'null') || [[...cards.values()][0].textContent.trim()]);
  const set = (card, h, on) => { card.classList.toggle('folded', !on); h.setAttribute('aria-expanded', on); };
  for (const [card, h] of cards) {
    const name = h.textContent.trim();
    h.classList.add('fold-h'); h.tabIndex = 0; h.setAttribute('role', 'button');
    set(card, h, open.has(name));
    const toggle = () => {
      const on = card.classList.contains('folded');
      set(card, h, on); on ? open.add(name) : open.delete(name); store('open', JSON.stringify([...open]));
    };
    h.addEventListener('click', toggle);
    h.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } });
  }
  const bar = document.createElement('div');
  bar.id = 'ufind';
  bar.innerHTML = '<input type="text" placeholder="🔍 Setting එකක් හොයන්න (menu, status, owner…)" aria-label="Search settings"><button type="button" class="btn ghost sm">Open all</button>';
  const first = cards.keys().next().value;
  first.parentElement.insertBefore(bar, first);
  const [input, all] = bar.children;
  input.oninput = () => {
    const q = input.value.trim().toLowerCase();
    for (const [card, h] of cards) {
      const hit = !q || card.textContent.toLowerCase().includes(q);
      card.style.display = hit && !(card.id === 'sewCard' && !card.dataset.ok) ? '' : 'none';
      set(card, h, q ? hit : open.has(h.textContent.trim()));
    }
  };
  all.onclick = () => {
    const on = all.textContent === 'Open all';
    for (const [card, h] of cards) set(card, h, on);
    all.textContent = on ? 'Close all' : 'Open all';
  };
})();
