import Phaser from "phaser";
import {
  Chain,
  DIAMETER,
  popScore,
  starsFor,
  type Ball,
  type ChainEvents,
  type Pop,
  type Power,
} from "./chain";
import { LEVELS, type Level } from "./levels";
import {
  angleAt,
  buildPath,
  HEIGHT,
  pointAt,
  WIDTH,
  type Path,
  type Point,
} from "./path";
import { recordResult } from "./progress";
import {
  FONT,
  makeBackground,
  makeTrack,
  ORB_FRAMES,
  ORB_SCALE,
  ORBS,
  tintOf,
} from "./textures";
import {
  audioToggles,
  button,
  label,
  services,
  updateProgress,
  type Button,
} from "./ui";

type OrbView = {
  base: Phaser.GameObjects.Image;
  shade: Phaser.GameObjects.Image;
  icon: Phaser.GameObjects.Image | null;
  halo: Phaser.GameObjects.Image | null;
  power: Power | null;
  x: number;
  y: number;
};

type Shot = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: number;
  spin: number;
  base: Phaser.GameObjects.Image;
  shade: Phaser.GameObjects.Image;
};

type State = "playing" | "paused" | "won" | "lost";

const SHOT_SPEED = 2100;
const RELOAD = 0.2;
const MUZZLE = 66;
const BLAST_RADIUS = 180;
const HUD = 84;
const ROLL = Math.PI * DIAMETER;
const POWERS: Power[] = [
  "bomb",
  "bomb",
  "bomb",
  "slow",
  "slow",
  "reverse",
  "reverse",
  "storm",
];
const POWER_NAMES: Record<Power, string> = {
  bomb: "Взрыв!",
  slow: "Замедление",
  reverse: "Откат",
  storm: "Буря",
};

const scratch: Point = { x: 0, y: 0 };

function isTyping(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement | null;
  return (
    !!target &&
    (target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.isContentEditable)
  );
}

export class PlayScene extends Phaser.Scene {
  private level!: Level;
  private paths: Path[] = [];
  private chains: Chain[] = [];
  private views = new Map<number, OrbView>();
  private seen = new Set<number>();
  private shots: Shot[] = [];
  private state: State = "playing";
  private score = 0;
  private shownScore = 0;
  private total = 0;
  private furthest = 0;
  private current = 0;
  private next = 0;
  private reload = 0;
  private recoil = 0;
  private aim = 0;
  private slowLeft = 0;
  private reverseLeft = 0;
  private powerIn = 0;
  private beatIn = 0;
  private drainSpeed = 0;
  private swallowed = 0;
  private ended = 0;
  private touchArmed = false;
  private accent = 0xffffff;
  /** Per track: the opening rush is over. */
  private arrived: boolean[] = [];

  private barrel!: Phaser.GameObjects.Image;
  private ring!: Phaser.GameObjects.Image;
  private loaded!: [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  private spare!: [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
  private aimLine!: Phaser.GameObjects.Graphics;
  private holes: Phaser.GameObjects.Image[] = [];
  private danger!: Phaser.GameObjects.Rectangle;
  private bursts: Phaser.GameObjects.Particles.ParticleEmitter[] = [];
  private trail!: Phaser.GameObjects.Particles.ParticleEmitter;
  private scoreText!: Phaser.GameObjects.Text;
  private effectText!: Phaser.GameObjects.Text;
  private progressBar!: Phaser.GameObjects.Graphics;
  private overlay: Phaser.GameObjects.Container | null = null;

  constructor() {
    super("play");
  }

  init(data: { level?: number }): void {
    this.level = LEVELS[(data.level ?? 1) - 1] ?? LEVELS[0];
  }

  create(): void {
    const level = this.level;
    const { audio } = services(this);
    this.accent = tintOf(level.theme.accent);
    this.paths = level.tracks().map(buildPath);
    this.chains = this.paths.map(
      (path) =>
        new Chain({
          length: path.length,
          count: level.count,
          colors: level.colors,
          random: Math.random,
        }),
    );
    this.arrived = this.paths.map(() => false);
    this.views = new Map();
    this.shots = [];
    this.holes = [];
    this.bursts = [];
    this.overlay = null;
    this.state = "playing";
    this.score = this.shownScore = 0;
    this.total = level.count * this.paths.length;
    this.furthest = 0;
    this.reload = this.recoil = 0;
    this.slowLeft = this.reverseLeft = 0;
    this.powerIn = 14;
    this.beatIn = 0;
    this.drainSpeed = 600;
    this.swallowed = this.ended = 0;
    this.aim = -Math.PI / 2;
    this.current = this.pickColor();
    this.next = this.pickColor();

    this.buildBackdrop();
    this.buildCannon();
    this.buildEffects();
    this.buildHud();
    this.bindInput();

    audio.setKey(level.id);
    audio.rollIn();
    this.cameras.main.fadeIn(350, 0, 0, 0);
    this.game.events.on("orbis-hidden", this.onHidden, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off("orbis-hidden", this.onHidden, this);
      this.input.keyboard?.removeAllListeners();
    });
  }

  private onHidden(): void {
    if (this.state === "playing") this.pause();
  }

  // ---------------------------------------------------------------- scenery

  private buildBackdrop(): void {
    const level = this.level;
    const sky = this.add
      .image(WIDTH / 2, HEIGHT / 2, makeBackground(this, level))
      .setScale(2.08);
    this.tweens.add({
      targets: sky,
      x: WIDTH / 2 + 22,
      y: HEIGHT / 2 - 14,
      duration: 26000,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
    for (let i = 0; i < 70; i++) {
      const twinkle = this.add
        .image(Math.random() * WIDTH, Math.random() * HEIGHT, "flare")
        .setScale(0.1 + Math.random() * 0.28)
        .setAlpha(0.15 + Math.random() * 0.5)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(1);
      this.tweens.add({
        targets: twinkle,
        alpha: 0.05,
        duration: 900 + Math.random() * 2600,
        delay: Math.random() * 2000,
        yoyo: true,
        repeat: -1,
      });
    }
    this.add
      .image(0, 0, makeTrack(this, level, this.paths))
      .setOrigin(0)
      .setDepth(2);
    for (const path of this.paths) {
      const end = pointAt(path, path.length, scratch);
      this.add.image(end.x, end.y, "hole-core").setScale(0.72).setDepth(3);
      this.holes.push(
        this.add
          .image(end.x, end.y, "hole-swirl")
          .setScale(0.5)
          .setTint(this.accent)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDepth(3),
      );
    }
    this.danger = this.add
      .rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0xff2a3d)
      .setAlpha(0)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(4);
    this.aimLine = this.add.graphics().setDepth(5);
  }

  private buildCannon(): void {
    const { x, y } = this.level.cannon;
    this.add
      .image(x, y, "glow")
      .setScale(3.4)
      .setTint(this.accent)
      .setAlpha(0.22)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(13);
    this.add.image(x, y, "cannon-base").setDepth(14);
    this.ring = this.add
      .image(x, y, "cannon-ring")
      .setTint(this.accent)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(15);
    this.barrel = this.add.image(x, y, "cannon-barrel").setDepth(16);
    const orb = (scale: number) =>
      [
        this.add.image(x, y, "orb-0", 0).setScale(scale).setDepth(17),
        this.add.image(x, y, "orb-shade").setScale(scale).setDepth(18),
      ] as [Phaser.GameObjects.Image, Phaser.GameObjects.Image];
    this.loaded = orb(ORB_SCALE);
    this.spare = orb(ORB_SCALE * 0.52);
  }

  private buildEffects(): void {
    this.bursts = ORBS.map((orb) =>
      this.add
        .particles(0, 0, "spark", {
          speed: { min: 90, max: 420 },
          lifespan: { min: 320, max: 760 },
          scale: { start: 1.25, end: 0 },
          alpha: { start: 1, end: 0 },
          gravityY: 260,
          tint: orb.tint,
          blendMode: Phaser.BlendModes.ADD,
          emitting: false,
        })
        .setDepth(20),
    );
    this.trail = this.add
      .particles(0, 0, "spark", {
        speed: { min: 0, max: 40 },
        lifespan: 260,
        scale: { start: 1.5, end: 0 },
        alpha: { start: 0.7, end: 0 },
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(12);
  }

  private buildHud(): void {
    const level = this.level;
    const bar = this.add.graphics().setDepth(30);
    bar.fillStyle(0x03040c, 0.5);
    bar.fillRect(0, 0, WIDTH, HUD);
    bar.fillStyle(this.accent, 0.25);
    bar.fillRect(0, HUD - 2, WIDTH, 2);
    button(this, 62, HUD / 2, "II", () => this.togglePause(), {
      width: 70,
      height: 54,
      size: 26,
    }).setDepth(31);
    this.add
      .text(120, HUD / 2, `${level.id}. ${level.name}`, {
        fontFamily: FONT,
        fontSize: "32px",
        fontStyle: "700",
        color: "#ffffff",
      })
      .setOrigin(0, 0.5)
      .setDepth(31);
    this.progressBar = this.add.graphics().setDepth(31);
    this.effectText = label(this, WIDTH / 2, HUD + 30, "", 26, "#ffffff", "700")
      .setDepth(31)
      .setAlpha(0.9);
    this.scoreText = this.add
      .text(WIDTH - 40, HUD / 2, "0", {
        fontFamily: FONT,
        fontSize: "40px",
        fontStyle: "800",
        color: level.theme.accent,
      })
      .setOrigin(1, 0.5)
      .setDepth(31);
  }

  private bindInput(): void {
    const { audio } = services(this);
    const cannon = this.level.cannon;
    const onCannon = (p: Phaser.Input.Pointer) =>
      Math.hypot(p.worldX - cannon.x, p.worldY - cannon.y) < 84;
    const aimAt = (p: Phaser.Input.Pointer) => {
      this.aim = Math.atan2(p.worldY - cannon.y, p.worldX - cannon.x);
    };
    this.input.mouse?.disableContextMenu();
    this.input.on(
      "pointermove",
      (p: Phaser.Input.Pointer) => this.state === "playing" && aimAt(p),
    );
    this.input.on(
      "pointerdown",
      (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
        audio.unlock();
        this.touchArmed = false;
        if (over.length || this.state !== "playing") return;
        if (p.rightButtonDown() || onCannon(p)) {
          this.swap();
          return;
        }
        aimAt(p);
        if (p.wasTouch) this.touchArmed = true;
        else this.shoot();
      },
    );
    this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
      if (!this.touchArmed) return;
      this.touchArmed = false;
      aimAt(p);
      this.shoot();
    });
    const keyboard = this.input.keyboard;
    keyboard?.on("keydown-SPACE", (event: KeyboardEvent) => {
      if (!isTyping(event)) this.swap();
    });
    for (const key of ["ESC", "P"]) {
      keyboard?.on(`keydown-${key}`, (event: KeyboardEvent) => {
        if (!isTyping(event)) this.togglePause();
      });
    }
  }

  // ------------------------------------------------------------------ rules

  /** A colour that is still on the tracks, so every shot can match. */
  private pickColor(): number {
    const present = this.presentColors();
    if (present.length === 0) {
      return Math.floor(Math.random() * this.level.colors);
    }
    return present[Math.floor(Math.random() * present.length)];
  }

  private presentColors(): number[] {
    const found = new Set<number>();
    for (const chain of this.chains) {
      for (const ball of chain.balls) found.add(ball.color);
    }
    return [...found];
  }

  private progressOf(index: number): number {
    const path = this.paths[index];
    const head = this.chains[index].head;
    return Math.max(0, (head - path.enter) / (path.length - path.enter));
  }

  private speedOf(index: number): number {
    const path = this.paths[index];
    const chain = this.chains[index];
    const lead = chain.rearLead;
    if (this.reverseLeft > 0) {
      return lead > path.enter + DIAMETER * 3 ? -this.level.speed * 3.4 : 0;
    }
    let speed = this.level.speed * (this.slowLeft > 0 ? 0.35 : 1);
    // The chain rushes onto the track once; later it only hurries a little
    // while the track is nearly empty, so clearing the head is not punished.
    const settle = path.enter + (path.length - path.enter) * 0.22;
    if (lead >= settle) this.arrived[index] = true;
    else {
      const k = 1 - Math.max(0, lead - path.enter) / (settle - path.enter);
      const rush = this.arrived[index] ? 1 + k : 1 + 11 * k * k;
      speed = Math.max(speed, this.level.speed * rush);
    }
    if (this.progressOf(index) > 0.85) speed *= 0.8;
    return speed;
  }

  private shoot(): void {
    if (this.state !== "playing" || this.reload > 0) return;
    const { x, y } = this.level.cannon;
    const cos = Math.cos(this.aim);
    const sin = Math.sin(this.aim);
    const color = this.current;
    this.shots.push({
      x: x + cos * MUZZLE,
      y: y + sin * MUZZLE,
      vx: cos * SHOT_SPEED,
      vy: sin * SHOT_SPEED,
      color,
      spin: 0,
      base: this.add
        .image(x, y, `orb-${color}`, 0)
        .setScale(ORB_SCALE)
        .setRotation(this.aim)
        .setDepth(12),
      shade: this.add.image(x, y, "orb-shade").setScale(ORB_SCALE).setDepth(12),
    });
    this.current = this.next;
    this.next = this.pickColor();
    this.reload = RELOAD;
    this.recoil = 16;
    services(this).audio.shoot();
    this.flash(x + cos * (MUZZLE + 20), y + sin * (MUZZLE + 20), color, 1.1);
  }

  private swap(): void {
    if (this.state !== "playing" || this.current === this.next) return;
    [this.current, this.next] = [this.next, this.current];
    services(this).audio.swap();
    this.tweens.add({
      targets: this.loaded,
      scale: { from: ORB_SCALE * 0.6, to: ORB_SCALE },
      duration: 160,
      ease: "Back.easeOut",
    });
  }

  private positionOf(ball: Ball, index: number): Point {
    const view = this.views.get(ball.id);
    if (view) return { x: view.x, y: view.y };
    const p = pointAt(this.paths[index], ball.d, scratch);
    return { x: p.x, y: p.y };
  }

  private stepShots(dt: number): void {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      const steps = Math.ceil((SHOT_SPEED * dt) / 12);
      let hit = false;
      for (let n = 0; n < steps && !hit; n++) {
        shot.x += (shot.vx * dt) / steps;
        shot.y += (shot.vy * dt) / steps;
        hit = this.collide(shot);
      }
      const gone =
        shot.x < -80 ||
        shot.x > WIDTH + 80 ||
        shot.y < -80 ||
        shot.y > HEIGHT + 80;
      if (hit || gone) {
        shot.base.destroy();
        shot.shade.destroy();
        this.shots.splice(i, 1);
        continue;
      }
      shot.spin += dt * 2.4;
      shot.base
        .setPosition(shot.x, shot.y)
        .setFrame(Math.floor((shot.spin % 1) * ORB_FRAMES));
      shot.shade.setPosition(shot.x, shot.y);
      this.trail.emitParticleAt(shot.x, shot.y, 1);
    }
  }

  /** Puts the shot into the chain it touches; true when it landed. */
  private collide(shot: Shot): boolean {
    for (let c = 0; c < this.chains.length; c++) {
      const chain = this.chains[c];
      const path = this.paths[c];
      for (let i = 0; i < chain.balls.length; i++) {
        const ball = chain.balls[i];
        if (ball.s < path.enter - DIAMETER / 2) continue;
        const p = pointAt(path, ball.s, scratch);
        if (Math.hypot(p.x - shot.x, p.y - shot.y) > DIAMETER * 0.9) continue;
        const front = pointAt(path, ball.s + DIAMETER / 2, scratch);
        const toFront = Math.hypot(front.x - shot.x, front.y - shot.y);
        const back = pointAt(path, ball.s - DIAMETER / 2, scratch);
        const toBack = Math.hypot(back.x - shot.x, back.y - shot.y);
        const added = chain.insert(i, toFront < toBack, shot.color);
        const slot = pointAt(path, added.s, scratch);
        added.ox = shot.x - slot.x;
        added.oy = shot.y - slot.y;
        services(this).audio.knock();
        this.bursts[shot.color].explode(5, shot.x, shot.y);
        return true;
      }
    }
    return false;
  }

  private handlePop(pop: Pop, index: number): void {
    const { audio } = services(this);
    const points = popScore(pop.balls.length, pop.combo);
    this.score += points;
    let cx = 0;
    let cy = 0;
    const triggered: { power: Power; at: Point; color: number }[] = [];
    for (const ball of pop.balls) {
      const at = this.positionOf(ball, index);
      cx += at.x;
      cy += at.y;
      this.bursts[ball.color].explode(9, at.x, at.y);
      this.flash(at.x, at.y, ball.color, 1.5);
      if (ball.power)
        triggered.push({ power: ball.power, at, color: ball.color });
    }
    cx /= pop.balls.length;
    cy /= pop.balls.length;
    if (pop.cause !== "blast") audio.match(pop.balls.length, pop.combo);
    this.floatText(cx, cy - 10, `+${points}`, 40, "#ffffff");
    if (pop.combo > 0) {
      this.floatText(
        cx,
        cy - 62,
        `Комбо ×${pop.combo + 1}`,
        46 + Math.min(pop.combo, 4) * 6,
        this.level.theme.accent,
      );
      this.cameras.main.shake(140, 0.0025 + 0.0012 * Math.min(pop.combo, 4));
      this.shockwave(cx, cy, this.accent, 1.6);
    }
    for (const item of triggered) {
      this.trigger(item.power, item.at, item.color, pop.combo);
    }
  }

  private trigger(power: Power, at: Point, color: number, combo: number): void {
    const { audio } = services(this);
    this.floatText(at.x, at.y - 110, POWER_NAMES[power], 44, "#fff3b0");
    if (power === "slow") {
      this.slowLeft = 9;
      audio.slow();
      this.shockwave(at.x, at.y, 0x8fd8ff, 3);
      return;
    }
    if (power === "reverse") {
      this.reverseLeft = 1.8;
      audio.reverse();
      this.shockwave(at.x, at.y, 0xc9a2ff, 3);
      return;
    }
    if (power === "bomb") {
      audio.bomb();
      this.cameras.main.shake(320, 0.009);
      this.shockwave(at.x, at.y, 0xffc46b, 4.2);
      this.flash(at.x, at.y, 1, 7);
    } else {
      audio.storm();
      this.cameras.main.flash(180, 255, 255, 255);
    }
    this.chains.forEach((chain, index) => {
      const path = this.paths[index];
      const removed = chain.removeWhere((ball) => {
        if (ball.s < path.enter) return false;
        if (power === "storm") return ball.color === color;
        const p = pointAt(path, ball.s, scratch);
        return Math.hypot(p.x - at.x, p.y - at.y) < BLAST_RADIUS;
      }, combo);
      if (removed.length === 0) return;
      if (power === "storm") {
        for (const ball of removed) {
          this.bolt(at, this.positionOf(ball, index), ORBS[color].tint);
        }
      }
      this.handlePop({ balls: removed, combo, cause: "blast" }, index);
    });
  }

  private grantPower(): void {
    const candidates: Ball[] = [];
    this.chains.forEach((chain, index) => {
      const path = this.paths[index];
      for (const ball of chain.balls) {
        if (!ball.power && ball.s > path.enter + DIAMETER * 2) {
          candidates.push(ball);
        }
      }
    });
    if (candidates.length < 6) return;
    const ball = candidates[Math.floor(Math.random() * candidates.length)];
    ball.power = POWERS[Math.floor(Math.random() * POWERS.length)];
    ball.powerLeft = 15;
    services(this).audio.sparkle();
  }

  // ---------------------------------------------------------------- effects

  private flash(x: number, y: number, color: number, size: number): void {
    const glow = this.add
      .image(x, y, "glow")
      .setTint(ORBS[color].tint)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(size * 0.5)
      .setDepth(20);
    this.tweens.add({
      targets: glow,
      scale: size * 1.3,
      alpha: 0,
      duration: 380,
      ease: "Cubic.easeOut",
      onComplete: () => glow.destroy(),
    });
  }

  private shockwave(x: number, y: number, tint: number, size: number): void {
    const ring = this.add
      .image(x, y, "ring")
      .setTint(tint)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.2)
      .setDepth(20);
    this.tweens.add({
      targets: ring,
      scale: size,
      alpha: 0,
      duration: 620,
      ease: "Cubic.easeOut",
      onComplete: () => ring.destroy(),
    });
  }

  private bolt(from: Point, to: Point, tint: number): void {
    const line = this.add
      .graphics()
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(20);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    for (const [width, color, alpha] of [
      [9, tint, 0.45],
      [3, 0xffffff, 0.95],
    ]) {
      line.lineStyle(width, color, alpha);
      line.beginPath();
      line.moveTo(from.x, from.y);
      const joints = Math.max(2, Math.floor(length / 70));
      for (let i = 1; i < joints; i++) {
        const k = i / joints;
        const jitter = (Math.random() - 0.5) * 46;
        line.lineTo(
          from.x + dx * k - (dy / length) * jitter,
          from.y + dy * k + (dx / length) * jitter,
        );
      }
      line.lineTo(to.x, to.y);
      line.strokePath();
    }
    this.tweens.add({
      targets: line,
      alpha: 0,
      duration: 420,
      onComplete: () => line.destroy(),
    });
  }

  private floatText(
    x: number,
    y: number,
    text: string,
    size: number,
    color: string,
  ): void {
    const item = label(
      this,
      Phaser.Math.Clamp(x, 140, WIDTH - 140),
      Math.max(HUD + 40, y),
      text,
      size,
      color,
      "800",
    )
      .setStroke("#05060f", 8)
      .setDepth(22)
      .setScale(0.5);
    this.tweens.add({
      targets: item,
      scale: 1,
      duration: 180,
      ease: "Back.easeOut",
    });
    this.tweens.add({
      targets: item,
      y: item.y - 70,
      alpha: 0,
      delay: 380,
      duration: 620,
      ease: "Cubic.easeIn",
      onComplete: () => item.destroy(),
    });
  }

  // ------------------------------------------------------------------- loop

  update(_time: number, delta: number): void {
    const dt = Math.min(delta, 50) / 1000;
    if (this.state === "playing") this.stepGame(dt);
    else if (this.state === "lost") this.stepDrain(dt);
    else if (this.state === "won") this.stepShots(dt);
    this.syncOrbs();
    this.syncCannon(dt);
    this.syncHud(dt);
  }

  private stepGame(dt: number): void {
    const { audio } = services(this);
    this.reload = Math.max(0, this.reload - dt);
    this.slowLeft = Math.max(0, this.slowLeft - dt);
    this.reverseLeft = Math.max(0, this.reverseLeft - dt);

    for (let i = 0; i < this.chains.length; i++) {
      const events: ChainEvents = { pops: [], snaps: [] };
      this.chains[i].step(dt, this.speedOf(i), events);
      for (const pop of events.pops) this.handlePop(pop, i);
      if (events.snaps.length) audio.clack();
    }
    this.stepShots(dt);

    const present = this.presentColors();
    if (present.length) {
      if (!present.includes(this.current)) this.current = this.pickColor();
      if (!present.includes(this.next)) this.next = this.pickColor();
    }

    let nearest = 0;
    for (let i = 0; i < this.chains.length; i++) {
      nearest = Math.max(nearest, this.progressOf(i));
    }
    this.furthest = Math.max(this.furthest, nearest);
    if (nearest > 0.78) {
      this.beatIn -= dt;
      if (this.beatIn <= 0) {
        audio.heartbeat();
        this.beatIn = 0.95 - (nearest - 0.78) * 2.2;
      }
    }
    const pulse = 0.5 + 0.5 * Math.sin(this.time.now / 160);
    this.danger.setAlpha(
      nearest > 0.78 ? ((nearest - 0.78) / 0.22) * (0.05 + 0.07 * pulse) : 0,
    );

    this.powerIn -= dt;
    if (this.powerIn <= 0) {
      this.grantPower();
      this.powerIn = 9 + Math.random() * 7;
    }

    if (this.chains.some((chain) => chain.reachedEnd)) this.lose();
    else if (this.chains.every((chain) => chain.done)) this.win();
  }

  private stepDrain(dt: number): void {
    this.stepShots(dt);
    this.drainSpeed += 3200 * dt;
    let left = 0;
    this.chains.forEach((chain, index) => {
      for (const ball of chain.drain(dt, this.drainSpeed)) {
        const end = pointAt(
          this.paths[index],
          this.paths[index].length,
          scratch,
        );
        this.bursts[ball.color].explode(3, end.x, end.y);
        if (this.swallowed % 2 === 0) {
          services(this).audio.swallow(this.swallowed / 2);
        }
        this.swallowed++;
      }
      left += chain.balls.length;
    });
    if (left === 0 && this.ended === 0) {
      this.ended = 1;
      this.time.delayedCall(500, () => this.showLost());
    }
  }

  private syncOrbs(): void {
    const seen = this.seen;
    seen.clear();
    const now = this.time.now;
    this.chains.forEach((chain, index) => {
      const path = this.paths[index];
      for (const ball of chain.balls) {
        if (ball.d < path.enter - DIAMETER) continue;
        seen.add(ball.id);
        let view = this.views.get(ball.id);
        if (!view) {
          view = {
            base: this.add.image(0, 0, `orb-${ball.color}`, 0).setDepth(10),
            shade: this.add.image(0, 0, "orb-shade").setDepth(11),
            icon: null,
            halo: null,
            power: null,
            x: 0,
            y: 0,
          };
          this.views.set(ball.id, view);
        }
        const p = pointAt(path, ball.d, scratch);
        const x = (view.x = p.x + ball.ox);
        const y = (view.y = p.y + ball.oy);
        // Orbs shrink as they sink into the hole.
        const sink = Phaser.Math.Clamp((path.length - ball.d) / DIAMETER, 0, 1);
        const scale = ORB_SCALE * (0.35 + 0.65 * sink);
        const frame =
          Math.floor((((ball.d / ROLL) % 1) + 1) * ORB_FRAMES) % ORB_FRAMES;
        view.base
          .setPosition(x, y)
          .setRotation(angleAt(path, ball.d))
          .setFrame(frame)
          .setScale(scale);
        view.shade.setPosition(x, y).setScale(scale);
        if (view.power !== ball.power) this.dressPower(view, ball.power);
        if (view.icon && view.halo) {
          const beat = 0.5 + 0.5 * Math.sin(now / 140 + ball.id);
          // The glyph blinks during its last seconds.
          const fading = ball.powerLeft < 3 && Math.sin(now / 60) > 0;
          view.icon.setPosition(x, y).setAlpha(fading ? 0.35 : 1);
          view.halo
            .setPosition(x, y)
            .setScale(1 + 0.25 * beat)
            .setAlpha(0.35 + 0.3 * beat);
        }
      }
    });
    for (const [id, view] of this.views) {
      if (seen.has(id)) continue;
      view.base.destroy();
      view.shade.destroy();
      view.icon?.destroy();
      view.halo?.destroy();
      this.views.delete(id);
    }
  }

  private dressPower(view: OrbView, power: Power | null): void {
    view.icon?.destroy();
    view.halo?.destroy();
    view.icon = view.halo = null;
    view.power = power;
    if (!power) return;
    view.halo = this.add
      .image(view.x, view.y, "glow")
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(9);
    view.icon = this.add
      .image(view.x, view.y, `power-${power}`)
      .setScale(0.62)
      .setDepth(12);
    this.shockwave(view.x, view.y, 0xffffff, 0.9);
  }

  private syncCannon(dt: number): void {
    const { x, y } = this.level.cannon;
    this.recoil = Math.max(0, this.recoil - dt * 110);
    const cos = Math.cos(this.aim);
    const sin = Math.sin(this.aim);
    this.barrel
      .setRotation(this.aim)
      .setPosition(x - cos * this.recoil, y - sin * this.recoil);
    this.ring.rotation += dt * 0.5;
    // The next orb slides into the cradle while the cannon reloads.
    const ready = 1 - this.reload / RELOAD;
    const out = MUZZLE * (0.35 + 0.65 * ready) - this.recoil;
    const visible = this.state === "playing" || this.state === "paused";
    this.loaded[0]
      .setTexture(`orb-${this.current}`, 0)
      .setRotation(this.aim)
      .setPosition(x + cos * out, y + sin * out)
      .setVisible(visible);
    this.loaded[1]
      .setPosition(x + cos * out, y + sin * out)
      .setVisible(visible);
    const back = -40 - this.recoil;
    this.spare[0]
      .setTexture(`orb-${this.next}`, 0)
      .setRotation(this.aim)
      .setPosition(x + cos * back, y + sin * back)
      .setVisible(visible);
    this.spare[1]
      .setPosition(x + cos * back, y + sin * back)
      .setVisible(visible);

    this.holes.forEach((hole, index) => {
      const near = this.progressOf(index);
      hole.rotation -= dt * (0.9 + near * 5);
      hole.setScale(0.5 + 0.12 * near + 0.03 * Math.sin(this.time.now / 300));
    });

    this.aimLine.clear();
    if (this.state !== "playing") return;
    const reach = this.sight(x, y, cos, sin);
    const tint = ORBS[this.current].tint;
    for (let d = MUZZLE + 44; d < reach; d += 30) {
      const fade = 1 - (d - MUZZLE) / 1500;
      this.aimLine.fillStyle(tint, Math.max(0.08, 0.5 * fade));
      this.aimLine.fillCircle(x + cos * d, y + sin * d, 4);
    }
  }

  /** How far a shot along the aim flies before it meets an orb or leaves. */
  private sight(x: number, y: number, cos: number, sin: number): number {
    for (let d = MUZZLE; d < 2300; d += 14) {
      const px = x + cos * d;
      const py = y + sin * d;
      if (px < 0 || px > WIDTH || py < 0 || py > HEIGHT) return d;
      for (const view of this.views.values()) {
        if (Math.hypot(view.x - px, view.y - py) < DIAMETER * 0.9) return d;
      }
    }
    return 2300;
  }

  private syncHud(dt: number): void {
    if (this.shownScore !== this.score) {
      const gap = this.score - this.shownScore;
      this.shownScore += Math.sign(gap) * Math.max(1, Math.abs(gap) * dt * 8);
      if (Math.abs(this.score - this.shownScore) < 1)
        this.shownScore = this.score;
      this.scoreText.setText(
        Math.round(this.shownScore).toLocaleString("ru-RU"),
      );
    }
    // After a loss the chain drains away; the bar keeps what was cleared.
    if (this.state === "lost") return;
    let left = 0;
    for (const chain of this.chains)
      left += chain.remaining + chain.balls.length;
    const done = Phaser.Math.Clamp(1 - left / this.total, 0, 1);
    const width = 520;
    const x = WIDTH / 2 - width / 2;
    this.progressBar.clear();
    this.progressBar.fillStyle(0xffffff, 0.14);
    this.progressBar.fillRoundedRect(x, HUD / 2 - 8, width, 16, 8);
    if (done > 0.02) {
      this.progressBar.fillStyle(this.accent, 1);
      this.progressBar.fillRoundedRect(x, HUD / 2 - 8, width * done, 16, 8);
    }
    const notes: string[] = [];
    if (this.state === "playing" || this.state === "paused") {
      if (this.slowLeft > 0) {
        notes.push(`Замедление ${Math.ceil(this.slowLeft)}`);
      }
      if (this.reverseLeft > 0) notes.push("Откат");
    }
    this.effectText.setText(notes.join("  ·  "));
  }

  // ------------------------------------------------------------ end & pause

  private togglePause(): void {
    if (this.state === "playing") this.pause();
    else if (this.state === "paused") this.resume();
  }

  private pause(): void {
    this.state = "paused";
    this.showPanel(
      "Пауза",
      [],
      [
        ["Продолжить", () => this.resume(), true],
        ["Начать заново", () => this.restart()],
        ["К уровням", () => this.toMenu()],
      ],
      0,
      true,
    );
  }

  private resume(): void {
    this.closePanel();
    this.state = "playing";
  }

  private restart(): void {
    this.scene.restart({ level: this.level.id });
  }

  private toMenu(): void {
    this.scene.start("menu");
  }

  private lose(): void {
    this.state = "lost";
    this.danger.setAlpha(0.14);
    this.cameras.main.shake(500, 0.006);
    services(this).audio.lose();
  }

  private showLost(): void {
    this.showPanel(
      "Не успели!",
      [
        "Цепочка добралась до портала",
        `Очки: ${this.score.toLocaleString("ru-RU")}`,
      ],
      [
        ["Ещё раз", () => this.restart(), true],
        ["К уровням", () => this.toMenu()],
      ],
    );
  }

  private win(): void {
    this.state = "won";
    this.danger.setAlpha(0);
    const { audio, progress } = services(this);
    const level = this.level;
    const stars = starsFor(this.furthest);
    const bonus = Math.round((1 - Math.min(1, this.furthest)) * 100) * 20;
    this.score += bonus;
    updateProgress(this, recordResult(progress, level.id, this.score, stars));
    audio.win();
    for (let i = 0; i < 14; i++) {
      this.time.delayedCall(i * 120, () => {
        const x = 200 + Math.random() * (WIDTH - 400);
        const y = 180 + Math.random() * (HEIGHT - 400);
        const color = Math.floor(Math.random() * ORBS.length);
        this.bursts[color].explode(26, x, y);
        this.flash(x, y, color, 3);
      });
    }
    const last = level.id === LEVELS.length;
    this.time.delayedCall(1500, () => {
      const best = services(this).progress.best[level.id]?.score ?? this.score;
      this.showPanel(
        last ? "Игра пройдена!" : "Уровень пройден!",
        [
          `Очки: ${this.score.toLocaleString("ru-RU")}  (бонус +${bonus})`,
          `Лучший результат: ${best.toLocaleString("ru-RU")}`,
        ],
        last
          ? [
              ["К уровням", () => this.toMenu(), true],
              ["Сыграть ещё раз", () => this.restart()],
            ]
          : [
              [
                "Дальше",
                () => this.scene.restart({ level: level.id + 1 }),
                true,
              ],
              ["Сыграть ещё раз", () => this.restart()],
              ["К уровням", () => this.toMenu()],
            ],
        stars,
      );
    });
  }

  private closePanel(): void {
    this.overlay?.destroy();
    this.overlay = null;
  }

  private showPanel(
    title: string,
    lines: string[],
    actions: [string, () => void, boolean?][],
    stars = 0,
    withAudio = false,
  ): void {
    this.closePanel();
    const { audio } = services(this);
    const dim = this.add
      .rectangle(WIDTH / 2, HEIGHT / 2, WIDTH, HEIGHT, 0x02030a, 0.66)
      .setInteractive();
    const height =
      190 +
      (stars ? 130 : 0) +
      lines.length * 48 +
      actions.length * 96 +
      (withAudio ? 90 : 0) +
      20;
    const top = HEIGHT / 2 - height / 2;
    const card = this.add.graphics();
    card.fillStyle(0x0c1124, 0.94);
    card.fillRoundedRect(WIDTH / 2 - 420, top, 840, height, 44);
    card.lineStyle(2, this.accent, 0.55);
    card.strokeRoundedRect(WIDTH / 2 - 420, top, 840, height, 44);
    const items: Phaser.GameObjects.GameObject[] = [dim, card];
    let y = top + 90;
    items.push(label(this, WIDTH / 2, y, title, 54, "#ffffff", "800"));
    y += 80;
    if (stars) {
      y += 20;
      for (let i = 0; i < 3; i++) {
        const lit = i < stars;
        const star = this.add
          .image(WIDTH / 2 + (i - 1) * 120, y + (i === 1 ? -12 : 0), "star")
          .setTint(lit ? 0xffd34d : 0x39405c)
          .setScale(lit ? 0 : 1);
        items.push(star);
        if (!lit) continue;
        this.tweens.add({
          targets: star,
          scale: 1.15,
          delay: 250 + i * 260,
          duration: 360,
          ease: "Back.easeOut",
          onStart: () => audio.tick(4 + i * 2),
        });
      }
      y += 110;
    }
    for (const line of lines) {
      items.push(label(this, WIDTH / 2, y, line, 30, "#c9d2ee", "500"));
      y += 48;
    }
    y += 40;
    for (const [text, run, primary] of actions) {
      const item: Button = button(this, WIDTH / 2, y, text, run, {
        width: 440,
        primary,
        accent: this.accent,
      });
      items.push(item);
      y += 96;
    }
    if (withAudio) items.push(...audioToggles(this, WIDTH / 2 - 135, y + 4));
    this.overlay = this.add.container(0, 0, items).setDepth(40);
    this.overlay.setAlpha(0);
    this.tweens.add({ targets: this.overlay, alpha: 1, duration: 220 });
  }
}
