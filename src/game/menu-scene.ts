import Phaser from "phaser";
import { LEVELS, type Level } from "./levels";
import { buildPath, HEIGHT, WIDTH } from "./path";
import {
  FONT,
  makeBackground,
  makeSharedTextures,
  ORB_FRAMES,
  ORB_SCALE,
  ORBS,
  tintOf,
} from "./textures";
import { audioToggles, label, services } from "./ui";

const MENU_SKY: Level = {
  ...LEVELS[0],
  id: 0,
  theme: {
    top: "#070920",
    bottom: "#150c33",
    nebula: ["#2563eb", "#7c3aed", "#0fa3a3", "#db2777"],
    accent: "#8fd8ff",
  },
};

const CARD_W = 316;
const CARD_H = 250;
const GAP = 30;
const ORBIT = { x: WIDTH / 2, y: 190, rx: 620, ry: 74, count: 18 };

type Orbiter = {
  base: Phaser.GameObjects.Image;
  shade: Phaser.GameObjects.Image;
  phase: number;
};

/** Builds the shared textures before the first scene draws anything. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super("boot");
  }

  create(): void {
    makeSharedTextures(this);
    this.scene.start("menu");
  }
}

export class MenuScene extends Phaser.Scene {
  private orbiters: Orbiter[] = [];

  constructor() {
    super("menu");
  }

  create(): void {
    const { audio, progress } = services(this);
    audio.setKey(0);
    this.input.on("pointerdown", () => audio.unlock());
    this.cameras.main.fadeIn(300, 0, 0, 0);

    this.add
      .image(WIDTH / 2, HEIGHT / 2, makeBackground(this, MENU_SKY))
      .setScale(2.04);
    for (let i = 0; i < 60; i++) {
      const twinkle = this.add
        .image(Math.random() * WIDTH, Math.random() * HEIGHT, "flare")
        .setScale(0.1 + Math.random() * 0.3)
        .setAlpha(0.2 + Math.random() * 0.5)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.tweens.add({
        targets: twinkle,
        alpha: 0.05,
        duration: 900 + Math.random() * 2600,
        delay: Math.random() * 2000,
        yoyo: true,
        repeat: -1,
      });
    }

    this.orbiters = [];
    for (let i = 0; i < ORBIT.count; i++) {
      const color = i % ORBS.length;
      this.orbiters.push({
        base: this.add.image(0, 0, `orb-${color}`, 0),
        shade: this.add.image(0, 0, "orb-shade"),
        phase: (i / ORBIT.count) * Math.PI * 2,
      });
    }
    this.add
      .image(ORBIT.x, ORBIT.y, "glow")
      .setScale(9, 3)
      .setTint(0x5b7cff)
      .setAlpha(0.25)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(5);
    this.add
      .text(ORBIT.x, ORBIT.y - 8, "ОРБИС", {
        fontFamily: FONT,
        fontSize: "132px",
        fontStyle: "800",
        color: "#ffffff",
      })
      .setOrigin(0.5)
      .setLetterSpacing(18)
      .setShadow(0, 0, "#7fb4ff", 28, false, true)
      .setDepth(5);
    label(
      this,
      WIDTH / 2,
      318,
      "Соберите три сферы одного цвета, пока цепочка не дошла до портала",
      30,
      "#b9c4e6",
      "500",
    );

    const left = (WIDTH - (CARD_W * 5 + GAP * 4)) / 2 + CARD_W / 2;
    LEVELS.forEach((level, i) => {
      this.card(
        level,
        left + (i % 5) * (CARD_W + GAP),
        505 + Math.floor(i / 5) * (CARD_H + GAP),
        level.id <= progress.unlocked,
        progress.best[level.id]?.stars ?? 0,
      );
    });

    audioToggles(this, WIDTH / 2 - 135, 1018);
    label(
      this,
      WIDTH / 2,
      952,
      "Клик — выстрел   ·   правая кнопка, пробел или клик по пушке — сменить сферу   ·   Esc — пауза",
      24,
      "#8d98bd",
      "500",
    );
  }

  private card(
    level: Level,
    x: number,
    y: number,
    open: boolean,
    stars: number,
  ): void {
    const accent = tintOf(level.theme.accent);
    const shape = this.add.graphics();
    const paint = (hover: boolean) => {
      shape.clear();
      shape.fillStyle(0x0b1022, hover ? 0.95 : 0.78);
      shape.fillRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 30);
      shape.lineStyle(
        hover ? 3 : 2,
        open ? accent : 0x556080,
        open ? (hover ? 1 : 0.55) : 0.35,
      );
      shape.strokeRoundedRect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, 30);
    };
    paint(false);

    // A miniature of the level's tracks.
    const map = this.add.graphics();
    const scale = 0.135;
    map.lineStyle(7, open ? accent : 0x556080, open ? 0.9 : 0.5);
    for (const points of level.tracks()) {
      const path = buildPath(points);
      map.beginPath();
      let started = false;
      for (
        let i = Math.floor(path.enter / path.step);
        i < path.xs.length;
        i += 4
      ) {
        const px = (path.xs[i] - WIDTH / 2) * scale;
        const py = (path.ys[i] - HEIGHT / 2) * scale - 34;
        if (started) map.lineTo(px, py);
        else map.moveTo(px, py);
        started = true;
      }
      map.strokePath();
    }
    map.fillStyle(0xffffff, open ? 1 : 0.5);
    map.fillCircle(
      (level.cannon.x - WIDTH / 2) * scale,
      (level.cannon.y - HEIGHT / 2) * scale - 34,
      7,
    );

    const title = label(
      this,
      0,
      62,
      `${level.id}. ${level.name}`,
      27,
      open ? "#ffffff" : "#7f89a8",
      "700",
    );
    const items: Phaser.GameObjects.GameObject[] = [shape, map, title];
    if (open) {
      for (let i = 0; i < 3; i++) {
        items.push(
          this.add
            .image((i - 1) * 40, 100, "star")
            .setScale(0.36)
            .setTint(i < stars ? 0xffd34d : 0x333a55),
        );
      }
    } else {
      items.push(label(this, 0, 100, "Закрыт", 22, "#6b7594", "600"));
    }
    const card = this.add.container(x, y, items).setSize(CARD_W, CARD_H);
    if (!open) return;
    card.setInteractive({ useHandCursor: true });
    card.on("pointerover", () => {
      paint(true);
      this.tweens.add({ targets: card, scale: 1.05, duration: 140 });
    });
    card.on("pointerout", () => {
      paint(false);
      this.tweens.add({ targets: card, scale: 1, duration: 140 });
    });
    card.on("pointerup", () => {
      const { audio } = services(this);
      audio.unlock();
      audio.click();
      this.scene.start("play", { level: level.id });
    });
  }

  /** Orbs circle the title: those passing in front are larger and on top. */
  update(time: number): void {
    for (const orb of this.orbiters) {
      const a = orb.phase + time / 5200;
      const depth = Math.sin(a);
      const x = ORBIT.x + Math.cos(a) * ORBIT.rx;
      const y = ORBIT.y + depth * ORBIT.ry;
      const scale = ORB_SCALE * (0.72 + 0.28 * depth);
      const frame = Math.floor((((a * 4) / (Math.PI * 2)) % 1) * ORB_FRAMES);
      orb.base
        .setPosition(x, y)
        .setScale(scale)
        .setFrame(((frame % ORB_FRAMES) + ORB_FRAMES) % ORB_FRAMES)
        .setRotation(depth > 0 ? Math.PI : 0)
        .setDepth(depth > 0 ? 6 : 3)
        .setAlpha(0.55 + 0.45 * (0.5 + 0.5 * depth));
      orb.shade
        .setPosition(x, y)
        .setScale(scale)
        .setDepth(depth > 0 ? 7 : 4)
        .setAlpha(0.55 + 0.45 * (0.5 + 0.5 * depth));
    }
  }
}
