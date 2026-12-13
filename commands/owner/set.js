const settings = require('../../lib/settings');

// Everything on the website's Settings page, as a command.   .set            → show all
//                                                            .set <key> <value>
const TEXT = { name: 'botName', footer: 'footer', prefix: 'prefix', owner: 'mainOwner', ownername: 'ownerName', rejectmsg: 'rejectMsg', forward: 'forwardTo', statusemoji: 'statusEmoji', sendmsg: 'sendMsg' };
const BOOL = { buttons: 'buttons', button: 'buttons', callreject: 'callReject', viewonce: 'viewOnce', antidelete: 'antidelete', statusview: 'statusView', statusreact: 'statusReact', send: 'statusSend' };

module.exports = {
  name: 'set', aliases: ['settings', 'config'], owner: true,
  desc: 'Change any setting (same as the Settings website)',
  usage: '.set name <text> | footer <text> | prefix <x> | owner <number> | ownername <text> | forward <number|off> | buttons on|off | menustyle buttons|select | callreject on|off | rejectmsg <text> | viewonce on|off | antidelete on|off | dest inbox|chat | send on|off | sendmsg <text|off>',
  async run({ sock, args, reply, prefix }) {
    const id = sock.sessionId;
    const key = (args[0] || '').toLowerCase();
    const value = args.slice(1).join(' ').trim();
    const on = (v) => /^(on|true|yes|1|enable)$/i.test(v);
    const off = (v) => /^(off|false|no|0|disable)$/i.test(v);

    if (!key) {
      const c = settings.get(id);
      return reply(
        `⚙️ *Settings*\n\n` +
        `• name      : ${c.botName}\n• footer    : ${c.footer}\n• prefix    : ${c.prefix}\n` +
        `• owner     : ${c.mainOwner || '—'}\n• ownername : ${c.ownerName}\n` +
        `• forward   : ${c.forwardTo || '— (own inbox)'}\n` +
        `• buttons   : ${c.buttons ? 'ON' : 'OFF'}\n• menustyle : ${c.menuStyle}\n• callreject: ${c.callReject ? 'ON' : 'OFF'}\n• viewonce  : ${c.viewOnce ? 'ON' : 'OFF'}\n` +
        `• antidelete: ${c.antidelete ? 'ON' : 'OFF'} → ${c.antideleteDest}\n` +
        `• statusview: ${c.statusView ? 'ON' : 'OFF'}\n• statusreact: ${c.statusReact ? 'ON' : 'OFF'} ${c.statusEmoji || '(random)'}\n• send      : ${c.statusSend ? 'ON' : 'OFF'}\n• sendmsg   : ${c.sendMsg || '—'}\n\n` +
        `Change: ${prefix}set <key> <value>   e.g. ${prefix}set name My Bot\n` +
        `Forward deleted/view-once items to another number: ${prefix}set forward 94771234567  (off = back to own inbox)`
      );
    }

    if (TEXT[key]) {
      if (key === 'forward' && off(value)) { settings.set(id, { forwardTo: '' }); return reply('✅ Forward *off* – items go to the bot number\'s own inbox.'); }
      if (key === 'sendmsg' && off(value)) { settings.set(id, { sendMsg: '' }); return reply('✅ .send message *removed*'); }
      if (!value) return reply(`Usage: ${prefix}set ${key} <value>`);
      if (key === 'prefix' && value.length > 3) return reply('⚠️ Prefix can be 1–3 characters.');
      if ((key === 'forward' || key === 'owner') && value.replace(/\D/g, '').length < 8) return reply('⚠️ Send the number with country code, e.g. 94771234567');
      const out = settings.set(id, { [TEXT[key]]: value })[TEXT[key]];
      return reply(`✅ ${key} = ${out}`);
    }
    if (BOOL[key]) {
      if (!on(value) && !off(value)) return reply(`Usage: ${prefix}set ${key} on | off`);
      settings.set(id, { [BOOL[key]]: on(value) });
      return reply(`✅ ${key} ${on(value) ? 'ON' : 'OFF'}`);
    }
    if (key === 'menustyle') {
      if (!/^(buttons|select)$/i.test(value)) return reply(`Usage: ${prefix}set menustyle buttons | select`);
      settings.set(id, { menuStyle: value.toLowerCase() });
      return reply(`✅ Menu style: ${value.toLowerCase()}`);
    }
    if (key === 'dest') {
      if (!/^(inbox|chat)$/i.test(value)) return reply(`Usage: ${prefix}set dest inbox | chat`);
      settings.set(id, { antideleteDest: value.toLowerCase() });
      return reply(`✅ Anti-delete destination: ${value.toLowerCase()}`);
    }
    return reply(`⚠️ Unknown setting "${key}". Send ${prefix}set to see them all.`);
  }
};
