import { mixColours } from "./colours";
import { drawBands, wave, type Frame } from "./frame";

// Far layers scroll more slowly than the page, so the scene has depth. Each lag is the share of the
// page's scroll that a layer falls behind by.
const SKY_LAG = 0.3;
const ICE_LAG = 0.18;
const SHORE_LAG = 0.08;

export const skyOffset = ({ scrolled }: Frame) =>
  Math.floor(scrolled * SKY_LAG);
const iceOffset = ({ scrolled }: Frame) => Math.floor(scrolled * ICE_LAG);
const shoreOffset = ({ scrolled }: Frame) => Math.floor(scrolled * SHORE_LAG);

/** The row where the glaciers meet the water. */
const iceFoot = ({ horizon }: Frame) => horizon - Math.floor(horizon * 0.13);

/** Four steps of a glacier's face, darkening towards the water so its slopes read as depth. */
const iceFace = (from: string, to: string) =>
  [0, 1, 2, 3].map((step) => mixColours(from, to, step / 4));
const LIT_FACE = iceFace("#7ea8e0", "#33449a");
const SHADED_FACE = iceFace("#5b78c2", "#2a3586");

/** The glaciers across the water, lit on the slopes that face the aurora. */
export function drawGlaciers(frame: Frame) {
  const { context, width, horizon } = frame;
  const offset = iceOffset(frame);
  const foot = iceFoot(frame);
  const bigPeaks = horizon * 0.26;
  const smallPeaks = horizon * 0.08;

  for (let x = 0; x < width; x++) {
    const ridge = Math.floor(
      horizon * 0.62 -
        wave(x * 0.024 + 0.7) * bigPeaks -
        wave(x * 0.061) * smallPeaks,
    );
    const slope =
      -(bigPeaks * 0.012) * Math.cos(x * 0.024 + 0.7) -
      smallPeaks * 0.0305 * Math.cos(x * 0.061);
    const shaded = slope > 0;
    context.fillStyle = shaded ? "#93c6ea" : "#d4f7f5";
    context.fillRect(x, ridge + offset, 1, 4);

    const faceTop = ridge + 4;
    const faceHeight = Math.max(0, foot - faceTop);
    const face = shaded ? SHADED_FACE : LIT_FACE;
    face.forEach((colour, step) => {
      const top = faceTop + Math.floor((faceHeight * step) / face.length);
      const bottom =
        faceTop + Math.floor((faceHeight * (step + 1)) / face.length);
      context.fillStyle = colour;
      context.fillRect(x, top + offset, 1, bottom - top);
    });
  }
}

/** The fjord, which reflects what's already drawn above it: the ice, the aurora and the sky. */
export function drawFjord(frame: Frame) {
  const { context, seconds, width, horizon } = frame;
  const { canvas } = context;
  const surface = iceFoot(frame) + shoreOffset(frame);
  const depth = Math.max(1, horizon - surface);

  for (let y = surface; y < horizon; y++) {
    const below = y - surface;
    context.fillStyle = mixColours("#1d2a66", "#0f1640", below / depth);
    context.fillRect(0, y, width, 1);
    const reflectedRow = surface - 1 - Math.floor(below * 1.6);
    if (reflectedRow < 0) continue;
    const ripple = Math.round(Math.sin(below * 0.9 + seconds * 1.8) * 1.2);
    context.globalAlpha = 0.5 * (1 - (below / depth) * 0.6);
    context.drawImage(canvas, 0, reflectedRow, width, 1, ripple, y, width, 1);
    context.globalAlpha = 1;
  }

  // Glints drifting on the water.
  context.fillStyle = "#b8ffe0";
  for (let glint = 0; glint < 14; glint++) {
    context.globalAlpha = 0.18 + 0.12 * Math.sin(seconds * 2 + glint);
    context.fillRect(
      Math.floor((glint * 53 + seconds * 5) % width),
      surface + 1 + ((glint * 7) % Math.max(1, depth - 2)),
      2 + (glint % 3),
      1,
    );
  }
  context.globalAlpha = 1;
}

/** The forest along the near shore. */
export function drawForest(frame: Frame) {
  const { context, width, horizon } = frame;
  context.save();
  context.translate(0, shoreOffset(frame));
  context.fillStyle = "#1a2a44";
  for (let x = 0; x < width; x++) {
    const bank = Math.floor(horizon - 3 - wave(x * 0.05) * 3);
    context.fillRect(x, bank, 1, horizon - bank + 2);
    const treeHere =
      x % 6 === 0 && Math.sin(x * 0.13) + Math.sin(x * 0.031 + 1) > -0.4;
    if (!treeHere) continue;
    const treeHeight = 5 + ((x * 13) % 7);
    for (let row = 0; row < treeHeight; row++) {
      const reach = Math.floor(row / 2);
      context.fillRect(x - reach, bank - treeHeight + row, reach * 2 + 1, 1);
    }
  }
  context.restore();
}

const ROAD_DEPTH = 5;

export function drawRoad({ context, width, horizon }: Frame) {
  context.fillStyle = "#2a2440";
  context.fillRect(0, horizon, width, ROAD_DEPTH);
  context.fillStyle = "#3b3458";
  context.fillRect(0, horizon, width, 1);
}

/** The grass the camp stands on, from the road down. */
export function drawGrass(frame: Frame) {
  drawBands(frame, {
    from: "#2c4430",
    to: "#142016",
    top: frame.horizon + ROAD_DEPTH,
    bottom: frame.height,
    count: 6,
  });
}
