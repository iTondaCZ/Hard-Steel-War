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

test('demolition reopens the same navigation cells as a full rebuild', () => {
  const game = new Game({ mapId: 'city', seed: 1 });
  const grid = game._nav;
  const initialOpen = grid.cells.filter(cell => cell.open).length;
  const buildings = game.initialProps.flatMap((prop, i) => prop.type === 'building' ? [i] : []);
  const compareGrid = () => assert.deepEqual(
    grid.cells.map(cell => cell.open),
    game._buildNav().cells.map(cell => cell.open)
  );

  assert.ok(game.demolish(buildings[0]));
  assert.equal(game.demolish(buildings[0]), false);
  compareGrid();
  game._wipeProps(buildings.slice(0, 20));
  assert.equal(game._nav, grid);
  assert.ok(grid.cells.filter(cell => cell.open).length > initialOpen);
  compareGrid();
});

test('a world without bot navigation still applies bridge and prop destruction', () => {
  const game = new Game({ mapId: 'valley', seed: 1, randomTerrain: false, navigate: false });
  const building = game.initialProps.findIndex(prop => prop.type === 'building');
  assert.ok(game.demolish(building));
  assert.ok(!game.map.obstacles.includes(game.initialProps[building]));
  assert.ok(game.breakBridge(0));
  assert.ok(!game.map.bridges.includes(game.initialBridges[0]));
  assert.equal(game._nav, null);
});

test('releasing a finished battle map drops its seeded world and damaged copies only', () => {
  const { createBattleMap, removeBridgeDeck, releaseBattleMap, getMap } = context.MODULES['data.js'];
  const kept = createBattleMap('valley', 12);
  const map = { ...createBattleMap('valley', 11) };
  const world = map.id;
  removeBridgeDeck(map, map.bridges[0]);
  assert.notEqual(map.id, world);
  assert.equal(getMap(map.id), map);
  releaseBattleMap(map.id);
  assert.equal(getMap(world).id, 'valley');
  assert.equal(getMap(map.id).id, 'valley');
  assert.equal(getMap(kept.id), kept);
});

test('lake banks meet the surrounding ground without a ledge', () => {
  // The visible terrain mesh smooths a sharp step into a slope, but tanks and
  // bots meet the exact height: any jump at a bank edge is an invisible wall.
  const { MAPS, createBattleMap, terrainHeight } = context.MODULES['data.js'];
  const ledges = [];
  for (const base of MAPS) {
    const map = createBattleMap(base.id, 1), h = (x, z) => terrainHeight(map.id, x, z);
    for (const L of map.visual.lakes) {
      const c = Math.cos(L.rot), s = Math.sin(L.rot);
      // Local ellipse coordinates (as ellipseRho reads them) back to the world.
      const at = (angle, rho) => {
        const lx = Math.cos(angle) * L.rx * rho, lz = Math.sin(angle) * L.rz * rho;
        return [L.x + lx * c + lz * s, L.z - lx * s + lz * c];
      };
      for (let a = 0; a < 90; a++) {
        const angle = a / 90 * Math.PI * 2;
        for (let rho = 1; rho < 2; rho += .01) {
          let [ax, az] = at(angle, rho), [bx, bz] = at(angle, rho + .01);
          if (Math.abs(h(ax, az) - h(bx, bz)) < .1) continue;
          // Halve the interval towards the jump: a slope fades, a ledge stays.
          for (let i = 0; i < 12; i++) {
            const mx = (ax + bx) / 2, mz = (az + bz) / 2, hm = h(mx, mz);
            if (Math.abs(hm - h(ax, az)) > Math.abs(h(bx, bz) - hm)) { bx = mx; bz = mz; } else { ax = mx; az = mz; }
          }
          const jump = Math.abs(h(ax, az) - h(bx, bz));
          if (jump > .05) ledges.push(`${map.id} lake (${L.x},${L.z}) at (${ax.toFixed(1)},${az.toFixed(1)}): ${jump.toFixed(2)} m`);
        }
      }
    }
  }
  assert.deepEqual(ledges.slice(0, 5), []);
});

test('river banks stay continuous around bends', () => {
  // On the inside of a bend two stretches of river are equally near; where
  // their widths differ, the bank must not jump from one to the other.
  const { MAPS, createBattleMap, terrainHeight } = context.MODULES['data.js'];
  const ledges = [];
  for (const base of MAPS) {
    const map = createBattleMap(base.id, 1), h = (x, z) => terrainHeight(map.id, x, z);
    for (const river of map.visual.rivers) for (const path of river.paths) {
      const pts = path.pts;
      // Walk curves that follow the river at fixed distances beyond its edge,
      // where the bank lies; the ledges run out across them from each bend.
      for (const beyond of [5, 25, 50, 80]) for (const side of [-1, 1]) {
        let prev = null;
        for (let i = 0; i < pts.length - 1; i++) {
          const [ax, az, aw] = pts[i], [bx, bz, bw] = pts[i + 1], len = Math.hypot(bx - ax, bz - az);
          if (len < 1e-6) continue;
          const nx = -(bz - az) / len * side, nz = (bx - ax) / len * side;
          for (let u = 0; u < len; u += .5) {
            const t = u / len, o = (aw + (bw - aw) * t) / 2 + beyond;
            const p = [ax + (bx - ax) * t + nx * o, az + (bz - az) * t + nz * o];
            if (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) < 3 && Math.abs(h(...p) - h(...prev)) > .1) {
              // Halve the interval towards the jump: a slope fades, a ledge stays.
              let [qx, qz] = prev, [rx, rz] = p;
              for (let k = 0; k < 12; k++) {
                const mx = (qx + rx) / 2, mz = (qz + rz) / 2, hm = h(mx, mz);
                if (Math.abs(hm - h(qx, qz)) > Math.abs(h(rx, rz) - hm)) { rx = mx; rz = mz; } else { qx = mx; qz = mz; }
              }
              const jump = Math.abs(h(qx, qz) - h(rx, rz));
              if (jump > .05) ledges.push(`${map.id} river at (${qx.toFixed(1)},${qz.toFixed(1)}): ${jump.toFixed(2)} m`);
            }
            prev = p;
          }
        }
      }
    }
  }
  assert.deepEqual(ledges.slice(0, 5), []);
});

test('the winter spur crest stays on the drawn ground and rides smoothly', () => {
  // Tanks sit on the exact ground while players see a 300x300 terrain mesh
  // (terrainGeometry; the winter map has no bridges to add rows). Detail the
  // mesh cannot show makes hulls sink into, float over and rock on it.
  const { createBattleMap, terrainHeight } = context.MODULES['data.js'];
  const map = createBattleMap('winter', 1), size = map.size + 80, cell = size / 300, half = size / 2;
  const exact = (x, z) => terrainHeight(map.id, x, z);
  const drawn = (x, z) => {
    const fi = (x + half) / cell, fj = (z + half) / cell, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    const H = (a, b) => exact(-half + a * cell, -half + b * cell);
    if (u + v <= 1) { const h00 = H(i, j); return h00 + u * (H(i + 1, j) - h00) + v * (H(i, j + 1) - h00); }
    const h11 = H(i + 1, j + 1); return h11 + (1 - u) * (H(i, j + 1) - h11) + (1 - v) * (H(i + 1, j) - h11);
  };
  let gap = 0, swing = 0;
  for (const [x0, z0, x1, z1] of [[-50, 300, 50, 440], [-50, -440, 50, -300], [60, 250, 160, 450]]) {
    for (let z = z0; z <= z1; z += 10) {
      let prev = null;
      for (let x = x0; x <= x1; x += .5) {
        gap = Math.max(gap, Math.abs(exact(x, z) - drawn(x, z)));
        // Hull pitch from samples 2.4 m ahead and behind, as hullPose reads it.
        const pitch = Math.atan2(exact(x + 2.4, z) - exact(x - 2.4, z), 4.8) * 180 / Math.PI;
        if (prev !== null) swing = Math.max(swing, Math.abs(pitch - prev) / .5);
        prev = pitch;
      }
    }
  }
  assert.ok(gap < .35, `ground ${gap.toFixed(2)} m off the drawn mesh`);
  assert.ok(swing < 1.5, `hull pitch swings ${swing.toFixed(1)} deg per metre`);
});

test('bot routes never drive through a hedge', () => {
  // Plains hedges are 3 m thick, thinner than the 10 m navigation cells, so
  // open cells sit on both sides of them; a route must still go round.
  const game = new Game({ mapId: 'plains', seed: 1 });
  const inside = (x, z, o) => {
    const c = Math.cos(o.rotation || 0), s = Math.sin(o.rotation || 0), dx = x - o.x, dz = z - o.z;
    return Math.abs(dx * c - dz * s) < o.w / 2 && Math.abs(dx * s + dz * c) < o.d / 2;
  };
  const solid = game.map.obstacles.filter(o => o.type !== 'tree');
  const hedges = solid.filter(o => o.landmark === 'hedge');
  assert.ok(hedges.length > 20);
  const crossings = [];
  for (const h of hedges) {
    // From 12 m off one long face to 12 m off the other (local z is across a
    // w x d box: hedges along x are 10 x 3, along z 3 x 10).
    const across = h.d < h.w ? [0, 12] : [12, 0], c = Math.cos(h.rotation), s = Math.sin(h.rotation);
    const at = q => ({ x: h.x + q * (across[0] * c + across[1] * s), z: h.z + q * (-across[0] * s + across[1] * c) });
    const start = at(1), goal = at(-1);
    if (!game._free(start.x, start.z, 3.3) || !game._free(goal.x, goal.z, 3.3)) continue;
    const path = game._pathfind(start, goal);
    let from = start;
    for (const p of path) {
      const len = Math.hypot(p.x - from.x, p.z - from.z);
      for (let u = 0; u <= len; u += .5) {
        const x = from.x + (p.x - from.x) * u / len, z = from.z + (p.z - from.z) * u / len;
        const hit = solid.find(o => Math.abs(o.x - x) < 12 && Math.abs(o.z - z) < 12 && inside(x, z, o));
        if (hit) { crossings.push(`(${from.x.toFixed(0)},${from.z.toFixed(0)})->(${p.x.toFixed(0)},${p.z.toFixed(0)}) through ${hit.landmark || hit.type}`); break; }
      }
      from = p;
    }
  }
  assert.deepEqual(crossings.slice(0, 5), []);
});
