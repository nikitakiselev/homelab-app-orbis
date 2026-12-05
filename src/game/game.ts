import Phaser from "phaser";
import { GameAudio } from "./audio";
import { BootScene, MenuScene } from "./menu-scene";
import { HEIGHT, WIDTH } from "./path";
import { PlayScene } from "./play-scene";
import type { Progress } from "./progress";
import type { Services } from "./ui";

export type GameHandle = {
  /** Stops the loop and the sound while the app is hidden in the dashboard. */
  setActive: (active: boolean) => void;
  destroy: () => void;
};

/** Starts the game inside `parent`, scaled to fit it. */
export function createGame(
  parent: HTMLElement,
  progress: Progress,
  saveProgress: (progress: Progress) => void,
): GameHandle {
  const audio = new GameAudio();
  audio.setSound(progress.sound);
  audio.setMusic(progress.music);
  const services: Services = { audio, progress, saveProgress };
  let active = true;
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: WIDTH,
    height: HEIGHT,
    backgroundColor: "#05060f",
    scale: {
      mode: Phaser.Scale.FIT,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    render: { antialias: true, powerPreference: "high-performance" },
    // Sound is synthesised by GameAudio, not loaded through Phaser.
    audio: { noAudio: true },
    banner: false,
    disableContextMenu: true,
    scene: [BootScene, MenuScene, PlayScene],
    callbacks: {
      preBoot: (instance) => instance.registry.set("services", services),
    },
  });

  const sleep = () => {
    game.events.emit("orbis-hidden");
    game.loop.sleep();
    audio.suspend();
    if (game.input.keyboard) game.input.keyboard.enabled = false;
  };
  game.events.once(Phaser.Core.Events.POST_STEP, () => {
    if (!active) sleep();
  });
  // Phaser resumes its loop when the browser tab is shown again; keep it
  // stopped while another dashboard app is in front.
  game.events.on(Phaser.Core.Events.VISIBLE, () => {
    if (!active) game.loop.sleep();
  });
  game.events.on(Phaser.Core.Events.HIDDEN, () => {
    game.events.emit("orbis-hidden");
  });
  const observer = new ResizeObserver(() => game.scale.refresh());
  observer.observe(parent);

  return {
    setActive(next) {
      if (next === active) return;
      active = next;
      if (!game.isRunning) return;
      if (!next) {
        sleep();
        return;
      }
      game.loop.wake();
      audio.resume();
      if (game.input.keyboard) game.input.keyboard.enabled = true;
      game.scale.refresh();
    },
    destroy() {
      observer.disconnect();
      audio.destroy();
      game.destroy(true);
    },
  };
}
