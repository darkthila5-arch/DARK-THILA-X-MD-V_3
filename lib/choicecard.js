// The "details card" every downloader shows before it downloads (song, video, tt, fb, ig, tw, pin):
//   buttons ON  -> ONE message like the menu: HD preview image + details + the format buttons (nothing to type)
//   buttons OFF -> HD preview image + details + "reply with a number"
const media = require('./media');
const pending = require('./pending');
const buttons = require('./buttons');

const NUM = ['0️⃣', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];

// downloads a picture ourselves (CDN links often need a browser User-Agent); null when it is not a usable picture
async function fetchImage(url, maxBytes = 8 * 1024 * 1024) {
  if (!url || !/^https?:\/\//i.test(String(url))) return null;
  try {
    const r = await fetch(url, { headers: { 'user-agent': media.UA }, redirect: 'follow', signal: AbortSignal.timeout(12000) });
    if (!r.ok) return null;
    if (r.headers.get('content-type') && !/^image\//i.test(r.headers.get('content-type'))) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length > 2048 && buf.length <= maxBytes ? buf : null;
  } catch { return null; }
}

const ytIdOf = (u) => (String(u || '').match(/(?:v=|youtu\.be\/|shorts\/|embed\/|\/vi(?:_webp)?\/)([\w-]{11})/) || [])[1];

// the BIGGEST version of a preview picture (original quality, not the small one the site hands out)
async function hdThumb(...urls) {
  for (const u of urls) {
    const id = ytIdOf(u);
    if (id) {
      for (const q of ['maxresdefault', 'sddefault', 'hqdefault']) {
        const b = await fetchImage(`https://i.ytimg.com/vi/${id}/${q}.jpg`);
        if (b) return b;
      }
    }
  }
  for (const u of urls) { const b = await fetchImage(u); if (b) return b; } // everything else: the link as given
  return null;
}

// shows the card and waits for the choice.
//   lines   : detail lines (no instructions)        options : [{ n: 1, title: '🎬 Video', short: 'Video' }, ...]
//   run(n)  : called when the user picks option n
async function show(sock, jid, m, s, senderKey, { lines, thumb, options, run }) {
  let id;
  if (s.buttons) {
    try {
      const rows = options.map((o) => ({ title: o.title, short: o.short || o.title, rowId: String(o.n) }));
      // WhatsApp Web / Desktop often does not draw bot buttons: one small line tells PC users to reply with the number instead
      const pcHint = `💻 _No buttons on PC? Reply:_ ${options.map((o) => `*${o.n}* ${o.short || o.title}`).join(' · ')}`;
      const r = await buttons.sendMenuCard(sock, jid, {
        text: [...lines, '', pcHint].join('\n'), footer: s.footer, buttonText: 'Download', section: 'Format', rows,
        image: thumb ? { image: thumb } : null, style: s.menuStyle === 'select' ? 'list' : 'quick'
      }, m);
      id = r.key.id;
    } catch (e) { console.warn('[card] buttons failed, using the number reply:', e.message); }
  }
  if (!id) {
    const text = [...lines, '', '*Reply to this message with a number:*', '', ...options.map((o) => `${NUM[o.n]}  ${o.title}`), '', `_${s.footer}_`].join('\n');
    let msg;
    try { msg = thumb ? await sock.sendMessage(jid, { image: thumb, caption: text }, { quoted: m }) : null; } catch (e) { console.warn('[card] image failed:', e.message); }
    if (!msg) msg = await sock.sendMessage(jid, { text }, { quoted: m });
    id = msg.key.id;
  }
  pending.set(sock, jid, senderKey, { menuId: id, buttonId: id, run });
  return id;
}

module.exports = { show, hdThumb, fetchImage, ytIdOf };
