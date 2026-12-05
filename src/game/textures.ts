import Phaser from "phaser";
import { DIAMETER, seeded, type Power } from "./chain";
import type { Level } from "./levels";
import { HEIGHT, WIDTH, type Path } from "./path";

/** Orb colours: the marble is mixed from `dark`, `base` and `light`. */
export const ORBS = [
  { base: "#ff4b5c", dark: "#8f0f26", light: "#ffc2c8", tint: 0xff6b78 },
  { base: "#ffb62e", dark: "#a85a00", light: "#fff0c2", tint: 0xffc85a },
  { base: "#35d67e", dark: "#0a6b3a", light: "#c9fbe0", tint: 0x5fe69a },
  { base: "#3a9dff", dark: "#0d3fa3", light: "#cfe6ff", tint: 0x6ab6ff },
  { base: "#b56bff", dark: "#4f1aa3", light: "#eedcff", tint: 0xc890ff },
  { base: "#e9eefc", dark: "#69759c", light: "#ffffff", tint: 0xf2f5ff },
];

/** Frames of one full revolution of a rolling orb. */
export const ORB_FRAMES = 32;
const ORB_SIZE = 80;
export const ORB_SCALE = DIAMETER / ORB_SIZE;

export const FONT =
  '"SF Pro Rounded", ui-rounded, "Nunito", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

/** Creates a canvas texture once; later calls with the same key are free. */
function canvasTexture(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: Draw,
): Phaser.Textures.CanvasTexture | null {
  if (scene.textures.exists(key)) return null;
  const texture = scene.textures.createCanvas(key, w, h);
  if (!texture) return null;
  draw(texture.getContext(), w, h);
  texture.refresh();
  return texture;
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function tintOf(hex: string): number {
  return parseInt(hex.slice(1), 16);
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = rgb(hex);
  return `rgba(${r},${g},${b},${alpha})`;
}

/**
 * A marble sphere drawn pixel by pixel at 32 angles of a roll about the axis
 * across its direction of travel. Lighting lives in a separate overlay, so
 * the sprite can turn with the track without the highlight turning too.
 */
function drawOrbSheet(ctx: CanvasRenderingContext2D, index: number): void {
  const { base, dark, light } = ORBS[index];
  const [dr, dg, db] = rgb(dark);
  const [br, bg, bb] = rgb(base);
  const [lr, lg, lb] = rgb(light);
  const cols = 8;
  const image = ctx.createImageData(ORB_SIZE * cols, ORB_SIZE * 4);
  const data = image.data;
  const seed = index * 1.7;
  for (let frame = 0; frame < ORB_FRAMES; frame++) {
    const phi = (frame / ORB_FRAMES) * Math.PI * 2;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const fx = (frame % cols) * ORB_SIZE;
    const fy = Math.floor(frame / cols) * ORB_SIZE;
    for (let py = 0; py < ORB_SIZE; py++) {
      for (let px = 0; px < ORB_SIZE; px++) {
        const u = ((px + 0.5) / ORB_SIZE) * 2 - 1;
        const v = ((py + 0.5) / ORB_SIZE) * 2 - 1;
        const r2 = u * u + v * v;
        if (r2 >= 1) continue;
        const z = Math.sqrt(1 - r2);
        const ox = u * c - z * s;
        const oz = u * s + z * c;
        const swirl =
          5.2 * ox + 2.4 * Math.sin(3.1 * v + 1.9 * oz + seed) + 1.4 * oz;
        const t = 0.5 + 0.5 * Math.sin(swirl + seed);
        let r: number;
        let g: number;
        let b: number;
        if (t < 0.62) {
          const k = t / 0.62;
          r = dr + (br - dr) * k;
          g = dg + (bg - dg) * k;
          b = db + (bb - db) * k;
        } else {
          const k = Math.pow((t - 0.62) / 0.38, 1.6);
          r = br + (lr - br) * k;
          g = bg + (lg - bg) * k;
          b = bb + (lb - bb) * k;
        }
        const depth = 0.82 + 0.26 * z;
        const at = ((fy + py) * ORB_SIZE * cols + fx + px) * 4;
        data[at] = Math.min(255, r * depth);
        data[at + 1] = Math.min(255, g * depth);
        data[at + 2] = Math.min(255, b * depth);
        data[at + 3] = 255 * Math.min(1, (1 - Math.sqrt(r2)) * ORB_SIZE * 0.5);
      }
    }
  }
  ctx.putImageData(image, 0, 0);
}

/** Shadow towards the lower right and a highlight at the upper left. */
function drawOrbShade(ctx: CanvasRenderingContext2D): void {
  const image = ctx.createImageData(ORB_SIZE, ORB_SIZE);
  const data = image.data;
  const lx = -0.42;
  const ly = -0.58;
  const lz = 0.7;
  for (let py = 0; py < ORB_SIZE; py++) {
    for (let px = 0; px < ORB_SIZE; px++) {
      const u = ((px + 0.5) / ORB_SIZE) * 2 - 1;
      const v = ((py + 0.5) / ORB_SIZE) * 2 - 1;
      const r2 = u * u + v * v;
      if (r2 >= 1) continue;
      const z = Math.sqrt(1 - r2);
      const diffuse = Math.max(0, u * lx + v * ly + z * lz);
      const shadow = 0.66 * Math.pow(1 - diffuse, 1.5);
      // Half-vector of the light and the viewer.
      const hz = lz + 1;
      const hl = Math.hypot(lx, ly, hz);
      const spec = Math.pow(Math.max(0, (u * lx + v * ly + z * hz) / hl), 46);
      const rim = 0.2 * Math.pow(1 - z, 3) * Math.max(0, u * 0.6 + v * 0.8);
      const white = Math.min(1, spec * 0.95 + rim);
      const alpha = white + shadow * (1 - white);
      const at = (py * ORB_SIZE + px) * 4;
      const value = alpha > 0 ? (255 * white) / alpha : 0;
      data[at] = data[at + 1] = data[at + 2] = value;
      data[at + 3] =
        255 * alpha * Math.min(1, (1 - Math.sqrt(r2)) * ORB_SIZE * 0.5);
    }
  }
  ctx.putImageData(image, 0, 0);
}

function star(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  points: number,
  outer: number,
  inner: number,
): void {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / points - Math.PI / 2;
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  ctx.closePath();
}

const POWER_GLYPHS: Record<Power, Draw> = {
  bomb: (ctx) => {
    star(ctx, 32, 32, 8, 25, 11);
    ctx.fill();
  },
  slow: (ctx) => {
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI * i) / 3;
      ctx.beginPath();
      ctx.moveTo(32 - Math.cos(a) * 23, 32 - Math.sin(a) * 23);
      ctx.lineTo(32 + Math.cos(a) * 23, 32 + Math.sin(a) * 23);
      ctx.stroke();
    }
  },
  reverse: (ctx) => {
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const x of [22, 40]) {
      ctx.beginPath();
      ctx.moveTo(x + 10, 14);
      ctx.lineTo(x - 8, 32);
      ctx.lineTo(x + 10, 50);
      ctx.stroke();
    }
  },
  storm: (ctx) => {
    ctx.beginPath();
    ctx.moveTo(38, 4);
    ctx.lineTo(14, 36);
    ctx.lineTo(29, 36);
    ctx.lineTo(24, 60);
    ctx.lineTo(50, 26);
    ctx.lineTo(34, 26);
    ctx.closePath();
    ctx.fill();
  },
};

/** Textures shared by every scene; cheap enough to build at start-up. */
export function makeSharedTextures(scene: Phaser.Scene): void {
  ORBS.forEach((_, index) => {
    const texture = canvasTexture(
      scene,
      `orb-${index}`,
      ORB_SIZE * 8,
      ORB_SIZE * 4,
      (ctx) => drawOrbSheet(ctx, index),
    );
    if (!texture) return;
    for (let frame = 0; frame < ORB_FRAMES; frame++) {
      texture.add(
        frame,
        0,
        (frame % 8) * ORB_SIZE,
        Math.floor(frame / 8) * ORB_SIZE,
        ORB_SIZE,
        ORB_SIZE,
      );
    }
  });
  canvasTexture(scene, "orb-shade", ORB_SIZE, ORB_SIZE, drawOrbShade);

  canvasTexture(scene, "glow", 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.22, "rgba(255,255,255,0.55)");
    g.addColorStop(0.55, "rgba(255,255,255,0.14)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  canvasTexture(scene, "spark", 24, 24, (ctx) => {
    const g = ctx.createRadialGradient(12, 12, 0, 12, 12, 12);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.4, "rgba(255,255,255,0.7)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 24, 24);
  });
  canvasTexture(scene, "flare", 64, 64, (ctx) => {
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 6;
    star(ctx, 32, 32, 4, 28, 4);
    ctx.fill();
  });
  canvasTexture(scene, "ring", 256, 256, (ctx) => {
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 10;
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(128, 128, 100, 0, Math.PI * 2);
    ctx.stroke();
  });
  canvasTexture(scene, "star", 96, 96, (ctx) => {
    ctx.fillStyle = "#fff";
    ctx.lineJoin = "round";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#fff";
    star(ctx, 48, 51, 5, 38, 17);
    ctx.fill();
    ctx.stroke();
  });
  for (const [power, draw] of Object.entries(POWER_GLYPHS)) {
    canvasTexture(scene, `power-${power}`, 64, 64, (ctx, w, h) => {
      ctx.shadowColor = "rgba(0,0,0,0.85)";
      ctx.shadowBlur = 7;
      ctx.fillStyle = "#fff";
      ctx.strokeStyle = "#fff";
      draw(ctx, w, h);
      // A second pass keeps the glyph solid over the soft shadow.
      ctx.shadowBlur = 0;
      draw(ctx, w, h);
    });
  }
  makeCannonTextures(scene);
  makeHoleTextures(scene);
}

function makeCannonTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, "cannon-base", 240, 240, (ctx) => {
    ctx.translate(120, 120);
    ctx.shadowColor = "rgba(0,0,0,0.6)";
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 8;
    const body = ctx.createRadialGradient(-24, -34, 8, 0, 0, 92);
    body.addColorStop(0, "#56648f");
    body.addColorStop(0.55, "#26304f");
    body.addColorStop(1, "#0e1326");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(0, 0, 88, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.stroke();
    ctx.strokeStyle = "rgba(0,0,0,0.45)";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(0, 0, 70, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (Math.PI * 2 * i) / 12;
      ctx.fillStyle = "rgba(255,255,255,0.28)";
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 80, Math.sin(a) * 80, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  // White, so each level tints it with its accent colour.
  canvasTexture(scene, "cannon-ring", 240, 240, (ctx) => {
    ctx.translate(120, 120);
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 4;
    ctx.shadowColor = "#fff";
    ctx.shadowBlur = 14;
    for (let i = 0; i < 3; i++) {
      const a = (Math.PI * 2 * i) / 3;
      ctx.beginPath();
      ctx.arc(0, 0, 70, a + 0.18, a + (Math.PI * 2) / 3 - 0.18);
      ctx.stroke();
    }
  });
  canvasTexture(scene, "cannon-barrel", 240, 240, (ctx) => {
    ctx.translate(120, 120);
    ctx.shadowColor = "rgba(0,0,0,0.55)";
    ctx.shadowBlur = 12;
    const metal = ctx.createLinearGradient(0, -44, 0, 44);
    metal.addColorStop(0, "#9aa8d0");
    metal.addColorStop(0.3, "#5a6791");
    metal.addColorStop(0.7, "#2c3557");
    metal.addColorStop(1, "#171d36");
    ctx.fillStyle = metal;
    ctx.beginPath();
    ctx.moveTo(-70, -22);
    ctx.quadraticCurveTo(-30, -46, 30, -44);
    ctx.lineTo(92, -40);
    ctx.quadraticCurveTo(112, -38, 112, -22);
    ctx.lineTo(112, 22);
    ctx.quadraticCurveTo(112, 38, 92, 40);
    ctx.lineTo(30, 44);
    ctx.quadraticCurveTo(-30, 46, -70, 22);
    ctx.quadraticCurveTo(-80, 0, -70, -22);
    ctx.closePath();
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Cradle of the loaded orb and the socket of the next one.
    for (const [x, r] of [
      [66, 35],
      [-40, 19],
    ]) {
      const pit = ctx.createRadialGradient(x, 0, r * 0.2, x, 0, r);
      pit.addColorStop(0, "#05070f");
      pit.addColorStop(1, "#12172b");
      ctx.fillStyle = pit;
      ctx.beginPath();
      ctx.arc(x, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.3)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(255,255,255,0.5)";
    for (const y of [-30, 30]) {
      ctx.beginPath();
      ctx.arc(10, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function makeHoleTextures(scene: Phaser.Scene): void {
  canvasTexture(scene, "hole-swirl", 256, 256, (ctx) => {
    ctx.translate(128, 128);
    ctx.lineCap = "round";
    for (let arm = 0; arm < 5; arm++) {
      const start = (Math.PI * 2 * arm) / 5;
      for (let i = 0; i < 40; i++) {
        const t = i / 40;
        const r = 26 + t * 92;
        const a = start + t * 2.6;
        const next = start + ((i + 1) / 40) * 2.6;
        const nr = 26 + ((i + 1) / 40) * 92;
        ctx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - t)})`;
        ctx.lineWidth = 9 * (1 - t) + 1.5;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        ctx.lineTo(Math.cos(next) * nr, Math.sin(next) * nr);
        ctx.stroke();
      }
    }
  });
  canvasTexture(scene, "hole-core", 160, 160, (ctx) => {
    const g = ctx.createRadialGradient(80, 80, 0, 80, 80, 80);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(0.6, "rgba(0,0,0,0.96)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 160, 160);
  });
}

/** A starry sky with nebula clouds in the level's colours, at half size. */
export function makeBackground(scene: Phaser.Scene, level: Level): string {
  const key = `sky-${level.id}`;
  const w = WIDTH / 2;
  const h = HEIGHT / 2;
  canvasTexture(scene, key, w, h, (ctx) => {
    const random = seeded(level.id * 977);
    const sky = ctx.createLinearGradient(0, 0, w * 0.3, h);
    sky.addColorStop(0, level.theme.top);
    sky.addColorStop(1, level.theme.bottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < 26; i++) {
      const color = level.theme.nebula[i % level.theme.nebula.length];
      const x = random() * w;
      const y = random() * h;
      const r = 90 + random() * 260;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, rgba(color, 0.05 + random() * 0.1));
      g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let i = 0; i < 520; i++) {
      const size = random() < 0.9 ? 0.6 : 1.1;
      ctx.fillStyle = `rgba(255,255,255,${0.15 + random() * 0.55})`;
      ctx.beginPath();
      ctx.arc(random() * w, random() * h, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";
    const shade = ctx.createRadialGradient(
      w / 2,
      h / 2,
      h * 0.35,
      w / 2,
      h / 2,
      w * 0.72,
    );
    shade.addColorStop(0, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(0,0,0,0.6)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, w, h);
  });
  return key;
}

/** The glowing groove the orbs roll in, with the socket of the end hole. */
export function makeTrack(
  scene: Phaser.Scene,
  level: Level,
  paths: Path[],
): string {
  const key = `track-${level.id}`;
  canvasTexture(scene, key, WIDTH, HEIGHT, (ctx) => {
    const accent = level.theme.accent;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const trace = (path: Path) => {
      ctx.beginPath();
      ctx.moveTo(path.xs[0], path.ys[0]);
      for (let i = 2; i < path.xs.length; i += 2) {
        ctx.lineTo(path.xs[i], path.ys[i]);
      }
      const last = path.xs.length - 1;
      ctx.lineTo(path.xs[last], path.ys[last]);
    };
    for (const path of paths) {
      trace(path);
      ctx.shadowColor = rgba(accent, 0.9);
      ctx.shadowBlur = 28;
      ctx.strokeStyle = rgba(accent, 0.55);
      ctx.lineWidth = DIAMETER + 14;
      ctx.stroke();
    }
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    for (const path of paths) {
      trace(path);
      ctx.strokeStyle = "rgba(4,6,16,0.9)";
      ctx.lineWidth = DIAMETER + 8;
      ctx.stroke();
      ctx.strokeStyle = rgba(accent, 0.07);
      ctx.lineWidth = DIAMETER - 14;
      ctx.stroke();
      ctx.setLineDash([2, 22]);
      ctx.strokeStyle = rgba(accent, 0.3);
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const path of paths) {
      const last = path.xs.length - 1;
      const x = path.xs[last];
      const y = path.ys[last];
      ctx.shadowColor = rgba(accent, 1);
      ctx.shadowBlur = 36;
      ctx.fillStyle = "#02030a";
      ctx.strokeStyle = rgba(accent, 0.9);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
  });
  return key;
}
