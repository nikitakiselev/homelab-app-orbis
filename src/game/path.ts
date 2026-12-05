/** Logical size of the playfield; the canvas is scaled to fit the window. */
export const WIDTH = 1920;
export const HEIGHT = 1080;

export type Point = { x: number; y: number };

/** A track resampled at a constant step, addressed by distance from its start. */
export type Path = {
  xs: Float32Array;
  ys: Float32Array;
  step: number;
  length: number;
  /** Distance at which the track enters the visible playfield. */
  enter: number;
};

const STEP = 4;
const RAD = Math.PI / 180;

function onScreen(x: number, y: number, margin = 0): boolean {
  return (
    x >= -margin && x <= WIDTH + margin && y >= -margin && y <= HEIGHT + margin
  );
}

/** Resamples a polyline to points spaced exactly `STEP` apart. */
export function buildPath(points: Point[]): Path {
  const xs: number[] = [points[0].x];
  const ys: number[] = [points[0].y];
  let carry = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    let at = STEP - carry;
    while (at <= len) {
      xs.push(a.x + (dx * at) / len);
      ys.push(a.y + (dy * at) / len);
      at += STEP;
    }
    carry = len - (at - STEP);
  }
  let enter = 0;
  while (enter < xs.length - 1 && !onScreen(xs[enter], ys[enter], 30)) enter++;
  return {
    xs: Float32Array.from(xs),
    ys: Float32Array.from(ys),
    step: STEP,
    length: (xs.length - 1) * STEP,
    enter: enter * STEP,
  };
}

/** Position at distance `s`; before the start it continues the first segment. */
export function pointAt(path: Path, s: number, out: Point): Point {
  const { xs, ys, step } = path;
  const last = xs.length - 1;
  if (s <= 0) {
    const k = s / step;
    out.x = xs[0] + (xs[1] - xs[0]) * k;
    out.y = ys[0] + (ys[1] - ys[0]) * k;
    return out;
  }
  const f = s / step;
  const i = Math.floor(f);
  if (i >= last) {
    out.x = xs[last];
    out.y = ys[last];
    return out;
  }
  const k = f - i;
  out.x = xs[i] + (xs[i + 1] - xs[i]) * k;
  out.y = ys[i] + (ys[i + 1] - ys[i]) * k;
  return out;
}

/** Travel direction at distance `s`, in radians. */
export function angleAt(path: Path, s: number): number {
  const { xs, ys, step } = path;
  const last = xs.length - 1;
  const i = Math.max(0, Math.min(last - 1, Math.floor(s / step)));
  return Math.atan2(ys[i + 1] - ys[i], xs[i + 1] - xs[i]);
}

/**
 * Draws a track from straight runs and arcs. Headings are in degrees on the
 * screen: 0 points right, 90 points down.
 */
export class Turtle {
  points: Point[];
  x: number;
  y: number;
  heading: number;

  constructor(x: number, y: number, heading: number) {
    this.x = x;
    this.y = y;
    this.heading = heading * RAD;
    this.points = [{ x, y }];
  }

  line(length: number): this {
    this.x += Math.cos(this.heading) * length;
    this.y += Math.sin(this.heading) * length;
    this.points.push({ x: this.x, y: this.y });
    return this;
  }

  /** Turns by `degrees` along a circle; positive turns right on the screen. */
  arc(radius: number, degrees: number): this {
    const side = degrees >= 0 ? 1 : -1;
    const cx = this.x - Math.sin(this.heading) * radius * side;
    const cy = this.y + Math.cos(this.heading) * radius * side;
    const steps = Math.max(2, Math.ceil(Math.abs(degrees) / 3));
    const start = this.heading;
    for (let i = 1; i <= steps; i++) {
      const h = start + (degrees * RAD * i) / steps;
      this.x = cx + Math.sin(h) * radius * side;
      this.y = cy - Math.cos(h) * radius * side;
      this.points.push({ x: this.x, y: this.y });
    }
    this.heading = start + degrees * RAD;
    return this;
  }
}

export type SpiralSpec = {
  cx: number;
  cy: number;
  /** Radii at the outer start and at the inner end. */
  rx0: number;
  ry0: number;
  rx1: number;
  ry1: number;
  turns: number;
  /** Start angle in degrees; 0 is to the right, 90 is down. */
  from: number;
  /** 1 runs clockwise on the screen, -1 counter-clockwise. */
  dir: 1 | -1;
  /** Petals: the radius swings by `amp` (a fraction) `lobes` times per turn. */
  lobes?: number;
  amp?: number;
};

/**
 * An inward spiral with a straight lead-in from outside the playfield along
 * its first tangent.
 */
export function spiral(spec: SpiralSpec): Point[] {
  const total = spec.turns * 360;
  const points: Point[] = [];
  for (let d = 0; d <= total; d += 1.5) {
    const t = d / total;
    const a = (spec.from + spec.dir * d) * RAD;
    const swing =
      1 + (spec.amp ?? 0) * Math.sin((spec.lobes ?? 0) * a) * (1 - 0.35 * t);
    points.push({
      x: spec.cx + (spec.rx0 + (spec.rx1 - spec.rx0) * t) * swing * Math.cos(a),
      y: spec.cy + (spec.ry0 + (spec.ry1 - spec.ry0) * t) * swing * Math.sin(a),
    });
  }
  return [...leadIn(points[0], points[1]), ...points];
}

/** Points leading from outside the playfield straight into `first`. */
function leadIn(first: Point, second: Point): Point[] {
  const len = Math.hypot(second.x - first.x, second.y - first.y);
  const ux = (first.x - second.x) / len;
  const uy = (first.y - second.y) / len;
  let reach = 0;
  while (onScreen(first.x + ux * reach, first.y + uy * reach, 110)) reach += 10;
  return reach === 0
    ? []
    : [{ x: first.x + ux * reach, y: first.y + uy * reach }];
}
