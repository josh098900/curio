// The landing page's pixel art: each sprite is rows of palette letters, baked once into small
// canvases that are drawn scaled up with smoothing off. Decorative only. The palette, the campfire
// and the tent are shared with the app's SVG art.
import { CAMPFIRE, PAL, TENT } from "@/shared/ui/sprites";

const travellerTop = [
  "....kkkk....",
  "...krrrrk...",
  "..krrrrrrkk.",
  "..khhsssk...",
  "..khsskssk..",
  "...ksssssk..",
  "....kssk....",
  ".kkkkbbbk...",
  "konokbbbbk..",
  "koookbbsbk..",
  "koookbbbbk..",
  "konokbbbk...",
];

const SPRITES = {
  traveller: [
    [
      ...travellerTop,
      ".kkkkBBBk...",
      "....kBkBk...",
      "....kNkNk...",
      "....kk.kk...",
    ],
    [
      ...travellerTop,
      ".kkkkBBBk...",
      "...kBk.kBk..",
      "..kNk...kNk.",
      "..kk.....kk.",
    ],
  ],
  campfire: CAMPFIRE,
  heart: [[".kk.kk.", "kwrkrrk", "krrrrrk", ".krrrk.", "..krk..", "...k..."]],
  pin: [
    [
      "..kkkkk..",
      ".krrrrrk.",
      "krrwwrrrk",
      "krwwwwrrk",
      "krrwwrrrk",
      "krrrrrrrk",
      ".krrrrrk.",
      "..krrrk..",
      "..krrrk..",
      "...krk...",
      "...krk...",
      "....k....",
    ],
  ],
  face: [
    [
      "..kkkkkk..",
      ".kHHHHHHk.",
      "kHHHHHHHHk",
      "kHFFFFFFHk",
      "kFFkFFkFFk",
      "kFFFFFFFFk",
      ".kFFkkFFk.",
      "..kFFFFk..",
      ".kTTTTTTk.",
      "kTTTTTTTTk",
    ],
    [
      "..kkkkkk..",
      ".kHHHHHHk.",
      "kHHHHHHHHk",
      "kHFFFFFFHk",
      "kFFFFFFFFk",
      "kFFkFFkFFk",
      ".kFFkkFFk.",
      "..kFFFFk..",
      ".kTTTTTTk.",
      "kTTTTTTTTk",
    ],
  ],
  tent: TENT,
  sit: [["kFTTTTTTFk", ".kXXXXXXk.", "kXXXkkXXXk", ".kk....kk."]],
  van: [
    [
      "...kkkkkkkkkkkkk......",
      "..kwwwwwwwwwwwwwk.....",
      "..kwcckwcckwcckwwk....",
      "..kwcckwcckwcckwccwk..",
      ".kwwwwwwwwwwwwwwwwwwk.",
      "koooooooooooooooooooyk",
      "koooooooooooooooooooyk",
      "kwwwwwwwwwwwwwwwwwwwwk",
      "kkkkkkkkkkkkkkkkkkkkkk",
      "..kmmk.........kmmk...",
      "..kkkk.........kkkk...",
    ],
  ],
  imug: [["wwww..", "kyyykk", "kyyyk.", "kyyykk", "kkkk.."]],
  iice: [["...k...", "..kwk..", ".kwcck.", "kccccck", "kkkkkkk"]],
  icar: [["..kkkk..", ".kckkck.", "koooooyk", "kkkkkkkk", ".kk..kk."]],
  istar: [["..y..", ".yyy.", "yywyy", ".yyy.", "..y.."]],
  ihot: [[".l..l...", "l..l..l.", "kcccccck", ".kbbbbk.", "..kkkk.."]],
  ifood: [["..kkkk..", ".knnnnk.", "kyrrrryk", ".knnnnk.", "..kkkk.."]],
  fox: [
    [
      "........w.w.",
      "........wwww",
      "ww.....wwkww",
      "lwwwwwwwwwwk",
      ".lwwwwwwwl..",
      "..w.w..w.w..",
    ],
    [
      "........w.w.",
      "........wwww",
      "ww.....wwkww",
      "lwwwwwwwwwwk",
      ".lwwwwwwwl..",
      ".w...ww...w.",
    ],
  ],
} satisfies Record<string, string[][]>;

export type SpriteName = keyof typeof SPRITES;

// The fox runs across snow, so it gets a dark outline to stand out.
const outlined = (name: SpriteName) => name === "fox";

/** A sprite's size in art pixels, outline included, without touching the DOM. */
export function spriteSize(name: SpriteName) {
  const rows = SPRITES[name][0];
  const pad = outlined(name) ? 2 : 0;
  return {
    width: Math.max(...rows.map((r) => r.length)) + pad,
    height: rows.length + pad,
  };
}

const filled = (rows: string[], i: number, j: number) => {
  const ch = rows[j]?.[i];
  return !!ch && ch !== ".";
};

function bake(
  rows: string[],
  swap: Record<string, string>,
  flip: boolean,
  outline: boolean,
) {
  const w0 = Math.max(...rows.map((r) => r.length));
  const h0 = rows.length;
  const o = outline ? 1 : 0;
  const w = w0 + 2 * o;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h0 + 2 * o;
  const x = canvas.getContext("2d");
  if (!x) return canvas;
  const at = (i: number) => (flip ? w - 1 - i : i);
  if (outline) {
    x.fillStyle = PAL.k;
    for (let j = -1; j <= h0; j++)
      for (let i = -1; i <= w0; i++) {
        if (filled(rows, i, j)) continue;
        const touching =
          filled(rows, i - 1, j) ||
          filled(rows, i + 1, j) ||
          filled(rows, i, j - 1) ||
          filled(rows, i, j + 1);
        if (touching) x.fillRect(at(i + 1), j + 1, 1, 1);
      }
  }
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === ".") continue;
      x.fillStyle = swap[ch] ?? PAL[ch];
      x.fillRect(at(i + o), j + o, 1, 1);
    }
  });
  return canvas;
}

const baked = new Map<string, HTMLCanvasElement[]>();

/**
 * A sprite's frames as canvases, baked on first use. `swap` recolours palette letters, as
 * "T:#ff7eb6,F:#ffd3a8".
 */
export function frames(name: SpriteName, swap = "", flip = false) {
  const key = `${name}|${swap}|${flip}`;
  let found = baked.get(key);
  if (!found) {
    const colours = Object.fromEntries(
      swap
        .split(",")
        .filter(Boolean)
        .map((pair) => pair.split(":")),
    );
    found = SPRITES[name].map((rows) =>
      bake(rows, colours, flip, outlined(name)),
    );
    baked.set(key, found);
  }
  return found;
}
