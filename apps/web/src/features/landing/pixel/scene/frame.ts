import { mixColours } from "./colours";

/**
 * One moment of the scene: what it's drawn on, its size in art pixels, and where things stand.
 * Every part of the scene is drawn from one of these.
 */
export type Frame = {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  /** Since the scene began. */
  seconds: number;
  width: number;
  height: number;
  /** The row where the sky and the water end and the ground begins. */
  horizon: number;
  /** The foot of the campfire, which the camp is laid out round. */
  fire: Point;
  /** How many rows of the scene the page has scrolled past. */
  scrolled: number;
};

export type Point = { x: number; y: number };

/** A sine wave between 0 and 1. */
export const wave = (angle: number) => Math.sin(angle) * 0.5 + 0.5;

/**
 * Full-width bands that step from one colour to another, for the sky and the ground. Every other
 * pixel of a band's last row takes the next colour, which softens the edge.
 */
export function drawBands(
  { context, width }: Frame,
  {
    from,
    to,
    top,
    bottom,
    count,
  }: { from: string; to: string; top: number; bottom: number; count: number },
) {
  const startOf = (band: number) =>
    top + Math.floor(((bottom - top) * band) / count);
  const colourOf = (band: number) => mixColours(from, to, band / (count - 1));

  for (let band = 0; band < count; band++) {
    const start = startOf(band);
    const end = startOf(band + 1);
    context.fillStyle = colourOf(band);
    context.fillRect(0, start, width, end - start + 1);
    if (band === count - 1) continue;
    context.fillStyle = colourOf(band + 1);
    for (let x = end % 2; x < width; x += 2) context.fillRect(x, end - 1, 1, 1);
  }
}
