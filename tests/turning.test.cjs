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
const { Game } = context.MODULES['simulation.js'];
const { TANKS } = context.MODULES['data.js'];

function drive({ speed, throttle, steer, tankId = 'm18', frames = 30 }) {
  const game = new Game({ mapId: 'plains', seed: 3, tankId, randomTerrain: false, navigate: false });
  const player = game.player;
  game.tanks = [player];
  player.speed = speed;
  player.angle = 0;
  for (let frame = 0; frame < frames; frame++) {
    game.update(1 / 60, { throttle, steer });
  }
  return player;
}

test('a fast tank turns more sharply and sheds speed in a hard turn', () => {
  const straight = drive({ speed: 55, throttle: 1, steer: 0 });
  const fastTurn = drive({ speed: 55, throttle: 1, steer: 1 });
  const gentleTurn = drive({ speed: 55, throttle: 1, steer: .5 });
  const pivot = drive({ speed: 0, throttle: 0, steer: 1 });

  assert.ok(fastTurn.angle > pivot.angle * 1.15, 'the moving tank turns through a noticeably greater angle');
  assert.ok(fastTurn.speed < 55, 'hard steering slows the tank despite full throttle');
  assert.ok(fastTurn.speed < gentleTurn.speed && gentleTurn.speed < straight.speed, 'stronger steering costs more speed');
});

test('every tank slows faster than it accelerates and brakes before reversing', () => {
  for (const { id: tankId } of TANKS) {
    const controls = { tankId, steer: 0, frames: 1 };
    const acceleration = drive({ ...controls, speed: 0, throttle: 1 }).speed;
    for (const direction of [1, -1]) {
      const speed = 4 * direction;
      const coasting = drive({ ...controls, speed, throttle: 0 });
      const opposing = drive({ ...controls, speed, throttle: -direction });
      assert.ok(Math.abs(speed - coasting.speed) + 1e-9 >= acceleration * 5, `${tankId} brakes at least five times as fast as it accelerates`);
      assert.equal(opposing.speed, coasting.speed, `${tankId} slows at the same rate with opposing throttle`);
      const stopping = { ...controls, speed: acceleration * direction, throttle: -direction };
      assert.equal(drive(stopping).speed, 0, `${tankId} stops before reversing`);
      assert.ok(drive({ ...stopping, frames: 2 }).speed * direction < 0, `${tankId} can accelerate in the other direction once stopped`);
    }
  }
});
