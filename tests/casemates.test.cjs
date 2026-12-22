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
const { TANKS, getTank, tankLayout, armorPlates } = context.MODULES['data.js'];
const { weaponGeometry } = context.MODULES['ballistics.js'];
const sim = context.MODULES['simulation.js'];
const { tankRole, TacticalDirector } = context.MODULES['tactics.js'];
const CASEMATES = ['sturer', 'jagdpanther', 'jagdtiger', 't28', 'su152', 'su12254'];
const norm = a => Math.atan2(Math.sin(a), Math.cos(a));

// The player alone on the flat map, aiming `off` radians to the side of the nose.
function solo(tankId) {
  const game = new sim.Game({ mapId: 'plains', seed: 3, tankId, randomTerrain: false, navigate: false });
  const p = game.player;
  game.tanks = [p];
  p.angle = p.turretAngle = 0;
  return { game, p, aim: off => ({ aimX: p.x + Math.sin(off) * 300, aimZ: p.z + Math.cos(off) * 300 }) };
}
const run = (game, seconds, input) => { for (let i = 0; i < seconds * 30; i++) game.update(1 / 30, typeof input === 'function' ? input() : input); };

test('the new vehicles have the requested nation, rank and class', () => {
  const td = 'Stíhač tanků', heavy = 'Těžký tank';
  const wanted = { jagdtiger: ['de', 5, 'td', td], jagdpanther: ['de', 4, 'td', td], sturer: ['de', 3, 'td', td], t28: ['us', 6, 'td', td],
    su152: ['ussr', 3, 'td', td], su12254: ['ussr', 5, 'td', td], m4a3e2: ['us', 3, 'heavy', heavy], m103: ['us', 6, 'heavy', heavy] };
  for (const [id, row] of Object.entries(wanted)) {
    const t = getTank(id);
    assert.equal(t.id, id, id + ' exists');
    assert.deepEqual([t.nation, t.rank, t.line, t.role], row, id);
  }
  assert.deepEqual(Array.from(TANKS.filter(t => t.casemate), t => t.id).sort(), [...CASEMATES].sort());
  for (const t of TANKS) assert.equal(!!weaponGeometry(t.id).yawLimit, !!t.casemate, t.id + ' has a gun arc only without a turret');
});

test('crew, parts and plates of the new vehicles sit inside the vehicle', () => {
  const crew = { sturer: 6, jagdpanther: 5, jagdtiger: 6, t28: 4, su152: 5, su12254: 5, m4a3e2: 5, m103: 5 };
  for (const [id, count] of Object.entries(crew)) {
    const spec = getTank(id), geo = weaponGeometry(id), layout = tankLayout(id), plates = armorPlates(id);
    assert.equal(layout.crew.length, count, id + ' crew');
    for (const k of ['ufp', 'lfp', 'side', 'sideLow', 'rear', 'tFront', 'mantlet', 'tSide', 'tRear']) assert.ok(Array.isArray(plates[k]) && Number.isFinite(plates[k][0]), id + ' ' + k);
    for (const b of [...layout.crew, ...layout.parts]) {
      const name = `${id} ${b.id || b.role}`;
      for (const v of [b.x, b.y, b.z, b.sx, b.sy, b.sz]) assert.ok(Number.isFinite(v), name);
      assert.ok(b.sy > .1, name + ' has a height');
      if (b.turret) continue;
      assert.ok(Math.abs(b.x) + b.sx / 2 <= spec.width / 2 + .01 && Math.abs(b.z) + b.sz / 2 <= spec.length / 2, name + ' stays inside the hull');
      const top = b.y + b.sy / 2, over = top > geo.turretBaseY + .02;
      if (!over || !spec.casemate) continue;
      const mid = geo.turretOffsetZ + geo.boxZ;
      assert.ok(top <= geo.turretBaseY + geo.turretHeight + .02, name + ' stays under the roof');
      assert.ok(Math.abs(b.z - mid) + b.sz / 2 <= geo.turretLength / 2 + .05 && Math.abs(b.x) + b.sx / 2 <= geo.turretWidth / 2 + .02, name + ' stays inside the superstructure');
    }
    // No two seats share the same space.
    layout.crew.forEach((a, i) => layout.crew.slice(i + 1).forEach(b => assert.ok(a.turret !== b.turret ||
      Math.abs(a.x - b.x) >= (a.sx + b.sx) / 2 - .01 || Math.abs(a.z - b.z) >= (a.sz + b.sz) / 2 - .02 || Math.abs(a.y - b.y) >= (a.sy + b.sy) / 2, `${id}: ${a.role} and ${b.role} overlap`)));
  }
});

test('aiming past the arc stops the gun at its limit and never turns the player\'s hull', () => {
  for (const id of CASEMATES) for (const off of [1.2, -1.2, 3]) {
    const { game, p, aim } = solo(id), limit = weaponGeometry(id).yawLimit;
    run(game, 6, aim(off));
    assert.equal(p.angle, 0, id + ' hull stays put');
    assert.ok(Math.abs(p.turretAngle - Math.sign(off) * limit) < 1e-6, `${id} gun rests at its limit (${p.turretAngle})`);
    const solution = game.gunSolution(p);
    assert.ok(solution.limited && solution.yawLimited, id + ' reports the limit');
    assert.ok(Math.abs(norm(solution.wantedYaw - off)) < .05, id + ' still knows where the target is');
  }
});

test('inside the arc the gun points exactly at the target', () => {
  for (const id of CASEMATES) {
    const { game, p, aim } = solo(id), off = weaponGeometry(id).yawLimit * .6;
    run(game, 6, aim(off));
    const solution = game.gunSolution(p);
    assert.ok(!solution.yawLimited && Math.abs(norm(solution.yaw - p.turretAngle)) < 1e-3, id);
    assert.ok(Math.abs(p.turretAngle - off) < .02, id);
  }
});

test('a turning hull carries the gun along and brings it onto the target', () => {
  const { game, p, aim } = solo('jagdpanther'), limit = weaponGeometry('jagdpanther').yawLimit, target = aim(1);
  let worst = 0;
  run(game, 6, () => { worst = Math.max(worst, Math.abs(norm(p.turretAngle - p.angle))); return { ...target, steer: p.angle < .95 ? 1 : 0 }; });
  assert.ok(worst <= limit + 1e-9, 'the gun never leaves its arc');
  assert.ok(p.angle > .9, 'the player turned the hull');
  assert.ok(!game.gunSolution(p).limited && Math.abs(norm(p.turretAngle - game.gunSolution(p).yaw)) < .01, 'the gun reached the target');
  // A dead traverse mechanism leaves the gun fixed to the hull.
  p.parts.turretDrive = 0; p.modules.turret = 0;
  const held = norm(p.turretAngle - p.angle);
  for (let i = 0; i < 30; i++) game._move(p, 1 / 30, 0, 1);
  assert.ok(Math.abs(norm(p.turretAngle - p.angle) - held) < 1e-6);
});

test('a gun or turret turns with the hull, and its own traverse adds to that', () => {
  const rel = p => norm(p.turretAngle - p.angle);
  // Aim far to the side the hull is turning to: the turret must gain on the hull
  // at its full traverse speed, exactly as it does with the hull standing still.
  const gained = (id, steer, prepare = () => {}) => {
    const { game, p, aim } = solo(id); prepare(p);
    run(game, 1, { ...aim(-2.6), steer });
    if (steer) assert.ok(p.angle < -.2, id + ' hull turned');
    return -rel(p);
  };
  for (const id of ['tigerh1', 'm4a3e2', 'maus', 'm103', 'pz4h']) {
    const still = gained(id, 0), turning = gained(id, -1);
    assert.ok(still > .2 && Math.abs(turning - still) < .02, `${id} traverses equally fast on a turning hull (${still}, ${turning})`);
    const hurt = p => p.crew.forEach(c => { if (c.role === 'gunner') c.hp = 20; });
    const slow = gained(id, -1, hurt);
    assert.ok(slow > 0 && slow <= turning + 1e-9, `${id} with a wounded gunner still turns the turret ahead of the hull (${slow})`);
  }
  // Casemates: at the limit the gun stays at the limit, never behind the hull.
  for (const id of CASEMATES) for (const steer of [1, -1]) {
    const { game, p, aim } = solo(id), limit = weaponGeometry(id).yawLimit;
    run(game, 4, aim(steer * 2.5));
    run(game, 1, () => { assert.ok(Math.abs(rel(p) - steer * limit) < 1e-6, `${id} gun lags behind the hull (${rel(p)})`); return { ...aim(steer * 2.5), steer }; });
    assert.ok(Math.abs(p.angle) > .2, id + ' hull turned');
  }
  // With the aim on a fixed point a turret still holds it while the hull turns under it.
  const { game, p, aim } = solo('pz4h');
  run(game, 2, { ...aim(.3), steer: .5 });
  assert.ok(Math.abs(p.angle) > .3 && Math.abs(norm(p.turretAngle - .3)) < .02, 'the turret holds its aim');
});

test('turreted tanks still traverse all the way round', () => {
  const { game, p, aim } = solo('m103');
  run(game, 8, aim(3));
  assert.equal(p.angle, 0);
  assert.ok(Math.abs(norm(p.turretAngle - 3)) < .05);
});

test('the superstructure hit box stays with the hull while the gun moves', () => {
  const side = yaw => sim.probeShot({ shooter: 'tigere', target: 'jagdtiger', yaw }, { x: 60, y: 2.5, z: -1.2 }, { x: -1, y: 0, z: 0 });
  const a = side(0), b = side(.17);
  assert.equal(a.plate.id, 'tSide');
  assert.deepEqual([b.plate.id, b.point.x, b.point.z], [a.plate.id, a.point.x, a.point.z]);
  const front = sim.probeShot({ shooter: 'tiger2', target: 'jagdtiger' }, { x: 1.1, y: 2.6, z: 60 }, { x: 0, y: 0, z: -1 });
  assert.equal(front.plate.id, 'tFront');
  assert.equal(front.check.penetrated, false, 'the 250 mm casemate front stops the long 88');
  const low = sim.probeShot({ shooter: 'tiger2', target: 't28' }, { x: 0, y: .7, z: 60 }, { x: 0, y: 0, z: -1 });
  assert.equal(low.plate.id, 'lfp');
  assert.equal(low.check.penetrated, true, 'the T28 is vulnerable low down');
  for (const id of CASEMATES) {
    const shot = sim.simulateShot({ shooter: 'maus', target: id, yaw: 3 }, { x: 60, y: weaponGeometry(id).turretBaseY + .4, z: weaponGeometry(id).turretOffsetZ + weaponGeometry(id).boxZ }, { x: -1, y: 0, z: 0 });
    assert.equal(shot.kind, 'pen', id);
    assert.ok(Math.abs(shot.trace.yaw) <= weaponGeometry(id).yawLimit + .01, id + ' trace yaw stays in the arc');
    assert.ok(sim.sanitizeTrace(JSON.parse(JSON.stringify(shot.trace))), id);
  }
});

test('bots turn a casemate hull onto the target, then fire', () => {
  for (const id of CASEMATES) for (const off of [1.3, -2.4]) {
    const events = [];
    const game = new sim.Game({ mapId: 'plains', seed: 3, tankId: 'maus', randomTerrain: false, onEvent: e => events.push(e) });
    const bot = game.tanks.find(t => t.id === 'enemy-0'), p = game.player;
    game.tanks = [p, bot];
    Object.assign(bot, { type: id }); game._spawn(bot, true);
    const bearing = Math.atan2(p.x - bot.x, p.z - bot.z);
    bot.x = p.x - Math.sin(bearing) * 200; bot.z = p.z - Math.cos(bearing) * 200;
    bot.angle = bot.turretAngle = norm(bearing + off);
    const limit = weaponGeometry(id).yawLimit;
    let fired = false;
    for (let i = 0; i < 30 * 25 && !fired; i++) {
      p.x = Math.round(p.x); game.update(1 / 30, {});
      assert.ok(Math.abs(norm(bot.turretAngle - bot.angle)) <= limit + 1e-9, id + ' gun stays in its arc');
      fired = events.some(e => e.type === 'shot' && e.targetId === bot.id && e.weapon !== 'machinegun');
    }
    assert.ok(fired, `${id} turned from ${off} rad and fired`);
    assert.ok(Math.abs(norm(Math.atan2(p.x - bot.x, p.z - bot.z) - bot.angle)) <= limit + .06, id + ' faces its target');
  }
});

test('casemate bots are never sent to flank', () => {
  for (const id of CASEMATES) assert.equal(tankRole(id), 'support', id);
  const game = new sim.Game({ mapId: 'plains', seed: 5, tankId: 'maus', randomTerrain: false, navigate: false });
  for (const t of game.tanks) if (!t.isPlayer) t.type = CASEMATES[t._slot % CASEMATES.length];
  const director = new TacticalDirector();
  for (const t of game.tanks) if (!t.isPlayer) assert.notEqual(director.order(game, t).task, 'flank', t.type);
});
