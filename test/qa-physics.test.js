import { test } from 'node:test';
import assert from 'node:assert/strict';
import { B, craft, recipes } from '../src/items.js';
import { blocked, motion, player } from '../src/player.js';
import { World, key } from '../src/world.js';

// A flat floor and a few test blocks make the physics checks independent of terrain generation.
function simulation(block = () => B.AIR) {
  const g = {
    world: { get: (x,y,z) => y < 18 ? B.ROCK : block(x,y,z) },
    p: { ...player(), x: .5, y: 18, z: .5, yaw: 0 },
    keys: new Set(), pad: { x: 0, y: 0 }, settings: { step: true }, creative: false,
    damage(n) {
      if (this.p.invulnerable) return;
      this.p.health = Math.max(0, this.p.health - n);
      this.p.invulnerable = 1;
    },
    sfx() {},
  };
  g.run = (ticks, ...keys) => {
    g.keys = new Set(keys);
    for (let i = 0; i < ticks; i++) {
      motion(g, 1/90);
      const { x, y, z } = g.p;
      assert.ok(Number.isFinite(x + y + z), `invalid position at tick ${i}`);
      assert.ok(!blocked(g.world, x, y, z), `inside a solid at ${x}, ${y}, ${z}`);
    }
  };
  return g;
}

test('auto-step requires headroom and stops at a two-block wall', () => {
  for (const [step, height, ceiling, climbs] of [
    [true, 1, false, true], [false, 1, false, false],
    [true, 2, false, false], [true, 1, true, false],
  ]) {
    const g = simulation((x,y,z) => z < 0 && (y < 18+height || (ceiling && y === 20)) ? B.ROCK : B.AIR);
    g.settings.step = step;
    g.run(60, 'KeyW', 'ShiftLeft');
    assert.equal(g.p.y, climbs ? 19 : 18);
    assert.ok(climbs ? g.p.z < -1 : g.p.z >= .29);
  }
});

test('flight stops at a ceiling, slides along a wall and descends without fall damage', () => {
  const g = simulation((x,y,z) => y === 22 || z < 0 ? B.GLASS : B.AIR);
  g.p.flying = g.creative = true;
  g.run(90, 'KeyW', 'KeyD', 'ShiftLeft', 'Space');
  assert.ok(g.p.y > 20 && g.p.y <= 20.21);
  assert.ok(g.p.z >= .29 && g.p.x > 2);
  g.run(90, 'KeyC');
  assert.equal(g.p.y, 18);
  assert.equal(g.p.health, 10);
});

test('a hard landing hurts on stone, while entering deep water cushions the fall', () => {
  const dry = simulation();
  const lake = simulation((x,y) => y < 23 ? B.WATER : B.AIR);
  for (const g of [dry, lake]) {
    Object.assign(g.p, { y: 32, grounded: false });
    g.run(170);
  }
  assert.ok(dry.p.grounded && dry.p.health < 10);
  assert.ok(lake.p.wet && lake.p.y > 18);
  assert.equal(lake.p.health, 10);
});

test('diving drains air, surfacing restores it and Creative prevents drowning', () => {
  const lake = () => simulation((x,y) => y < 23 ? B.WATER : B.AIR);
  const g = lake();
  g.p.y = 20;
  const full = g.p.air;
  g.run(90, 'KeyC');
  assert.ok(g.p.wet && g.p.y < 20 && g.p.air < full);
  assert.equal(g.p.health, 10);
  g.run(Math.ceil(full * 90), 'KeyC');
  assert.ok(g.p.health < 10);
  g.run(450, 'Space');
  assert.ok(g.p.y > 21.5);
  assert.equal(g.p.air, full);
  const recovered = g.p.health;
  g.run(180);
  assert.ok(recovered > 0);
  assert.equal(g.p.health, recovered);
  const creative = lake();
  creative.creative = true;
  creative.run(Math.ceil((full + 2) * 90), 'KeyC');
  assert.equal(creative.p.health, 10);
});

test('targeting passes through water and grass, stops at glass and respects reach on all axes', () => {
  const world = new World();
  const origin = [-15.5, 64.5, .5];
  for (const dir of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]) {
    const cell = n => origin.map((v,i) => Math.floor(v + dir[i]*n));
    for (const [distance, id] of [[1,B.WATER], [2,B.GRASS], [3,B.GLASS], [4,B.ROCK]]) {
      assert.ok(world.edit(...cell(distance), id));
    }
    assert.equal(world.ray(origin,dir,2.49), null);
    const hit = world.ray(origin, dir, 3);
    assert.equal(hit.b, B.GLASS);
    assert.equal(hit.distance, 2.5);
    assert.deepEqual(hit.place, cell(2));
    assert.deepEqual([hit.x,hit.y,hit.z], cell(3));
  }
});

test('world edits at a chunk seam restore independently, including removed lights', () => {
  const first = new World();
  const pos = [-16,65,0];
  const id = key(...pos);
  assert.equal(first.get(...pos), B.AIR);
  first.edit(...pos, B.LAMP);
  const snapshot = JSON.stringify([...first.edits]);
  const second = new World(JSON.parse(snapshot));
  assert.ok(second.lights.has(id));
  second.edit(...pos, B.AIR);
  assert.equal(first.get(...pos), B.LAMP);
  assert.ok(first.lights.has(id));
  const restored = new World(JSON.parse(JSON.stringify([...second.edits])));
  assert.equal(restored.get(...pos), B.AIR);
  assert.ok(!restored.lights.has(id));
});

test('a missing second ingredient and a duplicate Dawnblade both leave supplies intact', () => {
  const blade = recipes.find(recipe => recipe.out === B.BLADE);
  const full = Object.fromEntries(blade.cost);
  const bag = { ...full };
  const [, [last]] = blade.cost;
  bag[last]--;
  const short = { ...bag };
  assert.equal(craft(bag, blade), false);
  assert.deepEqual(bag, short);
  bag[last]++;
  assert.equal(craft(bag, blade), true);
  assert.equal(bag[B.BLADE], 1);
  for (const [id] of blade.cost) assert.equal(bag[id], 0);
  Object.assign(bag, full);
  assert.equal(craft(bag, blade), false);
  assert.deepEqual(bag, { ...full, [B.BLADE]: 1 });
});
