import { WHITE } from "./colours";
import { drawBands, type Frame } from "./frame";

/** Where a star is, as shares of the sky's width and height, and where it is in its twinkle. */
export type Star = { across: number; down: number; twinkle: number };

const SHOOTING_STAR_EVERY = 13;
const SHOOTING_STAR_LASTS = 0.9;
const SHOOTING_STAR_TAIL = 12;

export function makeStars(random: () => number): Star[] {
  return Array.from({ length: 120 }, () => ({
    across: random(),
    down: random(),
    twinkle: random(),
  }));
}

export function drawNightSky(frame: Frame) {
  drawBands(frame, {
    from: "#0a1140",
    to: "#3b2a7a",
    top: 0,
    bottom: frame.horizon,
    count: 14,
  });
}

export function drawStars(
  { context, seconds, width, horizon }: Frame,
  stars: Star[],
) {
  context.fillStyle = WHITE;
  for (const star of stars) {
    const brightness =
      0.55 + 0.45 * Math.sin(seconds * 2.2 + star.twinkle * 20);
    if (brightness < 0.2) continue;
    context.globalAlpha = brightness;
    const x = Math.floor(star.across * width);
    const y = Math.floor(star.down * (horizon * 0.8));
    context.fillRect(x, y, 1, 1);
    // A few are bigger, drawn as a cross.
    if (star.twinkle > 0.88) {
      context.fillRect(x - 1, y, 3, 1);
      context.fillRect(x, y - 1, 1, 3);
    }
  }
  context.globalAlpha = 1;
}

export function drawShootingStar({ context, seconds, width, horizon }: Frame) {
  const elapsed = seconds % SHOOTING_STAR_EVERY;
  if (elapsed >= SHOOTING_STAR_LASTS) return;
  const progress = elapsed / SHOOTING_STAR_LASTS;
  const headX = Math.floor(width * (0.88 - progress * 0.3));
  const headY = Math.floor(horizon * (0.04 + progress * 0.1));
  context.fillStyle = WHITE;
  for (let behind = 0; behind < SHOOTING_STAR_TAIL; behind++) {
    context.globalAlpha =
      (1 - behind / SHOOTING_STAR_TAIL) * (1 - progress * 0.6);
    context.fillRect(headX + behind, headY - Math.floor(behind * 0.4), 1, 1);
  }
  context.globalAlpha = 1;
}
