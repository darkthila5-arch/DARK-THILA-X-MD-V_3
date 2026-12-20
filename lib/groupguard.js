// Group protection: anti-link (delete / warn / kick) and welcome / goodbye messages.
const settings = require('./settings');
const groupcfg = require('./groupcfg');
const { num, getText } = require('./helpers');

const pids = (p) => [num(p.id), num(p.phoneNumber), num(p.jid), num(p.lid)].filter(Boolean);
const LINK_WA = /chat\.whatsapp\.com\/[A-Za-z0-9]{8,}/i;
const LINK_ANY = /(https?:\/\/|www\.|wa\.me\/|t\.me\/|chat\.whatsapp\.com\/|\b[a-z0-9-]{2,}\.(?:com|net|org|lk|io|me|xyz|info|co|tv|gg|ly|app|site|online|link)\b)/i;

// group info is cached for a minute (anti-link only looks it up when a message really has a link)
const metaCache = new Map();
async function metaOf(sock, jid) {
  const k = `${sock.sessionId}|${jid}`;
  const c = metaCache.get(k);
  if (c && Date.now() - c.t < 60000) return c.meta;
  const meta = await sock.groupMetadata(jid);
  metaCache.set(k, { t: Date.now(), meta });
  return meta;
}
setInterval(() => { const n = Date.now(); for (const [k, v] of metaCache) if (v.t < n - 120000) metaCache.delete(k); }, 120000).unref();

// ---- anti-link ------------------------------------------------------------------------------------------------
// returns true when the message was handled (removed)
async function onMessage(sock, m) {
  const key = m.key, jid = key.remoteJid;
  if (!jid?.endsWith('@g.us') || key.fromMe) return false;
  const cfg = groupcfg.get(sock.sessionId, jid);
  if (cfg.antilink === 'off') return false;
  const text = getText(m);
  if (!text || !(cfg.antilinkAll ? LINK_ANY : LINK_WA).test(text)) return false;

  let meta;
  try { meta = await metaOf(sock, jid); } catch (e) { console.warn(`[${sock.sessionId}] antilink: group info failed (${e.message})`); return false; }
  const senderNums = new Set([key.participant, key.participantAlt, key.participantPn, key.senderPn].filter(Boolean).map(num));
  const sessionNums = [num(sock.user.id), num(sock.user.lid)].filter(Boolean);
  const s = settings.get(sock.sessionId);
  const mainNum = String(s.mainOwner || '').replace(/\D/g, '');
  const isOwner = sessionNums.some((n) => senderNums.has(n)) || (mainNum && senderNums.has(mainNum));
  const isAdmin = meta.participants.some((p) => p.admin && pids(p).some((i) => senderNums.has(i)));
  if (isOwner || isAdmin) return false;
  if (!meta.participants.some((p) => p.admin && pids(p).some((i) => sessionNums.includes(i)))) return false; // cannot delete without admin

  const who = key.participant;
  const tag = '@' + num(who);
  await sock.sendMessage(jid, { delete: key }).catch((e) => console.warn(`[${sock.sessionId}] antilink delete failed: ${e.message}`));

  if (cfg.antilink === 'kick') {
    await sock.groupParticipantsUpdate(jid, [who], 'remove').catch(() => {});
    await sock.sendMessage(jid, { text: `🚫 ${tag} was removed: links are not allowed here.`, mentions: [who] });
  } else if (cfg.antilink === 'warn') {
    const n = groupcfg.addWarn(sock.sessionId, jid, num(who));
    if (n >= cfg.warnLimit) {
      groupcfg.clearWarn(sock.sessionId, jid, num(who));
      await sock.groupParticipantsUpdate(jid, [who], 'remove').catch(() => {});
      await sock.sendMessage(jid, { text: `🚫 ${tag} was removed: ${n}/${cfg.warnLimit} warnings (links are not allowed).`, mentions: [who] });
    } else {
      await sock.sendMessage(jid, { text: `⚠️ ${tag} links are not allowed here.\nWarning ${n}/${cfg.warnLimit}`, mentions: [who] });
    }
  } else {
    await sock.sendMessage(jid, { text: `⚠️ ${tag} links are not allowed here.`, mentions: [who] });
  }
  return true;
}

// ---- welcome / goodbye ----------------------------------------------------------------------------------------
const DEFAULT_TEXT = {
  welcome: '👋 Welcome {user} to *{group}*!\n👥 Members: {count}',
  goodbye: '👋 Goodbye {user}, take care!'
};
const render = (tpl, v) => String(tpl).replace(/\\n/g, '\n').replace(/\{user\}/gi, v.user).replace(/\{group\}/gi, v.group).replace(/\{count\}/gi, v.count);

async function onParticipants(sock, ev) {
  const kind = ev.action === 'add' ? 'welcome' : ev.action === 'remove' ? 'goodbye' : null;
  if (!kind) return;
  const cfg = groupcfg.get(sock.sessionId, ev.id);
  if (!cfg[kind]) return;
  let meta = {};
  try { meta = await sock.groupMetadata(ev.id); } catch {}
  const me = [num(sock.user.id), num(sock.user.lid)].filter(Boolean);
  const s = settings.get(sock.sessionId);
  for (const p of ev.participants || []) {
    const jid = typeof p === 'string' ? p : (p.phoneNumber || p.id);
    if (!jid || me.includes(num(jid))) continue;
    const text = render(cfg[kind + 'Text'] || DEFAULT_TEXT[kind], { user: '@' + num(jid), group: meta.subject || 'the group', count: String(meta.participants?.length || '') }) + `\n\n${s.footer}`;
    let sent = false;
    if (kind === 'welcome') { // the new member's profile picture on top (when it is public)
      try {
        const url = await sock.profilePictureUrl(jid, 'image');
        if (url) { await sock.sendMessage(ev.id, { image: { url }, caption: text, mentions: [jid] }); sent = true; }
      } catch {}
    }
    if (!sent) await sock.sendMessage(ev.id, { text, mentions: [jid] }).catch((e) => console.warn(`[${sock.sessionId}] ${kind} failed: ${e.message}`));
  }
}

// ---- .welcome / .goodbye commands -----------------------------------------------------------------------------------
function toggleCommand(kind) {
  const label = kind === 'welcome' ? 'Welcome' : 'Goodbye';
  return {
    name: kind, desc: `${label} message for this group`, usage: `.${kind} on | .${kind} off | .${kind} <your text> | .${kind} reset`,
    group: true, admin: true,
    async run({ sock, jid, text, reply, prefix }) {
      const sid = sock.sessionId, arg = String(text || '').trim();
      const set = (p) => groupcfg.set(sid, jid, p);
      if (/^on$/i.test(arg)) { set({ [kind]: true }); return reply(`✅ ${label} message is ON.`); }
      if (/^off$/i.test(arg)) { set({ [kind]: false }); return reply(`✅ ${label} message is OFF.`); }
      if (/^(reset|default)$/i.test(arg)) { set({ [kind + 'Text']: '' }); return reply(`✅ ${label} text is back to the default.`); }
      if (arg) {
        set({ [kind]: true, [kind + 'Text']: arg.slice(0, 500) });
        return reply(`✅ ${label} message saved and turned ON.\n\n*Preview:*\n` + render(arg.slice(0, 500), { user: '@user', group: 'Group name', count: '25' }));
      }
      const c = groupcfg.get(sid, jid);
      return reply([`📢 *${label} message*: ${c[kind] ? '✅ ON' : '❌ OFF'}`, '', 'Text:', c[kind + 'Text'] || DEFAULT_TEXT[kind], '',
        `${prefix}${kind} on / off`, `${prefix}${kind} <your text>   (use {user} {group} {count})`, `${prefix}${kind} reset`].join('\n'));
    }
  };
}

module.exports = { onMessage, onParticipants, toggleCommand, render };
