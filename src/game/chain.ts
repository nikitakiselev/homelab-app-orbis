/** Diameter of an orb in playfield units. */
export const DIAMETER = 60;

export type Power = "bomb" | "slow" | "reverse" | "storm";

export type Ball = {
  id: number;
  color: number;
  /** Distance along the track. */
  s: number;
  /** Drawn distance: follows `s` smoothly so pushes do not jump. */
  d: number;
  power: Power | null;
  /** Seconds until the power fades. */
  powerLeft: number;
  /** Combo depth awarded if the gap behind this ball closes into a match. */
  combo: number;
  /** Speed at which this ball's group is being pulled back over a gap. */
  pull: number;
  /** Seconds until a shot ball has settled and is checked for a match. */
  settle: number;
  /** Offset of the drawn ball from its slot, used while a shot ball settles. */
  ox: number;
  oy: number;
};

export type Pop = {
  balls: Ball[];
  combo: number;
  cause: "shot" | "chain" | "blast";
};

export type ChainEvents = {
  pops: Pop[];
  /** Distances at which a pulled group hit the balls behind it. */
  snaps: number[];
};

export type ChainConfig = {
  /** Track length. */
  length: number;
  /** Balls this chain brings in over the level. */
  count: number;
  /** Number of colours in play. */
  colors: number;
  random: () => number;
};

const TOUCH = 0.5;
const PULL_START = 420;
const PULL_MAX = 1700;
const PULL_ACCEL = 3400;
const SETTLE = 0.09;

let nextId = 1;

/**
 * One chain of orbs on one track. `balls[0]` leads; the last ball is the one
 * that entered most recently. Only the rear group is driven forward: groups
 * ahead of a gap stand still until pushed, or roll back when the colours on
 * both sides of the gap match.
 */
export class Chain {
  balls: Ball[] = [];
  remaining: number;
  config: ChainConfig;
  private lastColor = -1;
  private repeat = 0;

  constructor(config: ChainConfig) {
    this.config = config;
    this.remaining = config.count;
  }

  get done(): boolean {
    return this.remaining === 0 && this.balls.length === 0;
  }

  /** Distance of the leading ball, or a negative number for an empty chain. */
  get head(): number {
    return this.balls.length ? this.balls[0].s : -DIAMETER;
  }

  /** Distance of the first ball of the driven (rear) group. */
  get rearLead(): number {
    const i = this.rearGroupStart();
    return i < 0 ? -DIAMETER : this.balls[i].s;
  }

  get reachedEnd(): boolean {
    return this.balls.length > 0 && this.balls[0].s >= this.config.length;
  }

  private touching(front: number): boolean {
    const balls = this.balls;
    return balls[front].s - balls[front + 1].s <= DIAMETER + TOUCH;
  }

  private rearGroupStart(): number {
    let i = this.balls.length - 1;
    while (i > 0 && this.touching(i - 1)) i--;
    return i;
  }

  private pickColor(): number {
    const { colors, random } = this.config;
    let color = Math.floor(random() * colors);
    if (this.lastColor >= 0 && this.repeat < 2 && random() < 0.38) {
      color = this.lastColor;
    }
    if (color === this.lastColor && this.repeat >= 2) {
      color = (color + 1 + Math.floor(random() * (colors - 1))) % colors;
    }
    this.repeat = color === this.lastColor ? this.repeat + 1 : 1;
    this.lastColor = color;
    return color;
  }

  private spawn(): void {
    const balls = this.balls;
    while (this.remaining > 0) {
      const rear = balls[balls.length - 1];
      if (rear && rear.s < 0) return;
      const s = rear && rear.s < DIAMETER ? rear.s - DIAMETER : -DIAMETER;
      balls.push(makeBall(this.pickColor(), s));
      this.remaining--;
    }
  }

  /**
   * Advances the chain by `dt` seconds with the rear group moving at
   * `speed` (negative rolls it back) and reports what happened.
   */
  step(dt: number, speed: number, events: ChainEvents): void {
    const balls = this.balls;
    this.spawn();
    if (balls.length) {
      const move = speed * dt;
      for (let i = this.rearGroupStart(); i < balls.length; i++) {
        balls[i].s += move;
      }
      this.spawn();
    }

    const check: { ball: Ball; combo: number; cause: Pop["cause"] }[] = [];
    for (const ball of balls) {
      if (ball.settle > 0) {
        ball.settle -= dt;
        if (ball.settle <= 0) check.push({ ball, combo: 0, cause: "shot" });
      }
      if (ball.power && (ball.powerLeft -= dt) <= 0) ball.power = null;
    }

    for (let i = balls.length - 2; i >= 0; i--) {
      const front = balls[i];
      const rear = balls[i + 1];
      const gap = front.s - rear.s - DIAMETER;
      if (gap <= TOUCH) {
        if (gap < 0) front.s = rear.s + DIAMETER;
        front.pull = 0;
        front.combo = 0;
        continue;
      }
      if (front.color !== rear.color) {
        front.pull = 0;
        continue;
      }
      front.pull = Math.min(
        PULL_MAX,
        Math.max(PULL_START, front.pull + PULL_ACCEL * dt),
      );
      const move = Math.min(front.pull * dt, gap);
      let first = i;
      while (first > 0 && this.touching(first - 1)) first--;
      for (let k = first; k <= i; k++) balls[k].s -= move;
      if (front.s - rear.s - DIAMETER <= TOUCH) {
        front.s = rear.s + DIAMETER;
        events.snaps.push(front.s);
        check.push({ ball: front, combo: front.combo, cause: "chain" });
        front.pull = 0;
        front.combo = 0;
      }
    }

    for (const item of check) {
      const index = balls.indexOf(item.ball);
      if (index >= 0) this.match(index, item.combo, item.cause, events);
    }

    const ease = 1 - Math.exp(-dt * 26);
    for (const ball of balls) {
      ball.d += (ball.s - ball.d) * ease;
      const settle = Math.max(0, 1 - dt * 14);
      ball.ox *= settle;
      ball.oy *= settle;
    }
  }

  /** Pops the run of one colour around `index` if it is three or longer. */
  private match(
    index: number,
    combo: number,
    cause: Pop["cause"],
    events: ChainEvents,
  ): void {
    const balls = this.balls;
    const color = balls[index].color;
    let lo = index;
    let hi = index;
    while (lo > 0 && balls[lo - 1].color === color && this.touching(lo - 1)) {
      lo--;
    }
    while (
      hi < balls.length - 1 &&
      balls[hi + 1].color === color &&
      this.touching(hi)
    ) {
      hi++;
    }
    if (hi - lo + 1 < 3) return;
    const run = new Set(balls.slice(lo, hi + 1));
    const popped = this.removeWhere((ball) => run.has(ball), combo);
    events.pops.push({ balls: popped, combo, cause });
  }

  /**
   * Removes the balls `pick` selects. The ball ahead of each new gap carries
   * the next combo depth, so a match made when the gap closes counts as a
   * chain reaction.
   */
  removeWhere(pick: (ball: Ball) => boolean, combo: number): Ball[] {
    const kept: Ball[] = [];
    const removed: Ball[] = [];
    let ahead: Ball | null = null;
    let gap = false;
    for (const ball of this.balls) {
      if (pick(ball)) {
        removed.push(ball);
        gap = true;
        continue;
      }
      if (gap && ahead) {
        ahead.combo = combo + 1;
        ahead.pull = 0;
      }
      gap = false;
      ahead = ball;
      kept.push(ball);
    }
    this.balls = kept;
    return removed;
  }

  /**
   * Puts a shot ball next to the ball it hit: ahead of it when `ahead` is
   * true, otherwise in its slot, pushing the hit ball and its group forward.
   */
  insert(hitIndex: number, ahead: boolean, color: number): Ball {
    const hit = this.balls[hitIndex];
    const ball = makeBall(color, ahead ? hit.s + DIAMETER : hit.s);
    ball.settle = SETTLE;
    this.balls.splice(ahead ? hitIndex : hitIndex + 1, 0, ball);
    return ball;
  }

  /** Rushes every ball into the end of the track; returns those swallowed. */
  drain(dt: number, speed: number): Ball[] {
    const length = this.config.length;
    this.remaining = 0;
    for (const ball of this.balls) {
      ball.s += speed * dt;
      ball.d = ball.s;
    }
    const gone = this.balls.filter((ball) => ball.s >= length);
    this.balls = this.balls.filter((ball) => ball.s < length);
    return gone;
  }
}

function makeBall(color: number, s: number): Ball {
  return {
    id: nextId++,
    color,
    s,
    d: s,
    power: null,
    powerLeft: 0,
    combo: 0,
    pull: 0,
    settle: 0,
    ox: 0,
    oy: 0,
  };
}

/** Points for a pop of `count` balls at chain-reaction depth `combo`. */
export function popScore(count: number, combo: number): number {
  return (count * 10 + Math.max(0, count - 3) * 10) * (combo + 1);
}

/** Stars for a won level by how far the chain got along the track (0..1). */
export function starsFor(progress: number): 1 | 2 | 3 {
  return progress < 0.55 ? 3 : progress < 0.8 ? 2 : 1;
}

/** A small seeded generator, so levels look the same on every visit. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
