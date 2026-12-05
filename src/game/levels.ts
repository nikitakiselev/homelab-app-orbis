import { spiral, Turtle, WIDTH, type Point } from "./path.ts";

export type Theme = {
  /** Sky gradient, top and bottom. */
  top: string;
  bottom: string;
  /** Colours of the nebula clouds. */
  nebula: string[];
  /** Colour of the track rim, the hole and interface highlights. */
  accent: string;
};

export type Level = {
  id: number;
  name: string;
  cannon: Point;
  /** One or two tracks; each carries its own chain. */
  tracks: () => Point[][];
  colors: number;
  /** Balls per track. */
  count: number;
  /** Chain speed in playfield units per second. */
  speed: number;
  theme: Theme;
};

const CENTER = { x: 960, y: 575 };

function mirror(points: Point[]): Point[] {
  return points.map((p) => ({ x: WIDTH - p.x, y: p.y }));
}

export const LEVELS: Level[] = [
  {
    id: 1,
    name: "Тихая спираль",
    cannon: CENTER,
    tracks: () => [
      spiral({
        ...{ cx: 960, cy: 575, rx0: 850, ry0: 430, rx1: 330, ry1: 165 },
        turns: 2.1,
        from: 135,
        dir: 1,
      }),
    ],
    colors: 4,
    count: 100,
    speed: 48,
    theme: {
      top: "#060a22",
      bottom: "#0b1f3d",
      nebula: ["#1d6fa8", "#5b3fb0", "#0fa3a3"],
      accent: "#5fd4ff",
    },
  },
  {
    id: 2,
    name: "Змейка",
    cannon: { x: 960, y: 880 },
    tracks: () => [
      new Turtle(-100, 190, 0)
        .line(1740)
        .arc(95, 180)
        .line(1360)
        .arc(95, -180)
        .line(1240).points,
    ],
    colors: 4,
    count: 120,
    speed: 52,
    theme: {
      top: "#03131a",
      bottom: "#0a2b2b",
      nebula: ["#0f8f6f", "#1d5fa8", "#5ecb8a"],
      accent: "#6ff0c0",
    },
  },
  {
    id: 3,
    name: "Арка",
    cannon: { x: 960, y: 720 },
    tracks: () => [
      new Turtle(140, 1180, -90)
        .line(850)
        .arc(160, 90)
        .line(1320)
        .arc(160, 90)
        .line(470)
        .arc(110, 180)
        .line(330)
        .arc(130, -90)
        .line(940)
        .arc(130, -90)
        .line(300).points,
    ],
    colors: 4,
    count: 135,
    speed: 56,
    theme: {
      top: "#190820",
      bottom: "#3a1128",
      nebula: ["#c2410c", "#a21caf", "#f59e0b"],
      accent: "#ffb36b",
    },
  },
  {
    id: 4,
    name: "Цветок",
    cannon: CENTER,
    tracks: () => [
      spiral({
        ...{ cx: 960, cy: 575, rx0: 800, ry0: 400, rx1: 330, ry1: 170 },
        turns: 2,
        from: 135,
        dir: 1,
        lobes: 6,
        amp: 0.07,
      }),
    ],
    colors: 5,
    count: 145,
    speed: 58,
    theme: {
      top: "#170a2a",
      bottom: "#2b0f3e",
      nebula: ["#db2777", "#7c3aed", "#f472b6"],
      accent: "#ff8fd0",
    },
  },
  {
    id: 5,
    name: "Лабиринт",
    cannon: { x: 1000, y: 575 },
    tracks: () => [
      new Turtle(-100, 180, 0)
        .line(1800)
        .arc(120, 90)
        .line(530)
        .arc(120, 90)
        .line(1480)
        .arc(120, 90)
        .line(370)
        .arc(120, 90)
        .line(1280)
        .arc(110, 90)
        .line(240)
        .arc(110, 90)
        .line(1080)
        .arc(110, 90)
        .line(80)
        .arc(110, 90)
        .line(200).points,
    ],
    colors: 5,
    count: 165,
    speed: 62,
    theme: {
      top: "#090f1f",
      bottom: "#101d31",
      nebula: ["#b45309", "#0e7490", "#eab308"],
      accent: "#ffd76a",
    },
  },
  {
    id: 6,
    name: "Близнецы",
    cannon: CENTER,
    tracks: () => {
      const left = spiral({
        ...{ cx: 440, cy: 575, rx0: 380, ry0: 420, rx1: 170, ry1: 190 },
        turns: 1.6,
        from: 120,
        dir: 1,
      });
      return [left, mirror(left)];
    },
    colors: 5,
    count: 85,
    speed: 34,
    theme: {
      top: "#090a26",
      bottom: "#1a1040",
      nebula: ["#2563eb", "#c026d3", "#22d3ee"],
      accent: "#9fb4ff",
    },
  },
  {
    id: 7,
    name: "Колоннада",
    cannon: { x: 960, y: 500 },
    tracks: () => [
      new Turtle(150, -100, 90)
        .line(960)
        .arc(100, -180)
        .line(620)
        .arc(100, 180)
        .line(620)
        .arc(110, -90)
        .line(600)
        .arc(110, -90)
        .line(620)
        .arc(100, 180)
        .line(620)
        .arc(100, -180)
        .line(560).points,
    ],
    colors: 5,
    count: 175,
    speed: 66,
    theme: {
      top: "#05111e",
      bottom: "#0c2339",
      nebula: ["#38bdf8", "#818cf8", "#a5f3fc"],
      accent: "#bfe8ff",
    },
  },
  {
    id: 8,
    name: "Вихрь",
    cannon: CENTER,
    tracks: () => [
      spiral({
        ...{ cx: 960, cy: 575, rx0: 860, ry0: 440, rx1: 300, ry1: 150 },
        turns: 3,
        from: 45,
        dir: -1,
      }),
    ],
    colors: 6,
    count: 195,
    speed: 66,
    theme: {
      top: "#0c0620",
      bottom: "#1c0b3b",
      nebula: ["#7c3aed", "#2563eb", "#e879f9"],
      accent: "#c9a2ff",
    },
  },
  {
    id: 9,
    name: "Крылья",
    cannon: CENTER,
    tracks: () => [
      new Turtle(-100, 170, 0).line(1700).arc(90, 180).line(1100).points,
      new Turtle(2020, 980, 180).line(1700).arc(90, 180).line(1100).points,
    ],
    colors: 6,
    count: 105,
    speed: 38,
    theme: {
      top: "#190610",
      bottom: "#2f0b19",
      nebula: ["#be123c", "#ea580c", "#7e22ce"],
      accent: "#ff8f8f",
    },
  },
  {
    id: 10,
    name: "Сверхновая",
    cannon: CENTER,
    tracks: () =>
      [135, 315].map((from) =>
        spiral({
          ...{ cx: 960, cy: 575, rx0: 850, ry0: 440, rx1: 330, ry1: 170 },
          turns: 1.6,
          from,
          dir: 1,
        }),
      ),
    colors: 6,
    count: 125,
    speed: 42,
    theme: {
      top: "#100818",
      bottom: "#27112a",
      nebula: ["#f97316", "#facc15", "#ef4444", "#a855f7"],
      accent: "#ffe08a",
    },
  },
];
