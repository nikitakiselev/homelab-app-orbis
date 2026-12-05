import { createGame } from "./game/game";
import { connectProgress } from "./session";
import "./style.css";

const host = document.querySelector<HTMLElement>("#orbis");
const status = document.querySelector<HTMLElement>("#status");
if (!host || !status) throw new Error("Не найдена игровая область");

async function startGame(host: HTMLElement, status: HTMLElement) {
  const session = await connectProgress(window);
  try {
    const game = createGame(host, session.progress, session.save);
    session.onActive(game.setActive);
    status.remove();
    window.addEventListener("pagehide", (event) => {
      if (event.persisted) return;
      session.close();
      game.destroy();
    });
  } catch (error) {
    session.close();
    throw error;
  }
}

void startGame(host, status).catch((error: unknown) => {
  status.textContent = error instanceof Error ? error.message : "Не удалось запустить Орбис";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = "Повторить";
  retry.addEventListener("click", () => window.location.reload());
  status.append(retry);
});
