const settings = require('../../lib/settings');

// Everything on the website's Settings page, as a command.   .set            → show all
//                                                            .set <key> <value>
const TEXT = { name: 'botName', footer: 'footer', prefix: 'prefix', owner: 'mainOwner', ownername: 'ownerName', rejectmsg: 'rejectMsg', forward: 'forwardTo', statusemoji: 'statusEmoji', sendmsg: 'sendMsg' };
const BOOL = { alwaysonline: 'alwaysOnline', buttons: 'buttons', button: 'buttons', callreject: 'callReject', viewonce: 'viewOnce', antidelete: 'antidelete', statusview: 'statusView', statusreact: 'statusReact', send: 'statusSend' };

module.exports = {
  name: 'set', aliases: ['settings', 'config'], owner: true,
  desc: 'Change any setting (same as the Settings website)',
  // order = same groups as the Settings page: identity · menu · calls · savers · status
  usage: '.set | name <text> | footer <text> | prefix <x> | owner <number> | ownername <text> | buttons on|off | menustyle buttons|select | alwaysonline on|off | callreject on|off | rejectmsg <text> | viewonce on|off | antidelete on|off | dest inbox|chat | forward <number|off> | statusview on|off | statusreact on|off | statusemoji <emoji> | send on|off | sendmsg <text|off>',
  async run({ sock, args, reply, prefix }) {
    const id = sock.sessionId;
    const key = (args[0] || '').toLowerCase();
    const value = args.slice(1).join(' ').trim();
    const on = (v) => /^(on|true|yes|1|enable)$/i.test(v);
    const off = (v) => /^(off|false|no|0|disable)$/i.test(v);

    if (!key) {
      const c = settings.get(id);
      const yn = (v) => (v ? 'ON' : 'OFF');
      const rows = [
        ['name', c.botName], ['footer', c.footer], ['prefix', c.prefix], ['owner', c.mainOwner || '—'], ['ownername', c.ownerName],
        ['buttons', yn(c.buttons)], ['menustyle', c.menuStyle],
        ['alwaysonline', yn(c.alwaysOnline)],
        ['callreject', yn(c.callReject)], ['rejectmsg', c.rejectMsg || '—'],
        ['viewonce', yn(c.viewOnce)], ['antidelete', yn(c.antidelete)], ['dest', c.antideleteDest],
        ['forward', c.forwardTo || '— (own inbox)'],
        ['statusview', yn(c.statusView)], ['statusreact', yn(c.statusReact)], ['statusemoji', c.statusEmoji || 'random'],
        ['send', yn(c.statusSend)], ['sendmsg', c.sendMsg || '—']
      ];
      return reply(
        `╭─❖ SETTINGS ❖\n` +
        rows.map(([k, v]) => `│ ➤ ${k.padEnd(11)}: ${v}`).join('\n') + '\n' +
        `╰────────────❖\n\n` +
        `Change: ${prefix}set <name> <value>\n` +
        `Example: ${prefix}set name My Bot\n` +
        `Forward deleted / view-once items to another number: ${prefix}set forward 94771234567  (off = own inbox)`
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
      if (!/^(buttons|select|catalog)$/i.test(value)) return reply(`Usage: ${prefix}set menustyle buttons | select | catalog`);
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
