// WhatsApp rejects outdated client versions with "405 Connection Failure" (no QR is ever shown).
// Baileys' bundled / GitHub-hosted version goes stale, so we read the CURRENT version from web.whatsapp.com.
const baileys = require('@whiskeysockets/baileys');

let cached = null; // { version, at }
const TTL = 30 * 60 * 1000;

async function fromWebSw() {
  const r = await fetch('https://web.whatsapp.com/sw.js', {
    headers: {
      'sec-fetch-site': 'none',
      'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    },
    signal: AbortSignal.timeout(8000)
  });
  const m = (await r.text()).match(/\\?"client_revision\\?":\s*(\d+)/);
  if (!m) throw new Error('client_revision not found');
  return [2, 3000, Number(m[1])];
}

async function viaBaileys(fnName, requireLatest) {
  const fn = baileys[fnName] || baileys.default?.[fnName];
  if (typeof fn !== 'function') throw new Error(fnName + ' not available');
  const r = await fn();
  if (!r?.version) throw new Error(fnName + ' returned nothing');
  if (requireLatest && r.isLatest === false) throw new Error(fnName + ' could only give its bundled (old) version');
  return r.version;
}

async function resolve() {
  // 0) manual override, e.g. WA_VERSION=2,3000,1056658690
  if (process.env.WA_VERSION) {
    const v = process.env.WA_VERSION.split(/[,.\s]+/).map(Number).filter(Boolean);
    if (v.length === 3) return { version: v, source: 'WA_VERSION env' };
  }
  const steps = [
    ['web.whatsapp.com', fromWebSw],
    ['fetchLatestWaWebVersion', () => viaBaileys('fetchLatestWaWebVersion', true)],
    ['fetchLatestBaileysVersion', () => viaBaileys('fetchLatestBaileysVersion')]
  ];
  for (const [source, fn] of steps) {
    try { return { version: await fn(), source }; }
    catch (e) { console.warn(`[wa-version] ${source} failed: ${e.message}`); }
  }
  return { version: undefined, source: 'Baileys default' }; // let Baileys use its bundled version
}

async function get() {
  if (cached && Date.now() - cached.at < TTL) return cached.version;
  const { version, source } = await resolve();
  console.log(`[wa-version] using ${version ? version.join('.') : 'default'} (${source})`);
  if (version) cached = { version, at: Date.now() };
  return version;
}

const clear = () => { cached = null; }; // call after a 405 so the next attempt re-resolves

module.exports = { get, clear };
