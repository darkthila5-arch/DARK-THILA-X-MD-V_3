// .yts <name>  ->  top 5 YouTube results to choose from  ->  the .song card of the chosen one
//   buttons ON : one card (preview + list) - tapping a result opens its song card
//   buttons OFF: numbered list - reply 1-5
const yts = require('yt-search');
const buttons = require('../../lib/buttons');
const card = require('../../lib/choicecard');
const pending = require('../../lib/pending');
const loader = require('../../lib/loader');

const clip = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
const NUM = ['', '1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];

module.exports = {
  name: 'yts', aliases: ['ytsearch', 'search'], desc: 'Search YouTube and choose a song', usage: '.yts <name>',
  async run(ctx) {
    const { sock, jid, m, text, reply, s, prefix, senderKey } = ctx;
    if (!text) return reply(`🔍 Usage: ${prefix}yts <song name>`);
    await reply('🔎 Searching...');
    const r = await yts(text);
    const list = (r.videos || []).filter((v) => v.url && v.title).slice(0, 5);
    if (!list.length) return reply('❌ No results found. Try another name.');

    const lines = ['🔍 *YouTube Search*', '━━━━━━━━━━━━━━━━━━', `🔎 *${clip(text, 40)}*`, ''];
    list.forEach((v, i) => lines.push(`${NUM[i + 1]} ${clip(v.title, 55)}`, `     ⏱ ${v.timestamp || '-'}  •  👤 ${clip(v.author?.name, 22)}`));
    lines.push('━━━━━━━━━━━━━━━━━━');
    const thumb = await card.hdThumb(list[0].url, list[0].thumbnail);

    if (s.buttons) {
      try { // tapping a row runs ".song <link>" (the same way the menu rows run commands)
        await buttons.sendMenuCard(sock, jid, {
          text: lines.join('\n'), footer: s.footer, buttonText: 'Choose a song', section: 'Results', style: 'list',
          rows: list.map((v, i) => ({ title: `${i + 1}. ${clip(v.title, 20)}`, description: `${v.timestamp || '-'} • ${clip(v.author?.name, 40)}`, rowId: `${prefix}song ${v.url}` })),
          image: thumb ? { image: thumb } : null
        }, m);
        return;
      } catch (e) { console.warn('[yts] buttons failed, using the number reply:', e.message); }
    }

    const body = [...lines, '*Reply to this message with a number (1-' + list.length + ')*', '', `_${s.footer}_`].join('\n');
    let msg;
    try { msg = thumb ? await sock.sendMessage(jid, { image: thumb, caption: body }, { quoted: m }) : null; } catch {}
    if (!msg) msg = await sock.sendMessage(jid, { text: body }, { quoted: m });
    pending.set(sock, jid, senderKey, {
      menuId: msg.key.id,
      run: async (n) => {
        const v = list[n - 1];
        if (!v) return sock.sendMessage(jid, { text: `Reply with a number from 1 to ${list.length}.` }, { quoted: m });
        await loader.registry.get('song').run({ ...ctx, text: v.url, args: [v.url] });
      }
    });
  }
};
