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

const sub = (a, b) => ({ x: a[0] - b[0], y: a[1] - b[1], z: a[2] - b[2] });
const len = v => Math.hypot(v.x, v.y, v.z);
const degreesBetween = (v, d) => Math.acos(Math.max(-1, Math.min(1, (v.x * d[0] + v.y * d[1] + v.z * d[2]) / (len(v) * Math.hypot(...d))))) * 180 / Math.PI;

test('HEAT penetration is the same at any range and slope counts fully', () => {
  const near = probe('pt76', 'tiger2', { x: 0, y: 1.6, z: 60 }, { x: 0, y: 1.5, z: 0 }, { distance: 100 });
  const far = probe('pt76', 'tiger2', { x: 0, y: 1.6, z: 60 }, { x: 0, y: 1.5, z: 0 }, { distance: 1500 });
  assert.equal(near.plate.id, 'ufp');
  assert.equal(near.check.pen, 280);
  assert.equal(far.check.pen, 280);
  const full = 150 / Math.cos(near.check.angle * Math.PI / 180);
  assert.ok(Math.abs(near.check.eff - full) < 1, `the 150 mm glacis counts as ${Math.round(full)} mm, got ${Math.round(near.check.eff)}`);
});

test('a HEAT jet has no burst and sprays fragments in a narrow cone from the plate', () => {
  for (let i = 0; i < 5; i++) {
    const shot = sim.simulateShot({ shooter: 'pt76', target: 'pz4f2', distance: 200 }, { x: 60, y: 1.4, z: 0 }, { x: -1, y: 0, z: 0 });
    assert.equal(shot.kind, 'pen');
    const tr = shot.trace;
    assert.equal(tr.ammo, 'heat');
    assert.equal(tr.burst, undefined, 'a shaped charge has no blast ball behind the plate');
    assert.ok(tr.spall.length > 0);
    for (const s of tr.spall) assert.ok(degreesBetween(sub(s, tr.spallFrom), tr.dir) <= 20, 'every fragment flies within 20° of the jet');
    const run = sub(tr.stop, tr.entry);
    assert.ok((run.x * tr.dir[0] + run.y * tr.dir[1] + run.z * tr.dir[2]) > .5, 'the jet runs on past the plate');
    assert.ok(sim.sanitizeTrace(JSON.parse(JSON.stringify(tr)))?.ammo === 'heat', 'the trace keeps its HEAT label over the network');
  }
});

test('a HEAT jet with little penetration left stops sooner', () => {
  const jet = (target, y) => {
    const tr = sim.simulateShot({ shooter: 'pt76', target, distance: 200 }, { x: 60, y, z: 0 }, { x: -1, y: 0, z: 0 }).trace;
    assert.equal(tr.result, 'pen');
    return len(sub(tr.stop, tr.entry));
  };
  // Turret sides: 30 mm leaves the jet most of its 280 mm, the Maus's 200 mm at 30° almost none.
  const thin = jet('pz4f2', 2.3), thick = jet('maus', 3);
  assert.ok(thin > context.MODULES['ballistics.js'].weaponGeometry('pz4f2').turretWidth, `the jet crosses the Panzer IV (${thin.toFixed(2)} m)`);
  assert.ok(thick < thin * .6, `the jet dies early inside the Maus (${thick.toFixed(2)} m)`);
});

test('the BMPT missile is a shaped charge too', () => {
  const shot = sim.simulateShot({ shooter: 'bmpt', target: 'tiger2', ammo: 'missile' }, { x: 60, y: 1.8, z: 0 }, { x: -1, y: 0, z: 0 });
  assert.equal(shot.kind, 'pen');
  assert.equal(shot.trace.ammo, 'heat');
  assert.equal(shot.trace.burst, undefined);
});

test('HEAT into an open turret roof stays finite', () => {
  const shot = sim.simulateShot({ shooter: 'pt76', target: 'm18' }, { x: 0, y: 12, z: .2 }, { x: 0, y: -1, z: 0 });
  assert.equal(shot.kind, 'pen');
  assert.ok(sim.sanitizeTrace(JSON.parse(JSON.stringify(shot.trace))), 'every number in the trace is finite');
});

test('the new vehicles have plates, crew and parts inside their hit box', () => {
  const { armorPlates, tankLayout, getTank } = context.MODULES['data.js'];
  const crew = { puma: 4, pt76: 3, m24: 5, m36: 5, panther: 5 };
  for (const [id, count] of Object.entries(crew)) {
    const spec = getTank(id);
    assert.equal(spec.id, id, id + ' exists');
    const plates = armorPlates(id);
    for (const k of ['ufp', 'lfp', 'side', 'sideLow', 'rear', 'tFront', 'mantlet', 'tSide', 'tRear']) assert.ok(Array.isArray(plates[k]) && Number.isFinite(plates[k][0]), id + ' ' + k);
    const layout = tankLayout(id);
    assert.equal(layout.crew.length, count, id + ' crew');
    assert.ok(layout.crew.some(c => c.role === 'gunner') && layout.crew.some(c => c.role === 'driver'), id + ' has a gunner and a driver');
    for (const box of [...layout.crew, ...layout.parts]) if (!box.turret) {
      assert.ok(Math.abs(box.x) <= spec.width / 2 && Math.abs(box.z) <= spec.length / 2, `${id} ${box.id || box.role} sits inside the hull`);
    }
  }
  assert.equal(armorPlates('m36').tRoof, 0, 'the M36 turret is open');
});

test('the Puma commander loads the gun: full loading rate without a loader seat', () => {
  const game = new sim.Game({ mapId: 'valley', seed: 3, tankId: 'puma', randomTerrain: false, navigate: false });
  const p = game.player;
  assert.equal(p.type, 'puma');
  assert.ok(!p.crew.some(c => c.role === 'loader'), 'the Puma has no loader seat');
  game.tanks = [p]; // no bots: this game has no navigation grid
  p.reload = 2; game.update(.25, {}); // one update advances at most 0.25 s
  assert.ok(Math.abs(p.reload - 1.75) < .01, `the commander loads at full rate (${p.reload.toFixed(2)} s left)`);
  p.crew.find(c => c.role === 'commander').hp = 0; p.reload = 2; game.update(.25, {});
  assert.ok(Math.abs(p.reload - 1.875) < .01, 'without the commander the gunner loads at half rate');
});

// A spot in the valley river with deep water for 30 m ahead along +x.
function deepRiver() {
  const { blockedAt, waterLevel } = context.MODULES['data.js'];
  for (let x = 300; x < 900; x += 20) for (let z = -400; z < 400; z += 4) {
    let ok = true;
    for (let d = -6; d <= 30 && ok; d += 3) ok = blockedAt('valley', x + d, z) && blockedAt('valley', x + d, z + 4) && blockedAt('valley', x + d, z - 4) && waterLevel('valley', x + d, z) - surfaceHeight('valley', x + d, z) > 2;
    if (ok) return { x, z };
  }
  throw Error('no deep water found');
}
function swimTest(type) {
  const game = new sim.Game({ mapId: 'valley', seed: 3, tankId: type, randomTerrain: false, navigate: false });
  const p = game.player, spot = deepRiver();
  game.tanks = [p]; // no bots: this game has no navigation grid
  Object.assign(p, { x: spot.x, z: spot.z, angle: Math.PI / 2, turretAngle: Math.PI / 2, speed: 0, _terrainPose: null });
  for (let i = 0; i < 28 && p.alive; i++) game.update(.25, { throttle: 1 });
  return { game, p, spot };
}

test('the PT-76 swims across deep water at 18 km/h, floating level at its draft', () => {
  const { waterLevel, getTank } = context.MODULES['data.js'];
  const { hullPose } = context.MODULES['ballistics.js'];
  const { p, spot } = swimTest('pt76');
  assert.ok(p.alive, 'the PT-76 does not drown');
  assert.ok(p.x > spot.x + 10, `it swims forward (${(p.x - spot.x).toFixed(1)} m)`);
  assert.ok(Math.abs(p.speed * 3.6 - 18) < .2, `its water-jets push it at 18 km/h (${(p.speed * 3.6).toFixed(1)} km/h)`);
  const level = waterLevel('valley', p.x, p.z) - getTank('pt76').draft;
  assert.ok(Math.abs(p.y - level) < .01, `it floats at its draft (y ${p.y.toFixed(2)}, expected ${level.toFixed(2)})`);
  const pose = hullPose(p, 'valley');
  assert.ok(Math.abs(pose.pitch) < .01 && Math.abs(pose.roll) < .01, 'the hull floats level');
});

test('the PT-76 swims up to the B island and drives onto it from every side', () => {
  const { waterLevel, surfaceHeight: ground } = context.MODULES['data.js'];
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
    // From the island's centre outwards: its shore, then deep water.
    const at = r => ({ x: Math.sin(a) * r, z: Math.cos(a) * r });
    let edge = 0;
    while (waterLevel('valley', at(edge).x, at(edge).z) === -Infinity && edge < 400) edge += 1;
    let start = edge;
    while (waterLevel('valley', at(start).x, at(start).z) - ground('valley', at(start).x, at(start).z) < 2 && start < edge + 60) start += 1;
    if (start >= edge + 60) continue; // this side of the island has no deep water
    const game = new sim.Game({ mapId: 'valley', seed: 3, tankId: 'pt76', randomTerrain: false, navigate: false });
    const p = game.player;
    game.tanks = [p];
    Object.assign(p, { ...at(start + 6), angle: a + Math.PI, turretAngle: a + Math.PI, speed: 0, _terrainPose: null });
    for (let i = 0; i < 160 && p.alive; i++) game.update(.25, { throttle: 1 });
    assert.ok(Math.hypot(p.x, p.z) < edge - 5, `from ${a.toFixed(2)} rad it reaches the island (${Math.hypot(p.x, p.z).toFixed(1)} m from the centre, shore at ${edge} m)`);
  }
});

test('a tank that cannot swim still drowns in the same water', () => {
  const { p } = swimTest('t341941');
  assert.equal(p.alive, false);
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
