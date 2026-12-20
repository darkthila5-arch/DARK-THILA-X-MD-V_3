// .warn @user | (reply) [reason]
const { targets, num } = require('../../lib/helpers');
const groupcfg = require('../../lib/groupcfg');
const pids = (p) => [num(p.id), num(p.phoneNumber), num(p.jid), num(p.lid)].filter(Boolean);
module.exports = {
  name: 'warn', desc: 'Warn a member (kicked at the warn limit)', usage: '.warn @user [reason]',
  group: true, admin: true,
  async run({ sock, jid, m, args, reply, meta, isBotAdmin }) {
    const t = targets(m, args);
    if (!t.length) return reply('Tag or reply to a user.');
    const who = t[0], n0 = num(who);
    if (meta?.participants.some((p) => p.admin && pids(p).includes(n0))) return reply("⚠️ You can't warn an admin.");
    const sid = sock.sessionId, cfg = groupcfg.get(sid, jid);
    const reason = args.filter((a) => !/^@?\d{6,}$/.test(a)).join(' ').trim();
    const n = groupcfg.addWarn(sid, jid, n0);
    if (n >= cfg.warnLimit) {
      groupcfg.clearWarn(sid, jid, n0);
      if (!isBotAdmin) return sock.sendMessage(jid, { text: `⚠️ @${n0} reached ${n}/${cfg.warnLimit} warnings, but I am not an admin so I cannot remove them.`, mentions: [who] }, { quoted: m });
      await sock.groupParticipantsUpdate(jid, [who], 'remove').catch(() => {});
      return sock.sendMessage(jid, { text: `🚫 @${n0} was removed: ${n}/${cfg.warnLimit} warnings.`, mentions: [who] }, { quoted: m });
    }
    return sock.sendMessage(jid, { text: `⚠️ @${n0} has been warned.${reason ? `\nReason: ${reason}` : ''}\nWarnings: ${n}/${cfg.warnLimit}`, mentions: [who] }, { quoted: m });
  }
};
