import assert from "node:assert/strict";
import test from "node:test";
import {
  Chain,
  DIAMETER,
  popScore,
  seeded,
  starsFor,
} from "../src/game/chain.ts";
import { LEVELS } from "../src/game/levels.ts";
import {
  buildPath,
  HEIGHT,
  pointAt,
  Turtle,
  WIDTH,
} from "../src/game/path.ts";
import {
  parseProgress,
  recordResult,
} from "../src/game/progress.ts";

const events = () => ({ pops: [], snaps: [] });

/** A chain holding exactly the given colours, leading ball first. */
function chainOf(colors, length = 10000) {
  const chain = new Chain({ length, count: 0, colors: 6, random: seeded(1) });
  colors.forEach((color, i) => {
    chain.balls.push({
      ...{ id: 1000 + i, color, power: null, powerLeft: 0 },
      ...{ combo: 0, pull: 0, settle: 0, ox: 0, oy: 0 },
      s: 2000 - i * DIAMETER,
      d: 2000 - i * DIAMETER,
    });
  });
  return chain;
}

function run(chain, seconds, speed = 0) {
  const all = events();
  for (let t = 0; t < seconds; t += 1 / 60) chain.step(1 / 60, speed, all);
  return all;
}

const colorsOf = (chain) => chain.balls.map((ball) => ball.color);

test("a path is addressed by distance and continues before its start", () => {
  const path = buildPath(
    new Turtle(-100, 500, 0).line(400).arc(100, 90).points,
  );
  assert.ok(Math.abs(path.length - (400 + (Math.PI * 100) / 2)) < 6);
  assert.ok(Math.abs(path.enter - 70) <= 4);
  const p = { x: 0, y: 0 };
  assert.deepEqual({ ...pointAt(path, 100, p) }, { x: 0, y: 500 });
  assert.deepEqual({ ...pointAt(path, -40, p) }, { x: -140, y: 500 });
  pointAt(path, path.length + 50, p);
  assert.ok(Math.abs(p.x - 400) < 5 && Math.abs(p.y - 600) < 5);
});

test("every level has ten distinct, playable tracks", () => {
  assert.equal(LEVELS.length, 10);
  assert.deepEqual(
    LEVELS.map((level) => level.id),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  );
  assert.equal(new Set(LEVELS.map((level) => level.name)).size, 10);
  for (const level of LEVELS) {
    const paths = level.tracks().map(buildPath);
    const samples = [];
    paths.forEach((path, track) => {
      const start = { x: path.xs[0], y: path.ys[0] };
      assert.ok(
        start.x < -60 ||
          start.x > WIDTH + 60 ||
          start.y < -60 ||
          start.y > HEIGHT + 60,
        `level ${level.id}: the chain must enter from outside`,
      );
      // Enough room for every ball of the level to be on the track at once.
      assert.ok(path.length > 2400, `level ${level.id}: track too short`);
      for (let s = path.enter; s <= path.length; s += 12) {
        const p = pointAt(path, s, { x: 0, y: 0 });
        assert.ok(
          p.x > -40 && p.x < WIDTH + 40 && p.y > -40 && p.y < HEIGHT + 40,
          `level ${level.id}: track leaves the playfield at ${s}`,
        );
        if (s > path.enter + 60) {
          assert.ok(
            Math.hypot(p.x - level.cannon.x, p.y - level.cannon.y) > 140,
            `level ${level.id}: track runs over the cannon`,
          );
        }
        samples.push({ track, s, x: p.x, y: p.y });
      }
      const end = pointAt(path, path.length, { x: 0, y: 0 });
      assert.ok(
        end.x > 60 && end.x < WIDTH - 60 && end.y > 100 && end.y < HEIGHT - 60,
      );
    });
    for (const a of samples) {
      for (const b of samples) {
        if (a.track === b.track && Math.abs(a.s - b.s) < DIAMETER * 3) continue;
        assert.ok(
          Math.hypot(a.x - b.x, a.y - b.y) > DIAMETER + 8,
          `level ${level.id}: lanes touch near ${Math.round(a.x)},${Math.round(a.y)}`,
        );
      }
    }
  }
});

test("a chain rolls in ball by ball and stops bringing balls at its count", () => {
  const chain = new Chain({
    length: 5000,
    count: 12,
    colors: 4,
    random: seeded(7),
  });
  run(chain, 4, 100);
  assert.equal(chain.balls.length, 7);
  assert.equal(chain.remaining, 5);
  for (let i = 1; i < chain.balls.length; i++) {
    assert.ok(
      Math.abs(chain.balls[i - 1].s - chain.balls[i].s - DIAMETER) < 1e-6,
    );
  }
  run(chain, 20, 100);
  assert.equal(chain.balls.length, 12);
  assert.equal(chain.remaining, 0);
  // Never three of a colour in a row out of the gate.
  const colors = colorsOf(chain);
  for (let i = 2; i < colors.length; i++) {
    assert.ok(!(colors[i] === colors[i - 1] && colors[i] === colors[i - 2]));
  }
});

test("a shot ball that completes three of a colour pops them after settling", () => {
  const chain = chainOf([0, 1, 1, 2, 3]);
  const slot = chain.balls[2].s;
  const shot = chain.insert(2, false, 1);
  assert.equal(shot.s, slot);
  assert.deepEqual(colorsOf(chain), [0, 1, 1, 1, 2, 3]);
  const first = events();
  chain.step(1 / 60, 0, first);
  assert.equal(first.pops.length, 0, "the match waits for the ball to settle");
  // The hit ball and everything ahead of it moved one slot forward.
  assert.equal(chain.balls[2].s, slot + DIAMETER);
  assert.equal(chain.balls[0].s, 2000 + DIAMETER);
  const all = run(chain, 0.3);
  assert.equal(all.pops.length, 1);
  assert.equal(all.pops[0].balls.length, 3);
  assert.equal(all.pops[0].cause, "shot");
  assert.deepEqual(colorsOf(chain), [0, 2, 3]);
});

test("a shot that makes only two of a colour stays in the chain", () => {
  const chain = chainOf([0, 1, 2, 3]);
  chain.insert(1, true, 1);
  const all = run(chain, 0.5);
  assert.equal(all.pops.length, 0);
  assert.deepEqual(colorsOf(chain), [0, 1, 1, 2, 3]);
});

test("matching colours across a gap roll back and chain into a combo", () => {
  // Popping the 1s leaves 2,2 | gap | 2 — the front group rolls back and pops.
  const chain = chainOf([3, 2, 2, 1, 1, 2, 0]);
  chain.insert(3, true, 1);
  const all = run(chain, 2);
  assert.deepEqual(
    all.pops.map((pop) => [pop.cause, pop.combo, pop.balls.length]),
    [
      ["shot", 0, 3],
      ["chain", 1, 3],
    ],
  );
  assert.equal(all.snaps.length, 1);
  // 3 | gap | 0: different colours, so the leading ball waits where it is.
  assert.deepEqual(colorsOf(chain), [3, 0]);
  assert.ok(chain.balls[0].s - chain.balls[1].s > DIAMETER * 2);
});

test("a group ahead of a gap waits until the rear group pushes it", () => {
  const chain = chainOf([0, 1]);
  chain.balls[0].s += 200;
  chain.balls[0].d += 200;
  const lead = chain.balls[0].s;
  run(chain, 1, 100);
  assert.equal(chain.balls[0].s, lead);
  run(chain, 2, 100);
  assert.ok(chain.balls[0].s > lead);
  assert.ok(Math.abs(chain.balls[0].s - chain.balls[1].s - DIAMETER) < 1e-6);
});

test("rolling back moves the rear group as one", () => {
  const chain = chainOf([0, 1, 2]);
  run(chain, 1, -120);
  assert.ok(Math.abs(chain.balls[0].s - (2000 - 120)) < 3);
  assert.ok(
    Math.abs(chain.balls[0].s - chain.balls[2].s - 2 * DIAMETER) < 1e-6,
  );
});

test("a blast marks the gap so the follow-up match is a combo", () => {
  const chain = chainOf([4, 4, 0, 1, 4, 2]);
  const gone = chain.removeWhere((ball) => ball.color < 2, 0);
  assert.equal(gone.length, 2);
  const all = run(chain, 2);
  assert.deepEqual(
    all.pops.map((pop) => [pop.cause, pop.combo, pop.balls.length]),
    [["chain", 1, 3]],
  );
  assert.deepEqual(colorsOf(chain), [2]);
});

test("the chain is lost at the end of the track and drains into it", () => {
  const chain = chainOf([0, 1, 2], 2100);
  assert.equal(chain.reachedEnd, false);
  run(chain, 1.2, 100);
  assert.equal(chain.reachedEnd, true);
  let swallowed = 0;
  for (let i = 0; i < 60; i++) swallowed += chain.drain(1 / 60, 2000).length;
  assert.equal(swallowed, 3);
  assert.equal(chain.done, true);
});

test("score grows with run length and combo depth; stars with distance", () => {
  assert.equal(popScore(3, 0), 30);
  assert.equal(popScore(5, 0), 70);
  assert.equal(popScore(3, 2), 90);
  assert.deepEqual([0.2, 0.6, 0.95].map(starsFor), [3, 2, 1]);
});

test("progress survives bad storage and keeps the best result", () => {
  const fresh = parseProgress("{nope");
  assert.deepEqual(fresh, { unlocked: 1, best: {}, sound: true, music: true });
  assert.deepEqual(parseProgress(JSON.stringify({ unlocked: 99, best: 5 })), {
    ...fresh,
    unlocked: 10,
  });
  let p = recordResult(fresh, 1, 500, 2);
  assert.equal(p.unlocked, 2);
  assert.deepEqual(p.best[1], { score: 500, stars: 2 });
  p = recordResult(p, 1, 300, 3);
  assert.deepEqual(p.best[1], { score: 500, stars: 3 });
  assert.equal(recordResult(p, 10, 1, 1).unlocked, 10);
});
