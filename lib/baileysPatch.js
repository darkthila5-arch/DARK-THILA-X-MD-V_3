// Opt-in support for WhatsApp BUSINESS numbers (view-once needs a phone-class companion identity).
// Stock Baileys can only declare the personal "Android" identity, which the WhatsApp Business app rejects with
// "Use the same app on both devices". Per Baileys issue #2782 a Business account links (and receives view-once) when
//   1) ClientPayload.UserAgent.platform = SMB_ANDROID   2) ClientPayload.webInfo is sent   3) companion_platform_id = CHROME.
// This file patches the installed Baileys in a small, idempotent, fail-closed way: every text must match exactly or NOTHING
// is written. The patch only has an effect for sockets created with browser[1] === 'SMB_Android'; everything else is untouched.
const fs = require('fs');
const path = require('path');

const EDITS = [
  ['lib/Utils/validate-connection.js', [
    ["platform: config.browser[1].toLocaleLowerCase().includes('android')",
     "platform: config.browser[1] === 'SMB_Android' ? proto.ClientPayload.UserAgent.Platform.SMB_ANDROID : config.browser[1].toLocaleLowerCase().includes('android')"],
    ["if (!config.browser[1].toLocaleLowerCase().includes('android')) {",
     "if (config.browser[1] === 'SMB_Android' || !config.browser[1].toLocaleLowerCase().includes('android')) {"],
    ["if (platformType === 'ANDROID') {",
     "if (platformType === 'ANDROID' || platformType === 'SMB_ANDROID') {"]
  ]],
  ['lib/Utils/companion-reg-client-utils.js', [
    ["    if (browserName === 'Desktop') {",
     "    if (browserName === 'SMB_Android') return CompanionWebClientType.CHROME;\n    if (browserName === 'Desktop') {"]
  ]]
];

function findBaileys() {
  for (const base of [path.join(__dirname, '..'), process.cwd()]) {
    const dir = path.join(base, 'node_modules', '@whiskeysockets', 'baileys');
    if (fs.existsSync(path.join(dir, 'package.json'))) return dir;
  }
  return null;
}

function apply() {
  const dir = findBaileys();
  if (!dir) return console.warn('[business-patch] Baileys not found – Business linking not available');
  const plan = [];
  for (const [rel, pairs] of EDITS) {
    const file = path.join(dir, rel);
    let text;
    try { text = fs.readFileSync(file, 'utf8'); } catch { return console.warn('[business-patch] cannot read', rel, '– not applied'); }
    let changed = false;
    for (const [from, to] of pairs) {
      if (text.includes(to)) continue;                       // already patched
      if (!text.includes(from)) return console.warn('[business-patch] this Baileys version looks different (', rel, ') – not applied');
      text = text.replace(from, () => to); changed = true;
    }
    if (changed) plan.push([file, text]);
  }
  if (!plan.length) return console.log('[business-patch] already active');
  for (const [file, text] of plan) fs.writeFileSync(file, text);
  console.log('[business-patch] applied – WhatsApp Business numbers can be linked');
}

try { apply(); } catch (e) { console.warn('[business-patch] failed:', e.message); }
module.exports = {};
