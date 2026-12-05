import assert from "node:assert/strict";
import test from "node:test";
import { connectProgress } from "../src/session.ts";

const migrated = { unlocked: 7, best: { 3: { score: 843, stars: 2 } }, sound: false, music: false };
const ORIGIN = "https://webos.example.test";

function framedBrowser() {
  const messages = [];
  const top = { postMessage: (data, origin) => messages.push({ data, origin }) };
  const browser = Object.assign(new EventTarget(), {
    top,
    setInterval,
    clearInterval,
  });
  Object.defineProperty(browser, "localStorage", {
    get() {
      throw new Error("An embedded game must use the WebOS host");
    },
  });
  function receive(data, source = top, origin = ORIGIN) {
    const event = Object.assign(new Event("message"), { data, source, origin });
    browser.dispatchEvent(event);
  }
  return { browser, messages, receive };
}

test("an embedded game loads legacy progress and writes changes through its WebOS host", async () => {
  const { browser, messages, receive } = framedBrowser();
  const sessionPromise = connectProgress(browser);
  assert.deepEqual(messages, [{ data: { type: "orbis:ready" }, origin: "*" }]);
  receive({ type: "orbis:init", progress: null, active: true }, {});
  receive({ type: "orbis:init", progress: JSON.stringify(migrated), active: false });
  const session = await sessionPromise;
  assert.deepEqual(session.progress, migrated);
  const states = [];
  session.onActive((active) => states.push(active));
  receive({ type: "orbis:active", active: true }, {}, ORIGIN);
  receive({ type: "orbis:active", active: true }, browser.top, "https://other.example.test");
  receive({ type: "orbis:active", active: true });
  assert.deepEqual(states, [false, true]);
  session.save({ ...migrated, unlocked: 8 });
  assert.deepEqual(messages.at(-1), {
    data: { type: "orbis:save", progress: JSON.stringify({ ...migrated, unlocked: 8 }) },
    origin: ORIGIN,
  });
  session.close();
  receive({ type: "orbis:active", active: false });
  assert.deepEqual(states, [false, true]);
});

test("an unframed game can save locally without a WebOS host", async () => {
  const saved = new Map([["homelab-orbis", JSON.stringify(migrated)]]);
  const browser = { localStorage: {
    getItem: (key) => saved.get(key) ?? null,
    setItem: (key, value) => saved.set(key, value),
  } };
  browser.top = browser;
  const session = await connectProgress(browser);
  assert.deepEqual(session.progress, migrated);
  session.save({ ...migrated, unlocked: 8 });
  assert.equal(JSON.parse(saved.get("homelab-orbis")).unlocked, 8);
});
