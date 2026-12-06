// Sri Lankan news helper.  Each source tries its own RSS feed first; if that is dead / stale / blocked
// it falls back to Google News (site: search), so the commands keep working even when a website changes.
const media = require('./media');
const { UserError } = media;

const SOURCES = {
  derana: { name: 'Ada Derana', emoji: '🗞️', site: 'adaderana.lk', feeds: ['https://adaderana.lk/rss.php', 'https://www.adaderana.lk/rss.php'] },
  hiru:   { name: 'Hiru News',  emoji: '📺', site: 'hirunews.lk',  feeds: ['https://www.hirunews.lk/rss/english.xml'] },
  itn:    { name: 'ITN News',   emoji: '📡', site: 'itnnews.lk',   feeds: ['https://www.itnnews.lk/feed/'] },
  newson: { name: 'Newswire',   emoji: '🌐', site: 'newswire.lk',  feeds: ['https://www.newswire.lk/feed/'] }
};

const TTL = 3 * 60 * 1000;
const STALE_MS = 14 * 24 * 3600 * 1000; // a feed whose newest story is older than this is treated as dead
const cache = new Map();

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const clean = (s) => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
  .replace(/\s+/g, ' ').trim();

const tag = (block, name) => {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
};

function parseRss(xml) {
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) || xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  const out = [];
  for (const b of blocks) {
    const title = clean(tag(b, 'title'));
    let link = clean(tag(b, 'link'));
    if (!link) link = (b.match(/<link[^>]+href=["']([^"']+)["']/i) || [])[1] || '';
    const dateRaw = tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date');
    const t = Date.parse(clean(dateRaw));
    const img = (b.match(/<enclosure[^>]+url=["']([^"']+)["'][^>]*type=["']image/i) || [])[1]
      || (b.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i) || [])[1]
      || (b.match(/<img[^>]+src=["']([^"']+)["']/i) || [])[1] || '';
    if (title && /^https?:\/\//i.test(link)) out.push({ title, link, time: Number.isFinite(t) ? t : 0, image: /^https?:\/\//i.test(img) ? img.replace(/&amp;/g, '&') : '' });
  }
  return out;
}

async function getText(url) {
  const r = await fetch(url, { headers: { 'user-agent': media.UA, accept: 'application/rss+xml, application/xml, text/xml, */*' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}

const sortNew = (a) => a.sort((x, y) => y.time - x.time);

async function viaGoogle(site) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent('site:' + site + ' when:3d')}&hl=en-LK&gl=LK&ceid=LK:en`;
  const items = parseRss(await getText(url)).map((i) => ({ ...i, title: i.title.replace(/\s+-\s+[^-]{2,40}$/, '') }));
  return sortNew(items);
}

async function headlines(key, n = 6) {
  const src = SOURCES[key];
  const hit = cache.get(key);
  if (hit && hit.exp > Date.now()) return hit.items.slice(0, n);

  let items = [];
  for (const f of src.feeds) {
    try {
      const list = parseRss(await getText(f));
      if (!list.length) continue;
      const newest = Math.max(...list.map((i) => i.time));
      if (newest && Date.now() - newest > STALE_MS) { console.warn(`[news] ${key}: feed is stale, skipping`); continue; }
      items = list; break;
    } catch (e) { console.warn(`[news] ${key} feed failed:`, e.message); }
  }
  if (!items.length) {
    try { items = await viaGoogle(src.site); } catch (e) { console.warn(`[news] ${key} google fallback failed:`, e.message); }
  }
  if (!items.length) throw new UserError(`Couldn't load ${src.name} right now. Please try again in a minute.`);
  cache.set(key, { items, exp: Date.now() + TTL });
  return items.slice(0, n);
}

const ago = (t) => {
  if (!t) return '';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return m + 'm ago';
  if (m < 1440) return Math.round(m / 60) + 'h ago';
  return Math.round(m / 1440) + 'd ago';
};

const list = (items) => items.map((it, i) =>
  `*${i + 1}.* ${it.title}\n${it.time ? '🕒 ' + ago(it.time) + '\n' : ''}🔗 ${it.link}`).join('\n\n');

// one source -> a command (.derana / .hiru / .itn / .newson)
function makeNewsCommand(key, extra = {}) {
  const src = SOURCES[key];
  return {
    name: key, desc: `${src.name} – latest headlines`, ...extra,
    async run({ sock, jid, m, reply, s }) {
      let items;
      try { items = await headlines(key, 6); }
      catch (e) { return reply('❌ ' + (e instanceof UserError ? e.message : "Couldn't load the news. Try again later.")); }
      const caption = `${src.emoji} *${src.name.toUpperCase()}*\n━━━━━━━━━━━━━━━\n\n${list(items)}\n\n${s.footer}`;
      const img = items.find((i) => i.image)?.image;
      if (img) { try { return await sock.sendMessage(jid, { image: { url: img }, caption }, { quoted: m }); } catch {} }
      await reply(caption);
    }
  };
}

module.exports = { SOURCES, headlines, list, makeNewsCommand, parseRss, clean };
