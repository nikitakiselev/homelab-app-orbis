import Phaser from "phaser";
import type { GameAudio } from "./audio";
import type { Progress } from "./progress";
import { FONT } from "./textures";

/** Services the scenes share; stored in the game registry. */
export type Services = {
  audio: GameAudio;
  progress: Progress;
  saveProgress(progress: Progress): void;
};

export function services(scene: Phaser.Scene): Services {
  return scene.registry.get("services") as Services;
}

export function updateProgress(scene: Phaser.Scene, next: Progress): void {
  const state = services(scene);
  state.progress = next;
  state.saveProgress(next);
}

export function label(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  size: number,
  color = "#ffffff",
  weight = "600",
): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, text, {
      fontFamily: FONT,
      fontSize: `${size}px`,
      fontStyle: weight,
      color,
    })
    .setOrigin(0.5);
}

export type ButtonOptions = {
  width?: number;
  height?: number;
  /** A filled button for the main action. */
  primary?: boolean;
  accent?: number;
  size?: number;
};

export type Button = Phaser.GameObjects.Container & {
  setLabel: (text: string) => void;
};

/** A rounded button that grows a little under the pointer. */
export function button(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  onClick: () => void,
  options: ButtonOptions = {},
): Button {
  const width = options.width ?? 320;
  const height = options.height ?? 78;
  const accent = options.accent ?? 0x7fd8ff;
  const shape = scene.add.graphics();
  const paint = (hover: boolean) => {
    shape.clear();
    if (options.primary) {
      shape.fillStyle(accent, hover ? 1 : 0.92);
      shape.fillRoundedRect(-width / 2, -height / 2, width, height, height / 2);
    } else {
      shape.fillStyle(0xffffff, hover ? 0.16 : 0.08);
      shape.fillRoundedRect(-width / 2, -height / 2, width, height, height / 2);
      shape.lineStyle(2, 0xffffff, hover ? 0.5 : 0.28);
      shape.strokeRoundedRect(
        -width / 2,
        -height / 2,
        width,
        height,
        height / 2,
      );
    }
  };
  paint(false);
  const caption = label(
    scene,
    0,
    0,
    text,
    options.size ?? 30,
    options.primary ? "#0a0f1f" : "#ffffff",
    "700",
  );
  const box = scene.add.container(x, y, [shape, caption]) as Button;
  box.setSize(width, height);
  box.setInteractive({ useHandCursor: true });
  box.on("pointerover", () => {
    paint(true);
    scene.tweens.add({ targets: box, scale: 1.04, duration: 120 });
  });
  box.on("pointerout", () => {
    paint(false);
    scene.tweens.add({ targets: box, scale: 1, duration: 120 });
  });
  box.on("pointerup", () => {
    services(scene).audio.click();
    onClick();
  });
  box.setLabel = (value: string) => caption.setText(value);
  return box;
}

/** Sound and music switches; they write through to saved progress. */
export function audioToggles(
  scene: Phaser.Scene,
  x: number,
  y: number,
  options: ButtonOptions = {},
): Button[] {
  const { audio } = services(scene);
  const names = {
    sound: (on: boolean) => `Звук: ${on ? "вкл" : "выкл"}`,
    music: (on: boolean) => `Музыка: ${on ? "вкл" : "выкл"}`,
  };
  const width = options.width ?? 250;
  return (["sound", "music"] as const).map((kind, i) => {
    const toggle: Button = button(
      scene,
      x + i * (width + 20),
      y,
      names[kind](services(scene).progress[kind]),
      () => {
        const progress = services(scene).progress;
        const next = { ...progress, [kind]: !progress[kind] };
        updateProgress(scene, next);
        if (kind === "sound") audio.setSound(next.sound);
        else audio.setMusic(next.music);
        toggle.setLabel(names[kind](next[kind]));
      },
      { width, height: 60, size: 24, ...options },
    );
    return toggle;
  });
}
