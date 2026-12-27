import type { Art } from "./art";
import { ORANGE, WHITE, YELLOW } from "./colours";
import type { Frame } from "./frame";

const POLE = "#3a2d2a";
const BULBS = ["#ffd23f", "#ff7eb6", "#5cffb0", "#ff8a3d", "#7ab8ff"];
const UNLIT_BULB = "#5a4a48";

/** The fire's light on the ground, in three rings that flicker together. */
const GLOW = [
  { radius: 40, colour: "#ff8a3d", strength: 0.14 },
  { radius: 27, colour: "#ff8a3d", strength: 0.18 },
  { radius: 16, colour: "#ffd23f", strength: 0.24 },
];
/** How flat the rings lie, seen from the side. */
const GLOW_FLATTENING = 0.55;

export function drawGlow({ context, seconds, fire }: Frame) {
  const flicker = Math.sin(seconds * 9) + Math.sin(seconds * 13) * 0.6;
  for (const { radius, colour, strength } of GLOW) {
    context.fillStyle = colour;
    context.globalAlpha = strength;
    const reach = Math.floor(radius + flicker);
    const rows = Math.floor(reach * GLOW_FLATTENING);
    for (let row = -rows; row <= rows; row++) {
      const fromMiddle = row / GLOW_FLATTENING;
      const chord = Math.sqrt(
        Math.max(0, reach * reach - fromMiddle * fromMiddle),
      );
      const halfWidth = Math.floor(chord * 1.6);
      context.fillRect(fire.x - halfWidth, fire.y + row, halfWidth * 2 + 1, 1);
    }
  }
  context.globalAlpha = 1;
}

export function drawTents({ context, fire }: Frame, art: Art) {
  context.drawImage(art.orangeTent, fire.x - 62, fire.y - 22, 26, 16);
  context.drawImage(art.violetTent, fire.x + 34, fire.y - 20, 26, 16);
}

/** The lamp in the newcomer's tent, once they've turned in. */
export function drawTentLamp({ context, seconds, fire }: Frame) {
  const brightness = 0.6 + 0.4 * Math.sin(seconds * 7);
  context.fillStyle = YELLOW;
  context.globalAlpha = brightness;
  context.fillRect(fire.x - 50, fire.y - 11, 3, 5);
  context.globalAlpha = brightness * 0.35;
  context.fillRect(fire.x - 53, fire.y - 6, 9, 2);
  context.globalAlpha = 1;
}

/** String lights, sagging between two poles outside the tents. */
export function drawStringLights({ context, seconds, fire }: Frame) {
  const leftPole = fire.x - 68;
  const rightPole = fire.x + 66;
  const top = fire.y - 34;
  context.fillStyle = POLE;
  context.fillRect(leftPole, top, 1, 36);
  context.fillRect(rightPole, top, 1, 36);

  const length = rightPole - leftPole;
  for (let along = 0; along <= length; along++) {
    const x = leftPole + along;
    const y = Math.floor(top + Math.sin(Math.PI * (along / length)) * 9);
    context.fillStyle = POLE;
    context.fillRect(x, y, 1, 1);
    if (along % 5 !== 2) continue;
    const bulb = Math.floor(along / 5);
    const lit = (Math.floor(seconds * 2) + along) % 7 !== 0;
    context.fillStyle = lit ? BULBS[bulb % BULBS.length] : UNLIT_BULB;
    context.fillRect(x, y + 1, 1, 2);
  }
}

export function drawFire({ context, seconds, fire }: Frame, art: Art) {
  // The logs.
  context.fillStyle = "#6e4632";
  context.fillRect(fire.x - 7, fire.y + 4, 14, 2);
  context.fillStyle = "#4a3028";
  context.fillRect(fire.x - 6, fire.y + 6, 12, 1);
  const flame = art.fire[Math.floor(seconds * 6) % 2];
  context.drawImage(flame, fire.x - 12, fire.y - 17, 24, 22);
}

type Spark = {
  x: number;
  y: number;
  driftX: number;
  driftY: number;
  /** From 1 when it leaves the fire to 0 when it goes out. */
  life: number;
};

/** The sparks rising from the fire. Each frame may add one, and moves the rest. */
export class Sparks {
  private flying: Spark[] = [];

  draw({ context, seconds, fire }: Frame) {
    if (Math.random() < 0.5)
      this.flying.push({
        x: fire.x + (Math.random() - 0.5) * 6,
        y: fire.y - 12,
        driftX: (Math.random() - 0.5) * 0.3,
        driftY: -0.6 - Math.random() * 0.6,
        life: 1,
      });
    for (const spark of this.flying) {
      spark.x += spark.driftX + Math.sin(seconds * 3 + spark.y * 0.2) * 0.15;
      spark.y += spark.driftY;
      spark.life -= 0.025;
    }
    this.flying = this.flying.filter((spark) => spark.life > 0);
    for (const spark of this.flying) {
      context.fillStyle = spark.life > 0.6 ? YELLOW : ORANGE;
      context.globalAlpha = Math.min(1, spark.life * 1.5);
      context.fillRect(Math.floor(spark.x), Math.floor(spark.y), 1, 1);
    }
    context.globalAlpha = 1;
  }
}

/** An arctic fox, which runs past in front of the camp now and then. */
export function drawFox({ context, seconds, width, height }: Frame, art: Art) {
  const sinceLast = (seconds + 9) % 29;
  const x = Math.floor(width + 16 - sinceLast * 24);
  if (x <= -20 || x >= width + 20) return;
  const stride = Math.floor(seconds * 8) % 2;
  context.drawImage(art.fox[stride], x, height - 14 - stride);
}

/** Where a snowflake starts, as shares of the scene's size, how near it is, and its sway. */
export type Snowflake = {
  across: number;
  down: number;
  nearness: number;
  sway: number;
};

export function makeSnow(random: () => number): Snowflake[] {
  return Array.from({ length: 70 }, () => ({
    across: random(),
    down: random(),
    nearness: random(),
    sway: random(),
  }));
}

/** Falling snow. Nearer flakes are brighter and fall faster; each that leaves comes round again. */
export function drawSnow(
  { context, seconds, width, height }: Frame,
  snow: Snowflake[],
) {
  context.fillStyle = WHITE;
  const fallHeight = height + 4;
  for (const flake of snow) {
    const fallen = flake.down * fallHeight + seconds * (5 + flake.nearness * 7);
    const blown =
      flake.across * width +
      Math.sin(seconds * 0.7 + flake.sway * 6) * 3 -
      seconds * 1.5;
    context.globalAlpha = 0.35 + 0.45 * flake.nearness;
    context.fillRect(
      Math.floor(((blown % width) + width) % width),
      Math.floor((fallen % fallHeight) - 2),
      1,
      1,
    );
  }
  context.globalAlpha = 1;
}
