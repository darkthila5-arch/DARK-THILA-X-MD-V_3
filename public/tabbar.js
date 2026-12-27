// app-style bottom bar on phones
(() => {
  const here = location.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
  const icon = (d) => `<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const items = [
    ['/', 'Home', '<path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10"/>'],
    ['/pair', 'Pair', '<path d="M10 14a4 4 0 006 0l3-3a4 4 0 00-6-6l-1 1M14 10a4 4 0 00-6 0l-3 3a4 4 0 006 6l1-1"/>'],
    ['/settings', 'Settings', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>'],
    ['/privacy', 'Privacy', '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/>']
  ];
  if (here === '/sessions') items.splice(2, 0, ['/sessions', 'Bots', '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 4v4M9 13h.01M15 13h.01"/>']);
  const nav = document.createElement('nav');
  nav.id = 'tabbar';
  nav.setAttribute('aria-label', 'Main');
  nav.innerHTML = items.map(([h, l, d]) => `<a href="${h}"${h === here ? ' class="on" aria-current="page"' : ''}>${icon(d)}<span>${l}</span></a>`).join('');
  document.body.appendChild(nav);
  document.body.classList.add('has-tabbar');
})();
