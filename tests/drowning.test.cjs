const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
const context = vm.createContext({ MODULES: {} });
for (const name of ['data.js', 'tactics.js', 'spatial.js', 'ballistics.js', 'simulation.js']) {
  const start = html.indexOf(`MODULES["${name}"]=`);
  vm.runInContext(html.slice(start, html.indexOf('\nMODULES[', start + 1)), context);
}
const { Game } = context.MODULES['simulation.js'];
const { afloat, blockedAt, tankGround, tankLayout, waterLevel } = context.MODULES['data.js'];

function battle(tankId) {
  const game = new Game({ mapId: 'valley', tankId, seed: 1, randomTerrain: false, navigate: false });
  game.tanks = [game.player];
  return game;
}

function place(game, { x, z }, hint) {
  const tank = game.player;
  Object.assign(tank, { x, z, y: tankGround(game.map.id, tank.type, x, z, hint) });
}

function depthAt(game, { x, z }) {
  return waterLevel(game.map.id, x, z) - tankGround(game.map.id, game.player.type, x, z);
}

function lakePointAtDepth(game, depth) {
  const lake = game.map.visual.lakes.find(lake => !lake.ice && depthAt(game, lake) > depth);
  assert.ok(lake, 'the map has a lake deeper than the sampled depth');
  const point = rho => ({
    x: lake.x + Math.cos(lake.rot) * lake.rx * rho,
    z: lake.z - Math.sin(lake.rot) * lake.rx * rho,
  });
  let deep = 0;
  let shallow = 1;
  for (let step = 0; step < 30; step++) {
    const midpoint = (deep + shallow) / 2;
    if (depthAt(game, point(midpoint)) >= depth) deep = midpoint;
    else shallow = midpoint;
  }
  const sample = point(deep);
  assert.ok(Math.abs(depthAt(game, sample) - depth) < 1e-6);
  return sample;
}

function advance(game, tenths) {
  for (let i = 0; i < tenths; i++) game.update(.1, {});
}

test('drowning starts at 55% submersion and requires five continuous seconds', () => {
  const game = battle('m18');
  const threshold = tankLayout(game.player.type).height * .55;
  const shallow = lakePointAtDepth(game, threshold - .0001);
  const deep = lakePointAtDepth(game, threshold + .0001);
  assert.ok(blockedAt(game.map.id, shallow.x, shallow.z));

  place(game, shallow);
  advance(game, 51);
  assert.equal(game.player.drown, 0);

  place(game, deep);
  advance(game, 49);
  assert.ok(game.player.alive);
  assert.ok(game.player.drown > 4.8);

  place(game, shallow);
  advance(game, 1);
  assert.equal(game.player.drown, 0);

  place(game, deep);
  advance(game, 49);
  assert.ok(game.player.alive);
  advance(game, 2);
  assert.equal(game.player.alive, false);
  assert.equal(game.player.lastKiller.reason, 'Tank utonul');
});

test('shallow fords, bridges, snorkels, and amphibious flotation avoid drowning', () => {
  const game = battle('m24');
  const ford = game.map.visual.rivers[0].fords[0];
  assert.ok(depthAt(game, ford) > 0);
  assert.equal(blockedAt(game.map.id, ford.x, ford.z), false);
  place(game, ford);
  advance(game, 51);
  assert.equal(game.player.drown, 0);

  const bridge = game.map.bridges[0];
  place(game, bridge);
  assert.ok(Number.isFinite(waterLevel(game.map.id, bridge.x, bridge.z)));
  assert.ok(game.player.y > waterLevel(game.map.id, bridge.x, bridge.z));
  advance(game, 51);
  assert.equal(game.player.drown, 0);

  for (const tankId of ['tigerh1', 'tigere', 'tiger2', 'maus', 'pt76']) {
    const exempt = battle(tankId);
    const lake = exempt.map.visual.lakes[0];
    place(exempt, lake);
    assert.ok(blockedAt(exempt.map.id, lake.x, lake.z));
    if (tankId === 'pt76') assert.ok(afloat(exempt.map.id, tankId, lake.x, lake.z));
    else assert.ok(depthAt(exempt, lake) >= tankLayout(tankId).height * .55);
    advance(exempt, 51);
    assert.ok(exempt.player.alive, tankId);
    assert.equal(exempt.player.drown, 0, tankId);
  }
});
