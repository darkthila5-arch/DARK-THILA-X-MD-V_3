const settings = require('./settings');
const loader = require('./loader');
const { num, getText, getQuotedId } = require('./helpers');
const pending = require('./pending');
const { react, emojiFor, track } = require('./react');

const pids = (p) => [num(p.id), num(p.phoneNumber), num(p.jid)].filter(Boolean);

module.exports = async function handle(sock, m) {
  const s = settings.get(sock.sessionId);
  // admin locks (/sessions page) count the same as the session's own switched-off commands
  s.disabledCmds = [...new Set([...s.disabledCmds, ...require('./admincmds').blocked(sock.sessionId)])];
  const text = getText(m).trim();
  const key = m.key;
  const jid = key.remoteJid;
  const isGroup = jid.endsWith('@g.us');
  const reply = (t) => sock.sendMessage(jid, { text: t }, { quoted: m });
  const senderKey = num(key.fromMe ? sock.user.id : (key.participant || jid));

  require('./afk').check(sock, m, s.prefix).catch((e) => console.warn('[afk]', e.message));

  // auto read / auto typing (Settings page)
  if (!key.fromMe) {
    if (s.autoRead) sock.readMessages([key]).catch(() => {});
    if (s.autoPresence !== 'off') {
      sock.sendPresenceUpdate(s.autoPresence, jid).catch(() => {});
      setTimeout(() => sock.sendPresenceUpdate('paused', jid).catch(() => {}), 4000);
    }
  }

  // "reply with a number" menus (download commands)
  if (/^[1-5]$/.test(text)) {
    try { if (await pending.tryHandle({ sock, jid, isGroup, senderKey, text, quotedId: getQuotedId(m), reply, key })) return; }
    catch (e) { console.error('[pending]', e.message); }
  }

  // anti-link: a message with a link from a non-admin is removed (only groups where .antilink is ON)
  if (isGroup && !key.fromMe) {
    try { if (await require('./groupguard').onMessage(sock, m)) return; } catch (e) { console.warn(`[${sock.sessionId}] antilink: ${e.message}`); }
  }

  const automod = require('./automod');
  try { if (await automod.guard(sock, m)) return; } catch (e) { console.warn(`[${sock.sessionId}] automod: ${e.message}`); }

  // snake: a single w / a / s / d moves this player's running game
  if (/^[wasd]$/i.test(text)) {
    const game = !s.disabledCmds.includes('tsnake') && loader.registry.get('tsnake');
    if (game && (s.botMode !== 'private' || key.fromMe) && await game.move({ sock, jid, s, senderKey, prefix: s.prefix }, text.toLowerCase())) return;
  }

  if (!text.startsWith(s.prefix)) return automod.autoReply(sock, m, text);

  const [raw, ...args] = text.slice(s.prefix.length).trim().split(/\s+/);
  const cmd = loader.registry.get((raw || '').toLowerCase());
  if (!cmd) return;

  // every id the sender could appear as (phone jid / lid)
  const senderNums = new Set(
    [key.fromMe ? sock.user.id : key.participant, key.participantAlt, key.participantPn, key.remoteJidAlt, key.senderPn, isGroup ? null : jid]
      .filter(Boolean).map(num)
  );
  const sessionNums = [num(sock.user.id), num(sock.user.lid)].filter(Boolean);
  const mainNum = String(s.mainOwner || '').replace(/\D/g, '');

  // another linked session's owner using an owner command in a group both bots are in: this bot stays silent
  // (otherwise it would answer "Owner only" / react 🚫 to a command meant for the other bot)
  if (isGroup && cmd.owner && !key.fromMe) {
    try {
      const others = require('./bot').list().filter((x) => x.id !== sock.sessionId && x.number).map((x) => String(x.number));
      if (others.some((n) => senderNums.has(n)) && !sessionNums.some((n) => senderNums.has(n)) && !(mainNum && senderNums.has(mainNum))) return;
    } catch {}
  }

  // 3 s between commands per person (owner is not limited)
  const owner = key.fromMe || (mainNum && senderNums.has(mainNum));
  if (!owner && !cmd.noCooldown && !automod.cooled(`cmd:${sock.sessionId}:${senderKey}`, 3000)) return;

  let meta = null;
  if (isGroup && (cmd.admin || cmd.botAdmin || cmd.needMeta || cmd.owner || s.botMode === 'private')) {
    try { // a failed group lookup (WhatsApp rate limit …) must not kill the command
      meta = await sock.groupMetadata(jid);
      const me = meta.participants.find((p) => pids(p).some((i) => senderNums.has(i)));
      if (me) pids(me).forEach((i) => senderNums.add(i));
    } catch (e) {
      console.warn(`[${sock.sessionId}] group info failed (${e.message})`);
      if (cmd.admin || cmd.botAdmin || cmd.needMeta) return reply('⚠️ Could not read the group info right now, try again in a few seconds.');
    }
  }

  const isSessionOwner = !!key.fromMe || sessionNums.some((n) => senderNums.has(n)); // linked number
  const isMainOwner = !!mainNum && senderNums.has(mainNum);                          // main owner
  const isOwner = isSessionOwner || isMainOwner;

  if (s.disabledCmds.includes(cmd.name)) return; // switched off on the Settings page
  if (s.botMode === 'private' && !isOwner) return; // private mode: stay silent for others
  if (require('./premium').locked(sock.sessionId, cmd.name)) return reply(s.sinhala ? `⭐ Premium command එකක්. විස්තර සඳහා ${s.prefix}plan` : `⭐ Premium command. Type ${s.prefix}plan for details.`);

  let isAdmin = false, isBotAdmin = false;
  if (meta) {
    isAdmin = meta.participants.some((p) => p.admin && pids(p).some((i) => senderNums.has(i)));
    isBotAdmin = meta.participants.some((p) => p.admin && pids(p).some((i) => sessionNums.includes(i)));
  }

  const denied = (cmd.group && !isGroup) || (cmd.owner && !isOwner) ||
    (cmd.admin && !isAdmin && !isOwner) || (cmd.botAdmin && !isBotAdmin);
  react(sock, jid, key, denied ? '🚫' : emojiFor(cmd));

  if (cmd.group && !isGroup) return reply(s.sinhala ? '⚠️ මේ command එක group වල විතරයි.' : '⚠️ This command works in groups only.');
  if (cmd.owner && !isOwner) return reply(s.sinhala ? '⚠️ Owner ට විතරයි.' : '⚠️ Owner only command.');
  if (cmd.admin && !isAdmin && !isOwner) return reply(s.sinhala ? '⚠️ Admins ලට විතරයි.' : '⚠️ Admins only.');
  if (cmd.botAdmin && !isBotAdmin) return reply(s.sinhala ? '⚠️ මුලින්ම මාව admin කරන්න.' : '⚠️ Make me an admin first.');

  const tag = `[${sock.sessionId}] ${s.prefix}${cmd.name} (${isGroup ? 'group' : 'private'}, buttons ${s.buttons ? 'on' : 'off'})`;
  console.log(tag + ' received');

  require('./extras').hit(cmd.name);

  const ctx = {
    sock, m, jid, args, text: args.join(' '), reply, s, prefix: s.prefix, meta, senderKey,
    isGroup, isOwner, isSessionOwner, isMainOwner, isAdmin, isBotAdmin,
    commands: loader.list().filter((c) => !s.disabledCmds.includes(c.name))
  };

  require('./stats').hit(sock.sessionId);
  try { await track(sock, jid, key, cmd, () => cmd.run(ctx)); console.log(tag + ' done'); }
  catch (e) {
    console.error(tag + ' failed:', e.message, e.data || '', '\n' + String(e.stack || '').split('\n').slice(1, 9).join('\n'));
    require('./errlog').add(sock.sessionId, cmd.name, e.message);
    await reply('❌ Error: ' + e.message).catch((err) => console.error(tag + ' error reply also failed:', err.message));
  }
};
