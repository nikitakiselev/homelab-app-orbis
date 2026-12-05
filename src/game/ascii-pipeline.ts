import Phaser from "phaser";
import { HEIGHT, WIDTH } from "./path";

// Four-column, five-row ASCII glyphs, ordered from lightest to densest.
function glyph(rows: string[]): string {
  return parseInt(rows.join("").split("").reverse().join(""), 2).toFixed(1);
}

const dot = glyph(["0000", "0000", "0000", "0000", "0100"]);
const colon = glyph(["0000", "0100", "0000", "0100", "0000"]);
const plus = glyph(["0000", "0100", "1110", "0100", "0000"]);
const hash = glyph(["0101", "1111", "0101", "1111", "0101"]);
const at = glyph(["0110", "1001", "1011", "1000", "0111"]);

const fragmentShader = `
precision highp float;

uniform sampler2D uMainSampler;
varying vec2 outTexCoord;

void main() {
  vec2 resolution = vec2(${WIDTH}.0, ${HEIGHT}.0);
  vec2 cellSize = vec2(12.0, 15.0);
  vec2 position = vec2(outTexCoord.x, 1.0 - outTexCoord.y) * resolution;
  vec2 center = (floor(position / cellSize) + 0.5) * cellSize / resolution;
  vec3 color = texture2D(uMainSampler, vec2(center.x, 1.0 - center.y)).rgb;

  // Value keeps saturated balls bright even when their luminance is low.
  float value = max(max(color.r, color.g), color.b);
  float mask = 0.0;
  if (value > 0.76) mask = ${hash};
  else if (value > 0.55) mask = ${at};
  else if (value > 0.35) mask = ${plus};
  else if (value > 0.20) mask = ${colon};
  else if (value > 0.11) mask = ${dot};

  vec2 pixel = floor(mod(position, cellSize) / vec2(2.4, 2.5));
  float bitIndex = pixel.y * 4.0 + pixel.x;
  float ink = mod(floor(mask / exp2(bitIndex)), 2.0);
  ink *= (1.0 - step(4.0, pixel.x)) * (1.0 - step(5.0, pixel.y));

  vec3 paper = vec3(0.021, 0.027, 0.047) + color * 0.14;
  vec3 foreground = min(color * 1.7 + 0.035, 1.0);
  gl_FragColor = vec4(mix(paper, foreground, ink), 1.0);
}
`;

export class AsciiPipeline extends Phaser.Renderer.WebGL.Pipelines.PostFXPipeline {
  constructor(game: Phaser.Game) {
    super({ game, fragShader: fragmentShader, renderTarget: true });
  }
}
