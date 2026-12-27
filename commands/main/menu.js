const { fmtUptime, sendCard } = require('../../lib/helpers');
const buttons = require('../../lib/buttons');
const settings = require('../../lib/settings');

// ───── MENU LOOK ─────  (change any symbol here; plain text symbols, no emojis)
// category -> [symbol, title]   (new folders get the DEFAULT symbol automatically)
const CAT = {
  Main:     ['❖', 'GENERAL'],
  Group:    ['✦', 'GROUP'],
  Download: ['◈', 'DOWNLOAD'],
  News:     ['✧', 'NEWS'],
  Sticker:  ['✿', 'STICKER'],
  Status:   ['❂', 'STATUS'],
  Owner:    ['✪', 'OWNER']
};
const DEFAULT = '❃';   // symbol for a new category
const ARROW = '➤';     // in front of every line / command
const LOCK = '✦';      // shown after owner-only commands
// shown after the command name, e.g.  .song <name>   (a command's own `usage` field wins)
const ARGS = {
  tt: '<link>', fb: '<link>', ig: '<link>', tw: '<link>', pin: '<link>', tts: '<search>', apk: '<app name>',
  song: '<name>', video: '<name>', yts: '<name>', sticker: '<pack | author>', take: '<pack | author>',
  add: '<number>', setname: '<text>', setdesc: '<text>', setbotname: '<text>', setfooter: '<text>'
};

// 𝐁𝐎𝐋𝐃 𝐒𝐄𝐑𝐈𝐅 letters for the headings
const bold = (t) => [...t].map((ch) => {
  const c = ch.codePointAt(0);
  if (c >= 65 && c <= 90) return String.fromCodePoint(0x1d400 + c - 65);
  if (c >= 97 && c <= 122) return String.fromCodePoint(0x1d41a + c - 97);
  if (c >= 48 && c <= 57) return String.fromCodePoint(0x1d7ce + c - 48);
  return ch;
}).join('');

// order inside each box (commands not listed come after, alphabetically)
const PREF = ['alive', 'ping', 'runtime', 'about', 'owner', 'status', 'tt', 'tts', 'fb', 'ig', 'tw', 'pin', 'song', 'video', 'yts', 'apk',
  'news', 'hiru', 'derana', 'itn', 'newson'];
const rank = (c) => { const i = PREF.indexOf(c.name); return i < 0 ? 999 : i; };

const argsOf = (c) => {
  if (c.usage) { const a = c.usage.replace(/^\S+\s*/, '').trim(); if (a) return ' ' + a; }
  return ARGS[c.name] ? ' ' + ARGS[c.name] : '';
};

// A usage like ".set name <text> | footer <text> | …" is listed one option per line (each line is a complete, copyable
// command). Owner commands always; other commands only when the options are long.
const INLINE_MAX = 34;
function optionLines(c, prefix) {
  if (!c.usage) return null;
  const items = c.usage.split(/\s+\|\s+/).map((x) => x.trim()).filter(Boolean);
  if (items.length < 3) return null;
  if (!c.owner && c.usage.replace(/^\S+\s*/, '').length <= INLINE_MAX) return null; // owner commands are ALWAYS listed one per line
  return items.map((x) => (x.startsWith('.') ? prefix + x.slice(1) : `${prefix}${c.name} ${x}`));
}

module.exports = {
  name: 'menu',
  aliases: ['help', 'cmds'],
  desc: 'Show all commands',
  async run({ sock, jid, m, s, prefix, commands, args, isGroup, isOwner }) {
    const tz = 'Asia/Colombo';
    const now = new Date();
    const date = now.toLocaleDateString('en-GB', { timeZone: tz, day: '2-digit', month: 'short', year: 'numeric' });
    const time = now.toLocaleTimeString('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: true });

    const cats = {};
    for (const c of commands) (cats[c.category] = cats[c.category] || []).push(c); // box order = folder order
    for (const k of Object.keys(cats)) cats[k].sort((a, b) => rank(a) - rank(b));   // command order inside a box

    // .menu <category> | all  -> only that box
    const pick = String(args[0] || '').toLowerCase();
    const chosen = Object.keys(cats).find((k) => k.toLowerCase() === pick);

    const up = process.uptime();
    const upS = (up >= 86400 ? Math.floor(up / 86400) + 'd ' : '') + Math.floor((up % 86400) / 3600) + 'h ' + Math.floor((up % 3600) / 60) + 'm';

    let head = s.menuBoxes && !chosen && pick !== 'all' ? require('../../lib/boxmenu').head({ sock, m, s, commands, prefix, isOwner }) :
      `╭─❖ ${bold(s.botName)} ❖\n` +
      `│ ${ARROW} ${bold('Owner')} : ${bold(s.ownerName)}\n` +
      `│ ${ARROW} ${bold('Prefix')} : ${bold(prefix)}\n` +
      `│ ${ARROW} ${bold('Cmds')} : ${bold(String(commands.length))}\n` +
      `│ ${ARROW} ${bold('Uptime')} : ${bold(upS)}\n` +
      `│ ${ARROW} ${bold('Date')} : ${bold(date)}\n` +
      `╰────────────❖`;

    // Button menu. Style comes from the session's Settings page (menuStyle):
    //   buttons -> ONE message: bot image + text + one button per category + channel-forward look (private chats AND groups)
    //   select  -> bot image card, then an "Open menu" select list (groups: one interactive card with the select list)
    // If a style fails, the other one / the text menu is used.
    let headSent = false;
    // "Catalog image": the picture is a product card INSIDE the same message as the buttons / list / text
    const product = require('../../lib/catalog').productFor(sock, s, 'menuImage');
    const quoted = product ? require('../../lib/catalog').quoteFor(sock, s) : m;
    if (s.buttons && !chosen && pick !== 'all') {
      if (s.menuBoxes) { // boxes first, then the picture with the two buttons
        try {
          const box = require('../../lib/boxmenu');
          await box.sendBoxes(sock, jid, box.blocks({ sock, m, s, commands, prefix, isOwner }));
          head = `❖ ${bold(s.botName)} ❖`;
        } catch (e) { console.warn('[menu] boxes failed:', e.message); }
      }
      const rows = Object.entries(cats).map(([k, v]) => {
        const [icon, title] = CAT[k] || [DEFAULT, k.toUpperCase()];
        return { title: `${icon} ${bold(title)}`, short: `${icon} ${title}`, description: `${ARROW} ${v.length} commands`, rowId: `${prefix}menu ${k.toLowerCase()}` };
      });
      rows.push({ title: `❖ ${bold('ALL MENU')}`, short: '❖ ALL MENU', description: `${ARROW} ${commands.length} commands`, rowId: `${prefix}menu all` });
      const image = settings.imageFor(s, 'menuImage');
      const card = (style) => async () => { const r = await buttons.sendMenuCard(sock, jid, { text: head + '\n\n' + `Select a category ${ARROW}`, footer: s.footer, rows, image, style, product,
        // box menu: "List Command" button above the "Menu" list, like the reference
        ...(s.menuBoxes ? { style: 'list', buttonText: 'Menu', extra: { text: '📄 List Command', id: `${prefix}menu all` } } : {}) }, quoted); console.log(`[menu] sent ${style} card`); return r; };
      const selectPrivate = async () => { // image card + classic list message (works on phone and WhatsApp Web)
        await sendCard(sock, jid, m, `${head}\n\n${s.footer}`, 'menuImage');
        headSent = true;
        return buttons.sendList(sock, jid, { text: `Select a category ${ARROW}`, footer: s.footer, buttonText: 'Open menu', rows }, m);
      };
      // Every style sends ONE message (image + buttons) in private chats AND groups; the old two-message flow is only the last fallback.
      const order = s.menuBoxes ? [card('list'), card('quick')] : s.menuStyle === 'select'
        ? [card('list'), card('quick'), ...(isGroup ? [] : [selectPrivate])]
        : [card('quick'), card('list'), ...(isGroup ? [] : [selectPrivate])];
      for (const attempt of order) {
        try { return await attempt(); } catch (e) { console.warn(`[menu] ${s.menuStyle} style failed:`, e.message); }
      }
    }

    let body = '', hasOwner = false;
    for (const [cat, list] of Object.entries(cats)) {
      if (chosen && cat !== chosen) continue;
      const [icon, title] = CAT[cat] || [DEFAULT, cat.toUpperCase()];
      body += `\n╭─${icon} ${bold(title)} ${icon}\n`;
      for (const c of list) {
        const lines = optionLines(c, prefix);
        if (lines) lines.forEach((l, i) => { body += `│ ${ARROW} ${l}${i === 0 && c.owner ? ' ' + LOCK : ''}\n`; });
        else body += `│ ${ARROW} ${prefix}${c.name}${argsOf(c)}${c.owner ? ' ' + LOCK : ''}\n`;
        if (c.owner) hasOwner = true;
      }
      body += `╰────────────${icon}\n`;
    }
    if (hasOwner) body += `\n${LOCK} = ${bold('owner only')}\n`;
    body += `\n${s.footer}`;

    // category / all, catalog style: the same button message as the main menu (a product message on its own is rejected)
    if (product && s.buttons && (chosen || pick === 'all')) {
      const rows = [{ title: '📜 Menu', short: '📜 Menu', rowId: `${prefix}menu` }];
      try {
        return await buttons.sendMenuCard(sock, jid, { text: `${head}\n${body}`, footer: s.footer, rows, style: 'quick', product }, quoted);
      } catch (e) { console.warn('[menu] catalog category failed:', e.message); require('../../lib/errlog').add(sock.sessionId, 'catalog menu', e.message); }
    }

    if (headSent) return sock.sendMessage(jid, { text: body.trim() }, { quoted: m });
    // image captions are limited in length: a category (or a short menu) = ONE message with the image, the full menu = image card + the command list
    if (head.length + body.length < (chosen ? 2000 : 900)) return sendCard(sock, jid, m, `${head}\n${body}`, 'menuImage');
    await sendCard(sock, jid, m, `${head}\n\n${s.footer}`, 'menuImage');
    await sock.sendMessage(jid, { text: body.trim() }, { quoted: m });
  }
};
