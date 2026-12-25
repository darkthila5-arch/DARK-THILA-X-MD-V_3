// .settag <text> | remove : the bot number's OWN member tag in this group (WhatsApp lets nobody set another's)
module.exports = {
  name: 'settag',
  aliases: ['membertag'],
  desc: 'Set my member tag in this group (.settag text / remove)',
  group: true,
  owner: true,
  async run({ sock, jid, text, reply, prefix }) {
    const value = String(text || '').trim();
    if (!value) return reply(`Usage: ${prefix}settag VIP  |  ${prefix}settag remove`);
    if (!sock.updateMemberLabel) return reply('⚠️ Member tags need the newer library (Baileys 7.3.0).');
    const tag = value.toLowerCase() === 'remove' ? '' : value.slice(0, 30);
    await sock.updateMemberLabel(jid, tag);
    if (!tag) return reply('🏷️ Tag removed.');
    // WhatsApp itself shows the "Admin" badge, only when this account really is a group admin
    const digits = (j) => String(j || '').split(/[:@]/)[0];
    const mine = [sock.user?.id, sock.user?.lid].filter(Boolean).map(digits);
    let admin = false;
    try {
      const meta = await sock.groupMetadata(jid);
      admin = meta.participants.some((p) => p.admin && [p.id, p.lid, p.phoneNumber].some((x) => x && mine.includes(digits(x))));
    } catch {}
    await reply(`✅ *MEMBER TAG SENT*\n\n🏷️ Tag: *${tag}*\n👑 Admin badge: *${admin ? 'Shown' : 'Not shown (make me admin)'}*\n\n_This tag is set for the bot account in this group._`);
  }
};
