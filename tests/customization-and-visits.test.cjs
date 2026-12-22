const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const context = vm.createContext({ MODULES: {} });
for (const name of ['data.js', 'appearance.js']) {
  const start = html.indexOf(`MODULES["${name}"]=`);
  const next = html.indexOf('\nMODULES[', start + 1);
  vm.runInContext(html.slice(start, next), context);
}
const appearance = context.MODULES['appearance.js'];
const triangle = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3';
test('OBJ import accepts geometry beyond both former limits and negative indices', async () => {
  const source = triangle + '\n' + 'v 2 2 2\n'.repeat(4000) + 'f 1 2 3\n'.repeat(7000) + 'f -4003 -4002 -4001';
  const imported = await appearance.importWorkshopModel({ name: 'large.obj', text: async () => source });
  const parsed = appearance.parseWorkshopOBJ(imported.source);
  assert.equal(parsed.positions.length / 3, 4003);
  assert.equal(parsed.indices.length / 3, 7002);
  assert.equal(appearance.parseWorkshopOBJ('v NaN 0 0\nf 1 1 1'), null);
  assert.equal(appearance.parseWorkshopOBJ('v 0 0 0\nf 1 1 1'), null);
  assert.equal(appearance.parseWorkshopOBJ(triangle + '\nf 0 2 3'), null);
});
test('old single-model saves migrate and unrestricted transforms survive a save round trip', () => {
  const model = { source: triangle, x: 42, y: -20, z: 100, size: 30, rotation: 720, pitch: -275, roll: 540 };
  const migrated = appearance.normalizeAppearance({ model });
  assert.equal(migrated.models.length, 1);
  const restored = appearance.normalizeAppearance(JSON.parse(JSON.stringify({ models: Array(12).fill(model) })));
  assert.equal(restored.models.length, 12);
  for (const field of ['x', 'y', 'z', 'size', 'rotation', 'pitch', 'roll']) assert.equal(restored.models[11][field], model[field]);
  assert.equal(appearance.workshopItems(restored).length, 0);
  assert.equal(appearance.normalizeAppearance({ models: [], model }).models.length, 0);
  assert.equal(appearance.normalizeAppearance({ models: [{ ...model, x: Infinity, size: -1 }] }).models[0].size, .85);
});

const trackerCode = fs.readFileSync(path.join(root, 'visit-tracker.js'), 'utf8');
const cookiesCode = fs.readFileSync(path.join(root, 'cookies.js'), 'utf8');
const choiceKey = 'hsw-consent-v1';
const accepted = JSON.stringify({ analytics: true, at: Date.now() - 3600000 });
function tracker({ noUUID = false, storage = new Map(), choice = accepted, nav = {}, host = 'hswar.cz', referrer = '', response = { ok: true }, fail = false, blockedStorage = false } = {}) {
  const requests = [], timers = [], events = new Map();
  const handlers = {}, dialog = {
    open: false, setAttribute() {}, addEventListener(n,f) { handlers[n] = f; },
    showModal() { this.open = true; }, close() { this.open = false; }
  };
  const local = new Map([[choiceKey, choice]]);
  const env = {
    window: {innerWidth: 1024}, location: { hostname: host, protocol: 'https:', pathname: '/news.html', hash: '#post=private-slug' },
    localStorage: {getItem:k=>local.get(k), setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)},
    navigator: { language: 'cs-CZ', onLine: true, ...nav },
    document: { referrer, documentElement:{lang:'cs'}, body:{append(){}}, createElement:()=>dialog, visibilityState: 'visible', addEventListener: (n, f) => events.set(n, f), removeEventListener: n => events.delete(n) },
    sessionStorage: { removeItem:k=>storage.delete(k), getItem: k => { if (blockedStorage) throw Error(); return storage.get(k); }, setItem: (k, v) => { if (blockedStorage) throw Error(); storage.set(k, v); } },
    crypto: noUUID ? {} : require('node:crypto').webcrypto, Date, URL, AbortController,
    matchMedia: () => ({ matches: false }),
    addEventListener: (n, f) => events.set(n, f), removeEventListener: n => events.delete(n),
    setTimeout: (f, ms) => { const t = { f, ms }; timers.push(t); return t; }, clearTimeout: () => {},
    fetch: async (url, options) => { requests.push({ url, ...options }); if (fail) throw Error('offline'); return response; }
  };
  vm.runInNewContext(trackerCode, env);
  vm.runInNewContext(cookiesCode, env);
  env.window.HSWCookies.start({ url: 'https://project.supabase.co', publishableKey: 'test-public-key' });
  const choose = value => {
    env.window.HSWCookies.open();
    handlers.click({stopPropagation(){},target:{closest:()=>({value,hasAttribute:()=>false})}});
  };
  return { requests, timers, events, storage, dialog, local, choose };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
test('only explicit consent enables tracking, refusal prompts again on reload and old IDs are erased', () => {
  const run = tracker({choice:null, storage:new Map([['hsw-visit-v1','legacy']])});
  assert.ok(run.dialog.open);
  assert.equal(run.requests.length,0);
  assert.equal(run.storage.size,0);
  run.choose('no');
  const next = tracker({choice:run.local.get(choiceKey)});
  assert.equal(next.dialog.open,true);
  next.choose('no');
  assert.equal(next.dialog.open,false);
  const reload = tracker({choice:next.local.get(choiceKey)});
  assert.equal(reload.dialog.open,true);
  assert.equal(reload.requests.length,0);
  assert.equal(tracker({choice:accepted}).dialog.open,false);
  assert.equal(next.requests.length,0);
  next.choose('yes');
  assert.equal(next.requests.length,1);
  next.choose('no');
  assert.ok(next.requests[0].signal.aborted);
  assert.equal(next.storage.size,0);
});
test('invalid or expired preferences require a new choice', () => {
  for (const choice of ['invalid', JSON.stringify({analytics:'yes',at:Date.now()}),
    ...[true,false].map(analytics=>JSON.stringify({analytics,at:Date.now()-(analytics?365:184)*86400000}))]) {
    const run = tracker({choice});
    assert.ok(run.dialog.open);
    assert.equal(run.requests.length,0);
    assert.equal(run.storage.size,0);
  }
});
test('withdrawal in another tab stops scheduled retries', async () => {
  const run = tracker({fail:true});
  await settle();
  run.local.delete(choiceKey);
  run.events.get('storage')({key:choiceKey});
  await run.timers.find(t=>t.ms===15000).f();
  assert.equal(run.requests.length,1);
  assert.equal(run.storage.size,0);
});
test('visit deduplication survives reload, while an expired visit gets a new ID', async () => {
  const first = tracker(); await settle();
  assert.equal(first.requests.length, 1);
  assert.equal(tracker({ storage: first.storage }).requests.length, 0);
  const previous = JSON.parse(first.storage.get('hsw-visit-v2'));
  first.storage.set('hsw-visit-v2', JSON.stringify({ ...previous, at: Date.now() - 31 * 60000 }));
  const next = tracker({ storage: first.storage });
  assert.equal(next.requests.length, 1);
  assert.notEqual(JSON.parse(next.requests[0].body).visit_id, previous.id);
});
test('privacy settings and local previews never send visits', () => {
  assert.equal(tracker({ nav: { doNotTrack: '1' } }).requests.length, 0);
  assert.equal(tracker({ nav: { globalPrivacyControl: true } }).requests.length, 0);
  assert.equal(tracker({ host: 'localhost' }).requests.length, 0);
  assert.equal(tracker({ nav: { onLine: false } }).requests.length, 0);
});
test('referrer is categorized without sending its URL, and storage failure does not break tracking', async () => {
  const run = tracker({ referrer: 'https://www.google.com/search?q=private-query', blockedStorage: true });
  await settle();
  const payload = JSON.parse(run.requests[0].body);
  assert.equal(payload.visit_source, 'search');
  assert.equal(payload.visit_provider,'google');
  assert.equal(payload.visit_page,'article');
  assert.equal(payload.consent_version,1);
  assert.equal(run.requests[0].referrerPolicy,'no-referrer');
  assert.equal(run.requests[0].credentials,'omit');
  assert.ok(!run.requests[0].body.includes('private-slug'));
  assert.ok(!run.requests[0].body.includes('private-query'));
});
test('the News subdomain counts as News and links from the game stay internal', async () => {
  const run = tracker({ host: 'news.hswar.cz', referrer: 'https://hswar.cz/' });
  await settle();
  const payload = JSON.parse(run.requests[0].body);
  assert.equal(payload.visit_page, 'article');
  assert.equal(payload.visit_source, 'internal');
  assert.equal(tracker({ host: 'other.hswar.cz' }).requests.length, 0);
});
test('network retries keep the same ID and stop after three attempts', async () => {
  const run = tracker({ fail: true }); await settle();
  await run.timers.find(t => t.ms === 15000).f();
  await run.timers.find(t => t.ms === 30000).f();
  assert.equal(run.requests.length, 3);
  assert.equal(new Set(run.requests.map(r => JSON.parse(r.body).visit_id)).size, 1);
  assert.ok(!run.events.has('online') && !run.events.has('visibilitychange'));
});
test('missing database migration does not trigger repeated calls', async () => {
  const run = tracker({ response: { ok: false, status: 404 } }); await settle();
  assert.equal(run.requests.length, 1);
  assert.equal(run.timers.filter(t => [15000,30000].includes(t.ms)).length, 0);
  assert.ok(!run.events.has('online') && !run.events.has('visibilitychange'));
});

test('confirming the current choice does not count another visit or extend consent', async () => {
  const run = tracker();
  await settle();
  run.choose('yes');
  assert.equal(run.local.get(choiceKey), accepted);
  assert.equal(run.requests.length, 1);
  assert.equal(run.dialog.open, false);
});
test('browsers without randomUUID skip analytics and can still withdraw consent', () => {
  const run = tracker({noUUID:true});
  assert.equal(run.requests.length, 0);
  assert.equal(run.storage.size, 0);
  run.choose('no');
  assert.equal(JSON.parse(run.local.get(choiceKey)).analytics, false);
});
