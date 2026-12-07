const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8').replace(/\r\n/g, '\n');
const context = vm.createContext({ MODULES: {} });
for (const name of ['data.js', 'tactics.js', 'spatial.js', 'ballistics.js', 'simulation.js']) {
  const start = html.indexOf(`MODULES["${name}"]=`);
  vm.runInContext(html.slice(start, html.indexOf('\nMODULES[', start + 1)), context);
}
const sim = context.MODULES['simulation.js'];
const { surfaceHeight } = context.MODULES['data.js'];

// A ray from `from` towards `at` on the simulator's test stand (target at the origin, facing +z).
const ray = (from, at) => [from, { x: at.x - from.x, y: at.y - from.y, z: at.z - from.z }];
const probe = (shooter, target, from, at, extra = {}) => sim.probeShot({ shooter, target, distance: 100, ...extra }, ...ray(from, at));

test('sloped plates: the Tiger II glacis stops a 75 mm round that its lower plate and a 122 mm round do not', () => {
  const ufp = probe('pz4f2', 'tiger2', { x: 0, y: 1.6, z: 60 }, { x: 0, y: 1.5, z: 0 });
  assert.equal(ufp.plate.id, 'ufp');
  assert.ok(ufp.check.eff > 200, 'the 150 mm plate at 50° counts for over 200 mm');
  assert.equal(ufp.check.penetrated, false);
  const lfp = probe('is2', 'tiger2', { x: 0, y: .9, z: 60 }, { x: 0, y: .7, z: 3 });
  assert.equal(lfp.plate.id, 'lfp');
  assert.equal(lfp.check.penetrated, true);
});

test('angle and overmatch: grazing hits ricochet, a much wider round ignores part of the slope', () => {
  const grazing = probe('pz4f2', 't3485', { x: 12, y: 1.4, z: 60 }, { x: 1.7, y: 1.4, z: 0 });
  assert.equal(grazing.plate.id, 'side');
  assert.ok(grazing.check.angle > 70 && grazing.check.chance > .9, 'a near-parallel side hit almost always bounces');
  const small = probe('pz4f2', 't341941', { x: 0, y: 1.5, z: 60 }, { x: 0, y: 1.5, z: 0 });
  const big = probe('is2', 't341941', { x: 0, y: 1.5, z: 60 }, { x: 0, y: 1.5, z: 0 });
  assert.equal(small.plate.id, 'ufp');
  assert.ok(big.check.eff < small.check.eff, '122 mm overmatches the 45 mm glacis');
  assert.equal(big.check.chance, 0);
});

test('a simulated shot records its path, burst, spall and the damage it did', () => {
  const shot = sim.simulateShot({ shooter: 'is2', target: 'pz4f2', distance: 200 }, { x: 60, y: 1.4, z: 0 }, { x: -1, y: 0, z: 0 });
  assert.equal(shot.kind, 'pen');
  const tr = shot.trace;
  assert.equal(tr.result, 'pen');
  assert.equal(tr.plate.id, 'side');
  assert.ok(tr.burst && tr.spall.length === 10, 'an APHE round bursts and throws ten fragments');
  assert.ok(tr.after.parts.some((hp, i) => hp < tr.before.parts[i]) || tr.after.crew.some((hp, i) => hp < tr.before.crew[i]));
  // The trace survives the network round trip and junk is refused.
  assert.ok(sim.sanitizeTrace(JSON.parse(JSON.stringify(tr))));
  assert.equal(sim.sanitizeTrace({ ...tr, target: 'nope' }), null);
  assert.equal(sim.sanitizeTrace({ ...tr, entry: [1, 2] }), null);
});

test('thin plates do not arm an APHE fuse', () => {
  const shot = sim.simulateShot({ shooter: 'pz4f2', target: 'btr80a' }, { x: 60, y: 1.4, z: 0 }, { x: -1, y: 0, z: 0 });
  assert.equal(shot.kind, 'pen');
  assert.equal(shot.aphe, false);
  assert.equal(shot.trace.burst, undefined);
});

test("hits on the player's target carry the shooter and the shot trace", () => {
  const events = [];
  const game = new sim.Game({ mapId: 'valley', seed: 3, randomTerrain: false, navigate: false, onEvent: e => events.push(e) });
  const p = game.player, enemy = game.tanks.find(t => t.team === 1);
  enemy.x = p.x + 30; enemy.z = p.z; enemy.angle = 0; enemy.turretAngle = 0; enemy._terrainPose = null;
  const ground = surfaceHeight(game.map.id, enemy.x, enemy.z);
  const a = { x: enemy.x + 8, y: ground + 1.4, z: enemy.z }, b = { x: enemy.x - 4, y: ground + 1.4, z: enemy.z };
  const hit = game._traceSegment(a, b, 'player');
  assert.equal(hit.tank, enemy);
  game._resolveImpact({ id: 's', team: 0, shooterId: 'player', penetration: 230, damageScale: 1, weapon: 'cannon', missile: false, distance: 30, age: 0 }, hit, a, b);
  const e = events.find(x => x.type === 'hit' || x.type === 'bounce');
  assert.equal(e.sourceId, 'player');
  assert.equal(e.targetId, enemy.id);
  assert.equal(e.trace.target, enemy.type);
  assert.ok(sim.sanitizeTrace(e.trace));
});
