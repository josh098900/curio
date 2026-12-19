// S01's hero: a campfire at night under the northern lights, drawn in pixels on a canvas. A van
// drops a traveller off, who walks to the fire and sits with the others; speech bubbles show the
// plans in the list beside it. Decorative: the page says everything it shows in words.
import { PAL } from "@/shared/ui/sprites";
import { frames } from "./sprites";

const hex = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** The colour `t` of the way from `a` to `b`. */
function mix(a: string, b: string, t: number) {
  const [from, to] = [hex(a), hex(b)];
  return `#${from
    .map((v, i) =>
      Math.round(v + (to[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

// A seeded generator, so the stars and snow fall in the same places on every visit.
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The aurora's curtains: where each sits, how it tilts and sways, and how bright it is.
const CURTAINS = [
  {
    y: 0.52,
    tilt: -0.06,
    amp: 0.03,
    len: 0.14,
    a: 0.45,
    sp: 0.12,
    ph: 4.2,
    x0: 0.3,
    x1: 1.3,
  },
  {
    y: 0.1,
    tilt: 0.1,
    amp: 0.05,
    len: 0.18,
    a: 0.5,
    sp: 0.16,
    ph: 2.1,
    x0: -0.3,
    x1: 0.75,
  },
  {
    y: 0.19,
    tilt: 0.2,
    amp: 0.07,
    len: 0.32,
    a: 1,
    sp: 0.22,
    ph: 0,
    x0: -0.3,
    x1: 1.3,
  },
];
// An ordered dither, so the aurora fades in pixel steps rather than smooth gradients.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (v) => (v + 0.5) / 16,
);
const BULBS = ["#ffd23f", "#ff7eb6", "#5cffb0", "#ff8a3d", "#7ab8ff"];
// The glaciers' faces, lit and shaded, each darkening towards the fjord.
const ICE = {
  lit: [0, 1, 2, 3].map((k) => mix("#7ea8e0", "#33449a", k / 4)),
  shaded: [0, 1, 2, 3].map((k) => mix("#5b78c2", "#2a3586", k / 4)),
};

/** The plan icons a speech bubble can show. */
const PLAN_ICONS = ["imug", "icar", "istar", "iice", "ihot", "ifood"] as const;
export type PlanIcon = (typeof PLAN_ICONS)[number];

export class CampScene {
  private W = 0;
  private H = 0;
  private focus = 0.72;
  private stars: { x: number; y: number; p: number }[];
  private snow: { x: number; y: number; s: number; p: number }[];
  private sparks: {
    x: number;
    y: number;
    vx: number;
    vy: number;
    life: number;
  }[] = [];
  private aurora?: HTMLCanvasElement;
  private auroraPixels?: ImageData;
  private satAt: number | null = null;
  private lastSlot = -2;
  private readonly art;

  /** The icons of the three plans in the list, for the speech bubbles. */
  icons: PlanIcon[] = ["imug", "icar", "istar"];
  /** Told which plan (0 to 2) a speech bubble shows, or -1 for none. */
  onBubble?: (slot: number) => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly ctx: CanvasRenderingContext2D,
  ) {
    const random = seeded(7);
    this.stars = Array.from({ length: 120 }, () => ({
      x: random(),
      y: random(),
      p: random(),
    }));
    this.snow = Array.from({ length: 70 }, () => ({
      x: random(),
      y: random(),
      s: random(),
      p: random(),
    }));
    this.art = {
      walker: frames("traveller"),
      walkerLeft: frames("traveller", "", true),
      van: frames("van")[0],
      tent: frames("tent")[0],
      tentViolet: frames("tent", "o:#a47bff,y:#cdb8ff")[0],
      fire: frames("campfire"),
      heart: frames("heart")[0],
      fox: frames("fox", "", true),
      faces: [
        frames("face", "H:#2b2140,F:#b07a4f,T:#ffd23f"),
        frames("face", "H:#ffd23f,F:#ffd3a8,T:#5fd97a"),
        frames("face", "H:#6e4632,F:#e8b48a,T:#ff7eb6"),
        frames("face", "H:#4a3028,F:#ffd3a8,T:#a47bff"),
      ],
      seated: [
        frames("sit", "T:#ffd23f,F:#b07a4f")[0],
        frames("sit", "T:#5fd97a,F:#ffd3a8")[0],
        frames("sit", "T:#ff7eb6,F:#e8b48a")[0],
        frames("sit", "T:#a47bff,F:#ffd3a8")[0],
      ],
      newFace: frames("face", "H:#ff5a5f,F:#ffd3a8,T:#4fb0ff"),
      newSeated: frames("sit", "T:#4fb0ff,F:#ffd3a8")[0],
      icons: Object.fromEntries(
        PLAN_ICONS.map((n) => [n, frames(n)[0]]),
      ) as Record<PlanIcon, HTMLCanvasElement>,
    };
  }

  /** Matches the canvas to its box, `px` screen pixels to each art pixel. */
  resize(px: number, focus: number) {
    const box = this.canvas.getBoundingClientRect();
    const W = Math.max(40, Math.ceil(box.width / px));
    const H = Math.max(40, Math.ceil(box.height / px));
    this.focus = focus;
    if (W === this.W && H === this.H) return false;
    this.W = this.canvas.width = W;
    this.H = this.canvas.height = H;
    this.ctx.imageSmoothingEnabled = false;
    return true;
  }

  private bands(
    top: string,
    bottom: string,
    y0: number,
    y1: number,
    count: number,
  ) {
    const c = this.ctx;
    const h = y1 - y0;
    for (let i = 0; i < count; i++) {
      const a = y0 + Math.floor((h * i) / count);
      const b = y0 + Math.floor((h * (i + 1)) / count);
      c.fillStyle = mix(top, bottom, i / (count - 1));
      c.fillRect(0, a, this.W, b - a + 1);
      if (i < count - 1) {
        c.fillStyle = mix(top, bottom, (i + 1) / (count - 1));
        for (let x = b % 2; x < this.W; x += 2) c.fillRect(x, b - 1, 1, 1);
      }
    }
  }

  private drawStars(T: number, height: number) {
    const c = this.ctx;
    c.fillStyle = PAL.w;
    for (const s of this.stars) {
      const a = 0.55 + 0.45 * Math.sin(T * 2.2 + s.p * 20);
      if (a < 0.2) continue;
      c.globalAlpha = a;
      const x = Math.floor(s.x * this.W);
      const y = Math.floor(s.y * height);
      c.fillRect(x, y, 1, 1);
      if (s.p > 0.88) {
        c.fillRect(x - 1, y, 3, 1);
        c.fillRect(x, y - 1, 1, 3);
      }
    }
    c.globalAlpha = 1;
  }

  private drawAurora(T: number, gy: number) {
    const W = this.W;
    if (!this.aurora || this.aurora.width !== W || this.aurora.height !== gy) {
      this.aurora = document.createElement("canvas");
      this.aurora.width = W;
      this.aurora.height = gy;
      this.auroraPixels = new ImageData(W, gy);
    }
    const data = this.auroraPixels!.data;
    data.fill(0);
    const flare = 1 + 0.9 * Math.pow(Math.max(0, Math.sin(T * 0.27)), 8);
    const put = (
      x: number,
      y: number,
      r: number,
      g: number,
      b: number,
      al: number,
    ) => {
      if (y < 0 || y >= gy) return;
      const i = (y * W + x) * 4;
      data[i] = Math.min(255, data[i] + r * al);
      data[i + 1] = Math.min(255, data[i + 1] + g * al);
      data[i + 2] = Math.min(255, data[i + 2] + b * al);
      data[i + 3] = 255;
    };
    for (const k of CURTAINS) {
      for (let x = 0; x < W; x++) {
        const ux = x / W;
        const e = (ux - k.x0) / (k.x1 - k.x0);
        if (e <= 0 || e >= 1) continue;
        const envelope = Math.min(1, Math.sin(Math.PI * e) * 1.8);
        const ripple =
          0.5 +
          0.22 * (Math.sin(x * 0.83 + T * 0.7 + k.ph) * 0.5 + 0.5) +
          0.28 * (Math.sin(x * 0.29 - T * 0.35 + k.ph * 2) * 0.5 + 0.5);
        let pulse = Math.sin(x * 0.025 - T * 0.6 + k.ph) * 0.5 + 0.5;
        pulse *= pulse;
        const I = Math.min(
          1.4,
          envelope * ripple * (0.45 + 0.55 * pulse) * k.a * flare,
        );
        if (I < 0.06) continue;
        const base = Math.floor(
          gy * (k.y + ux * k.tilt) +
            Math.sin(x * 0.016 + T * k.sp + k.ph) * gy * k.amp +
            Math.sin(x * 0.043 - T * k.sp * 1.6 + k.ph) * gy * k.amp * 0.4,
        );
        const L = Math.max(
          3,
          Math.floor(
            gy *
              k.len *
              (0.6 +
                0.4 * (Math.sin(x * 0.035 + T * 0.25 + k.ph) * 0.5 + 0.5)) *
              (1 + 0.3 * (flare - 1)),
          ),
        );
        put(x, base + 1, 60, 255, 160, Math.round(I * 0.3 * 5) / 5);
        put(x, base + 2, 60, 255, 160, Math.round(I * 0.12 * 5) / 5);
        for (let j = 0; j <= L; j++) {
          const y = base - j;
          const t = j / L;
          const [R, G, B] =
            t < 0.07
              ? [215, 255, 230]
              : t < 0.5
                ? [60, 255, 160]
                : t < 0.8
                  ? [40, 210, 200]
                  : [210, 90, 240];
          const q = I * (t < 0.07 ? 1 : Math.pow(1 - t, 1.2)) * 6;
          const whole = Math.floor(q);
          const al =
            (whole + (q - whole > BAYER[((y & 3) << 2) | (x & 3)] ? 1 : 0)) / 6;
          if (al > 0) put(x, y, R, G, B, al);
        }
      }
    }
    this.aurora.getContext("2d")?.putImageData(this.auroraPixels!, 0, 0);
    this.ctx.globalCompositeOperation = "lighter";
    this.ctx.drawImage(this.aurora, 0, 0);
    this.ctx.globalCompositeOperation = "source-over";
  }

  private bubble(x: number, y: number, icon: HTMLCanvasElement) {
    const c = this.ctx;
    c.fillStyle = PAL.k;
    c.fillRect(x, y, 13, 10);
    c.fillStyle = PAL.w;
    c.fillRect(x + 1, y + 1, 11, 8);
    c.fillStyle = PAL.k;
    c.fillRect(x + 4, y + 10, 2, 1);
    c.fillRect(x + 4, y + 11, 1, 1);
    c.drawImage(
      icon,
      x + 1 + Math.floor((11 - icon.width) / 2),
      y + 1 + Math.floor((8 - icon.height) / 2),
    );
  }

  /** Draws the scene at `T` seconds. */
  draw(T: number) {
    const { ctx: c, W, H, art } = this;
    if (!W) return;
    const gy = Math.floor(H * 0.66);
    // Parallax: the sky scrolls slower than the ground as the page scrolls.
    const box = this.canvas.getBoundingClientRect();
    const scrolled = box.height ? Math.max(0, -box.top) / (box.height / H) : 0;
    const [pSky, pIce, pFjord] = [0.3, 0.18, 0.08].map((k) =>
      Math.floor(scrolled * k),
    );
    const fx = Math.floor(W * this.focus);
    const fy = Math.floor(gy + (H - gy) * 0.55);

    this.bands("#0a1140", "#3b2a7a", 0, gy, 14);
    c.save();
    c.translate(0, pSky);
    this.drawStars(T, gy * 0.8);
    const shooting = T % 13;
    if (shooting < 0.9) {
      const v = shooting / 0.9;
      const sx = Math.floor(W * (0.88 - v * 0.3));
      const sy = Math.floor(gy * (0.04 + v * 0.1));
      c.fillStyle = PAL.w;
      for (let i = 0; i < 12; i++) {
        c.globalAlpha = (1 - i / 12) * (1 - v * 0.6);
        c.fillRect(sx + i, sy - Math.floor(i * 0.4), 1, 1);
      }
      c.globalAlpha = 1;
    }
    this.drawAurora(T, gy);
    c.restore();

    // Glaciers, lit on their slopes that face the aurora.
    const iceLine = gy - Math.floor(gy * 0.13);
    for (let x = 0; x < W; x++) {
      const h = Math.floor(
        gy * 0.62 -
          (Math.sin(x * 0.024 + 0.7) * 0.5 + 0.5) * gy * 0.26 -
          (Math.sin(x * 0.061) * 0.5 + 0.5) * gy * 0.08,
      );
      const shaded =
        -(gy * 0.26 * 0.012) * Math.cos(x * 0.024 + 0.7) -
          gy * 0.08 * 0.0305 * Math.cos(x * 0.061) >
        0;
      c.fillStyle = shaded ? "#93c6ea" : "#d4f7f5";
      c.fillRect(x, h + pIce, 1, 4);
      // The ice darkens towards the water in steps, so its slopes read as depth.
      const top = h + 4;
      const body = Math.max(0, iceLine - top);
      const steps = shaded ? ICE.shaded : ICE.lit;
      steps.forEach((colour, k) => {
        const a = top + Math.floor((body * k) / steps.length);
        const b = top + Math.floor((body * (k + 1)) / steps.length);
        c.fillStyle = colour;
        c.fillRect(x, a + pIce, 1, b - a);
      });
    }

    // A fjord reflecting the sky, the aurora and the ice.
    const waterTop = iceLine + pFjord;
    const depth = Math.max(1, gy - waterTop);
    for (let y = waterTop; y < gy; y++) {
      const d = y - waterTop;
      const source = waterTop - 1 - Math.floor(d * 1.6);
      c.fillStyle = mix("#1d2a66", "#0f1640", d / depth);
      c.fillRect(0, y, W, 1);
      if (source >= 0) {
        c.globalAlpha = 0.5 * (1 - (d / depth) * 0.6);
        c.drawImage(
          this.canvas,
          0,
          source,
          W,
          1,
          Math.round(Math.sin(d * 0.9 + T * 1.8) * 1.2),
          y,
          W,
          1,
        );
        c.globalAlpha = 1;
      }
    }
    c.fillStyle = "#b8ffe0";
    for (let i = 0; i < 14; i++) {
      c.globalAlpha = 0.18 + 0.12 * Math.sin(T * 2 + i);
      c.fillRect(
        Math.floor((i * 53 + T * 5) % W),
        waterTop + 1 + ((i * 7) % Math.max(1, depth - 2)),
        2 + (i % 3),
        1,
      );
    }
    c.globalAlpha = 1;

    // The forest along the shore.
    c.save();
    c.translate(0, pFjord);
    c.fillStyle = "#1a2a44";
    for (let x = 0; x < W; x++) {
      const h = Math.floor(gy - 3 - (Math.sin(x * 0.05) * 0.5 + 0.5) * 3);
      c.fillRect(x, h, 1, gy - h + 2);
      if (x % 6 === 0 && Math.sin(x * 0.13) + Math.sin(x * 0.031 + 1) > -0.4) {
        const tall = 5 + ((x * 13) % 7);
        for (let i = 0; i < tall; i++) {
          const w = Math.floor(i / 2);
          c.fillRect(x - w, h - tall + i, w * 2 + 1, 1);
        }
      }
    }
    c.restore();

    // The road, and the van that brings someone new.
    c.fillStyle = "#2a2440";
    c.fillRect(0, gy, W, 5);
    c.fillStyle = "#3b3458";
    c.fillRect(0, gy, W, 1);
    const story = T % 36;
    const lane = Math.max(9, fx - 81);
    const stopX = lane - 9;
    let vanX: number | null = null;
    let driving = true;
    if (story < 7) {
      const v = story / 7;
      vanX = Math.floor(-26 + (stopX + 26) * (1 - (1 - v) * (1 - v)));
      driving = v < 0.97;
    } else if (story < 10.5) {
      vanX = stopX;
      driving = false;
    } else if (story < 16.5) {
      const v = (story - 10.5) / 6;
      vanX = Math.floor(stopX + (W + 30 - stopX) * v * v);
    }
    if (vanX !== null) {
      const vy = gy - 8;
      c.fillStyle = PAL.y;
      for (let i = 0; i < 14; i++) {
        c.globalAlpha = 0.35 * (1 - i / 14);
        c.fillRect(vanX + 22 + i, vy + 5 - (i >> 2), 1, 2 + (i >> 1));
      }
      c.globalAlpha = 1;
      c.drawImage(
        art.van,
        vanX,
        vy + (driving ? Math.round(Math.sin(T * 10) * 0.5) : 0),
      );
    }
    this.bands("#2c4430", "#142016", gy + 5, H, 6);

    // The fire's glow, flickering.
    const flicker = Math.sin(T * 9) + Math.sin(T * 13) * 0.6;
    for (const [r, colour, a] of [
      [40, "#ff8a3d", 0.14],
      [27, "#ff8a3d", 0.18],
      [16, "#ffd23f", 0.24],
    ] as const) {
      c.fillStyle = colour;
      c.globalAlpha = a;
      const rr = Math.floor(r + flicker);
      const ry = Math.floor(rr * 0.55);
      for (let yy = -ry; yy <= ry; yy++) {
        const dy = yy / 0.55;
        const o = Math.floor(Math.sqrt(Math.max(0, rr * rr - dy * dy)) * 1.6);
        c.fillRect(fx - o, fy + yy, o * 2 + 1, 1);
      }
    }
    c.globalAlpha = 1;

    // The newcomer hops out, walks down the lane beside the camp, then along the front to a seat;
    // later they turn in for the night.
    const seat = [fx - 33, fy + 5];
    const pathIn = [
      [lane, gy + 6],
      [lane, fy + 10],
      [seat[0], fy + 10],
      [seat[0], seat[1]],
    ];
    const pathOut = [
      [seat[0], seat[1]],
      [seat[0] - 6, seat[1] - 4],
      [fx - 49, fy - 6],
    ];
    const along = (points: number[][], d: number) => {
      for (let i = 0; i < points.length - 1; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[i + 1];
        const L = Math.hypot(x1 - x0, y1 - y0);
        if (d <= L) {
          const t = L ? d / L : 0;
          return {
            x: x0 + (x1 - x0) * t,
            y: y0 + (y1 - y0) * t,
            dx: x1 - x0,
            done: false,
          };
        }
        d -= L;
      }
      const [x, y] = points[points.length - 1];
      return { x, y, dx: 0, done: true };
    };
    const SPEED = 13;
    let walker: {
      x: number;
      y: number;
      left: boolean;
      frame: number;
      still?: boolean;
    } | null = null;
    let sitting = false;
    let turnedIn = false;
    if (story >= 7.6 && story < 8.1) {
      const v = (story - 7.6) / 0.5;
      walker = {
        x: lane,
        y: gy + 6 - Math.round(Math.sin(Math.PI * v) * 3),
        left: false,
        frame: 0,
        still: true,
      };
    } else if (story >= 8.1 && story < 24) {
      const d = (story - 8.1) * SPEED;
      const p = along(pathIn, d);
      if (!p.done)
        walker = {
          x: p.x,
          y: p.y,
          left: p.dx < 0,
          frame: Math.floor(d / 3) % 2,
        };
      else sitting = true;
    } else if (story >= 24) {
      const d = (story - 24) * SPEED;
      const p = along(pathOut, d);
      if (!p.done)
        walker = { x: p.x, y: p.y, left: true, frame: Math.floor(d / 3) % 2 };
      else turnedIn = true;
    }
    // How long the newcomer has been sitting, or null while they aren't.
    const sat = sitting ? story - (this.satAt ??= story) : null;
    if (!sitting) this.satAt = null;
    const drawWalker = (w: NonNullable<typeof walker>) => {
      const x = Math.floor(w.x);
      const y = Math.floor(w.y);
      const bob = w.still ? 0 : w.frame ? 0 : 1;
      c.fillStyle = "rgba(0,0,0,0.35)";
      c.fillRect(x - 4, y, 8, 1);
      c.fillRect(x - 3, y + 1, 6, 1);
      c.drawImage(
        (w.left ? art.walkerLeft : art.walker)[w.still ? 0 : w.frame],
        x - 6,
        y - 16 - bob,
      );
    };
    if (walker && walker.y < fy - 6) drawWalker(walker);

    c.drawImage(art.tent, fx - 62, fy - 22, 26, 16);
    c.drawImage(art.tentViolet, fx + 34, fy - 20, 26, 16);
    if (turnedIn) {
      const k = 0.6 + 0.4 * Math.sin(T * 7);
      c.globalAlpha = k;
      c.fillStyle = PAL.y;
      c.fillRect(fx - 50, fy - 11, 3, 5);
      c.globalAlpha = k * 0.35;
      c.fillRect(fx - 53, fy - 6, 9, 2);
      c.globalAlpha = 1;
    }

    // String lights between poles outside the tents.
    const lx0 = fx - 68;
    const lx1 = fx + 66;
    const ly = fy - 34;
    c.fillStyle = "#3a2d2a";
    c.fillRect(lx0, ly, 1, 36);
    c.fillRect(lx1, ly, 1, 36);
    const span = Math.max(2, lx1 - lx0);
    for (let i = 0; i <= span; i++) {
      const t = i / span;
      const x = Math.floor(lx0 + (lx1 - lx0) * t);
      const y = Math.floor(ly + Math.sin(Math.PI * t) * 9);
      c.fillStyle = "#3a2d2a";
      c.fillRect(x, y, 1, 1);
      if (i % 5 === 2) {
        const lit = (Math.floor(T * 2) + i) % 7 !== 0;
        c.fillStyle = lit ? BULBS[((i / 5) % BULBS.length) | 0] : "#5a4a48";
        c.fillRect(x, y + 1, 1, 2);
      }
    }

    // Four travellers round the fire, chatting.
    const people = [
      [-24, -4],
      [-15, 4],
      [10, 4],
      [19, -4],
    ];
    people.forEach(([dx, dy], i) => {
      const x = fx + dx - 5;
      const y = fy + dy - 12;
      c.drawImage(
        art.faces[i][Math.floor(T / (1.7 + i * 0.4)) % 2],
        x,
        y - Math.round(Math.abs(Math.sin(T * 1.3 + i)) * 0.6),
      );
      c.drawImage(art.seated[i], x, y + 10);
    });
    if (sat !== null) {
      const x = seat[0] - 5;
      const y = fy + 3 - 12;
      const dip = sat < 0.25 ? 2 : sat < 0.45 ? 1 : 0;
      c.fillStyle = "rgba(0,0,0,0.3)";
      c.fillRect(x + 1, y + 14, 8, 1);
      c.drawImage(art.newFace[Math.floor(T / 1.9) % 2], x, y + dip);
      c.drawImage(art.newSeated, x, y + 10);
    }

    // The fire, its logs and its sparks.
    c.fillStyle = "#6e4632";
    c.fillRect(fx - 7, fy + 4, 14, 2);
    c.fillStyle = "#4a3028";
    c.fillRect(fx - 6, fy + 6, 12, 1);
    c.drawImage(art.fire[Math.floor(T * 6) % 2], fx - 12, fy - 17, 24, 22);
    if (Math.random() < 0.5)
      this.sparks.push({
        x: fx + (Math.random() - 0.5) * 6,
        y: fy - 12,
        vx: (Math.random() - 0.5) * 0.3,
        vy: -0.6 - Math.random() * 0.6,
        life: 1,
      });
    this.sparks = this.sparks.filter((p) => {
      p.x += p.vx + Math.sin(T * 3 + p.y * 0.2) * 0.15;
      p.y += p.vy;
      p.life -= 0.025;
      if (p.life <= 0) return false;
      c.fillStyle = p.life > 0.6 ? PAL.y : PAL.o;
      c.globalAlpha = Math.min(1, p.life * 1.5);
      c.fillRect(Math.floor(p.x), Math.floor(p.y), 1, 1);
      return true;
    });
    c.globalAlpha = 1;
    if (walker && walker.y >= fy - 6) drawWalker(walker);

    // Speech bubbles: one of the three people on the left talks about a plan in the list.
    const who = Math.floor(T / 3) % 4;
    const phase = T % 3;
    const talking = phase > 0.3 && phase < 2.6;
    if (talking) {
      const [dx, dy] = people[who];
      this.bubble(
        fx + dx - 6,
        fy + dy - 28,
        who < 3 ? art.icons[this.icons[who]] : art.heart,
      );
    }
    const slot = talking && who < 3 ? who : -1;
    if (slot !== this.lastSlot) {
      this.lastSlot = slot;
      this.onBubble?.(slot);
    }
    if (sat !== null && sat > 0.6 && sat < 3.2)
      this.bubble(seat[0] - 6, fy + 3 - 28, art.heart);

    // An arctic fox runs past, now and then.
    const foxTime = (T + 9) % 29;
    const foxX = Math.floor(W + 16 - foxTime * 24);
    if (foxX > -20 && foxX < W + 20) {
      const frame = Math.floor(T * 8) % 2;
      c.drawImage(art.fox[frame], foxX, H - 14 - (frame ? 1 : 0));
    }

    // Snow.
    c.fillStyle = PAL.w;
    for (const f of this.snow) {
      const y = Math.floor(((f.y * (H + 4) + T * (5 + f.s * 7)) % (H + 4)) - 2);
      const x = Math.floor(
        (((f.x * W + Math.sin(T * 0.7 + f.p * 6) * 3 - T * 1.5) % W) + W) % W,
      );
      c.globalAlpha = 0.35 + 0.45 * f.s;
      c.fillRect(x, y, 1, 1);
    }
    c.globalAlpha = 1;
  }
}
