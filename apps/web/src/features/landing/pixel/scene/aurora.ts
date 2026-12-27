import { wave, type Frame } from "./frame";

/**
 * One of the aurora's curtains of light. Heights and lengths are shares of the sky's height, and
 * places across are shares of its width.
 */
type Curtain = {
  height: number;
  /** How much lower it is at the right edge of the sky than at the left. */
  tilt: number;
  sway: number;
  swaySpeed: number;
  length: number;
  brightness: number;
  /** Where it is in its movement, so the curtains don't move together. */
  phase: number;
  from: number;
  to: number;
};

const CURTAINS: Curtain[] = [
  {
    height: 0.52,
    tilt: -0.06,
    sway: 0.03,
    swaySpeed: 0.12,
    length: 0.14,
    brightness: 0.45,
    phase: 4.2,
    from: 0.3,
    to: 1.3,
  },
  {
    height: 0.1,
    tilt: 0.1,
    sway: 0.05,
    swaySpeed: 0.16,
    length: 0.18,
    brightness: 0.5,
    phase: 2.1,
    from: -0.3,
    to: 0.75,
  },
  {
    height: 0.19,
    tilt: 0.2,
    sway: 0.07,
    swaySpeed: 0.22,
    length: 0.32,
    brightness: 1,
    phase: 0,
    from: -0.3,
    to: 1.3,
  },
];

type Colour = readonly [red: number, green: number, blue: number];
const PALE: Colour = [215, 255, 230];
const GREEN: Colour = [60, 255, 160];
const TEAL: Colour = [40, 210, 200];
const VIOLET: Colour = [210, 90, 240];

/** The share of a curtain, from its foot, that is its bright edge. */
const EDGE = 0.07;
/** How many steps of brightness the light has. */
const SHADES = 6;

// An ordered dither (a 4 by 4 Bayer matrix), so the light fades in pixel steps rather than a smooth
// gradient.
const DITHER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (order) => (order + 0.5) / 16,
);

function colourAt(upTheCurtain: number): Colour {
  if (upTheCurtain < EDGE) return PALE;
  if (upTheCurtain < 0.5) return GREEN;
  if (upTheCurtain < 0.8) return TEAL;
  return VIOLET;
}

/** Rounds a brightness to one of the shades, up or down as the dither says for that pixel. */
function dithered(brightness: number, x: number, y: number) {
  const shade = brightness * SHADES;
  const lower = Math.floor(shade);
  const threshold = DITHER[((y & 3) << 2) | (x & 3)];
  return (lower + (shade - lower > threshold ? 1 : 0)) / SHADES;
}

/** The northern lights, painted pixel by pixel off screen, then added to the sky. */
export class Aurora {
  private canvas?: HTMLCanvasElement;
  private pixels?: ImageData;

  draw(frame: Frame) {
    const { context, seconds, width, horizon } = frame;
    if (this.canvas?.width !== width || this.canvas.height !== horizon) {
      this.canvas = document.createElement("canvas");
      this.canvas.width = width;
      this.canvas.height = horizon;
      this.pixels = new ImageData(width, horizon);
    }
    this.pixels!.data.fill(0);

    // Now and then the whole sky flares.
    const flare = 1 + 0.9 * Math.pow(Math.max(0, Math.sin(seconds * 0.27)), 8);
    for (const curtain of CURTAINS)
      for (let x = 0; x < width; x++)
        this.paintColumn(frame, curtain, x, flare);

    this.canvas.getContext("2d")?.putImageData(this.pixels!, 0, 0);
    context.globalCompositeOperation = "lighter";
    context.drawImage(this.canvas, 0, 0);
    context.globalCompositeOperation = "source-over";
  }

  /** Paints the light of one curtain in one column, from its foot up. */
  private paintColumn(
    { seconds, width, horizon }: Frame,
    curtain: Curtain,
    x: number,
    flare: number,
  ) {
    const { phase } = curtain;
    const across = x / width;
    const alongCurtain = (across - curtain.from) / (curtain.to - curtain.from);
    if (alongCurtain <= 0 || alongCurtain >= 1) return;

    const fadeAtEnds = Math.min(1, Math.sin(Math.PI * alongCurtain) * 1.8);
    const ripple =
      0.5 +
      0.22 * wave(x * 0.83 + seconds * 0.7 + phase) +
      0.28 * wave(x * 0.29 - seconds * 0.35 + phase * 2);
    const pulse = wave(x * 0.025 - seconds * 0.6 + phase) ** 2;
    const brightness = Math.min(
      1.4,
      fadeAtEnds * ripple * (0.45 + 0.55 * pulse) * curtain.brightness * flare,
    );
    if (brightness < 0.06) return;

    const sway = horizon * curtain.sway;
    const foot = Math.floor(
      horizon * (curtain.height + across * curtain.tilt) +
        Math.sin(x * 0.016 + seconds * curtain.swaySpeed + phase) * sway +
        Math.sin(x * 0.043 - seconds * curtain.swaySpeed * 1.6 + phase) *
          sway *
          0.4,
    );
    const length = Math.max(
      3,
      Math.floor(
        horizon *
          curtain.length *
          (0.6 + 0.4 * wave(x * 0.035 + seconds * 0.25 + phase)) *
          (1 + 0.3 * (flare - 1)),
      ),
    );

    // A faint glow below its foot.
    this.addLight(x, foot + 1, GREEN, Math.round(brightness * 0.3 * 5) / 5);
    this.addLight(x, foot + 2, GREEN, Math.round(brightness * 0.12 * 5) / 5);
    for (let up = 0; up <= length; up++) {
      const y = foot - up;
      const share = up / length;
      const fade = share < EDGE ? 1 : Math.pow(1 - share, 1.2);
      const light = dithered(brightness * fade, x, y);
      if (light > 0) this.addLight(x, y, colourAt(share), light);
    }
  }

  /** Adds light to a pixel, over whatever another curtain has put there. */
  private addLight(x: number, y: number, colour: Colour, strength: number) {
    const { data, width, height } = this.pixels!;
    if (y < 0 || y >= height) return;
    const start = (y * width + x) * 4;
    colour.forEach((value, channel) => {
      data[start + channel] = Math.min(
        255,
        data[start + channel] + value * strength,
      );
    });
    data[start + 3] = 255;
  }
}
