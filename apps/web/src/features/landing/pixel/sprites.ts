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
  mug: [["wwww..", "kyyykk", "kyyyk.", "kyyykk", "kkkk.."]],
  iceCave: [["...k...", "..kwk..", ".kwcck.", "kccccck", "kkkkkkk"]],
  car: [["..kkkk..", ".kckkck.", "koooooyk", "kkkkkkkk", ".kk..kk."]],
  star: [["..y..", ".yyy.", "yywyy", ".yyy.", "..y.."]],
  hotSpring: [[".l..l...", "l..l..l.", "kcccccck", ".kbbbbk.", "..kkkk.."]],
  hotDog: [["..kkkk..", ".knnnnk.", "kyrrrryk", ".knnnnk.", "..kkkk.."]],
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

/** The icons a plan can have, in the list and in the scene's speech bubbles. */
export const PLAN_ICONS = [
  "mug",
  "car",
  "star",
  "iceCave",
  "hotSpring",
  "hotDog",
] as const satisfies SpriteName[];
export type PlanIcon = (typeof PLAN_ICONS)[number];

const EMPTY = ".";

// The fox runs across snow, so it gets a dark outline to stand out.
const hasOutline = (name: SpriteName) => name === "fox";

const widthOf = (rows: string[]) => Math.max(...rows.map((row) => row.length));

/** A sprite's size in art pixels, outline included, without touching the DOM. */
export function spriteSize(name: SpriteName) {
  const rows = SPRITES[name][0];
  const border = hasOutline(name) ? 1 : 0;
  return {
    width: widthOf(rows) + 2 * border,
    height: rows.length + 2 * border,
  };
}

/** The empty pixels that touch the sprite, some of them just outside its grid. */
function outlineOf(rows: string[]) {
  const isFilled = (x: number, y: number) => (rows[y]?.[x] ?? EMPTY) !== EMPTY;
  const outline: { x: number; y: number }[] = [];
  for (let y = -1; y <= rows.length; y++)
    for (let x = -1; x <= widthOf(rows); x++) {
      const touching =
        isFilled(x - 1, y) ||
        isFilled(x + 1, y) ||
        isFilled(x, y - 1) ||
        isFilled(x, y + 1);
      if (touching && !isFilled(x, y)) outline.push({ x, y });
    }
  return outline;
}

/** Draws one frame of a sprite on a canvas of its own. */
function bake(
  rows: string[],
  {
    recolour,
    mirrored,
    outlined,
  }: { recolour: Record<string, string>; mirrored: boolean; outlined: boolean },
) {
  const border = outlined ? 1 : 0;
  const canvas = document.createElement("canvas");
  canvas.width = widthOf(rows) + 2 * border;
  canvas.height = rows.length + 2 * border;
  const context = canvas.getContext("2d");
  if (!context) return canvas;

  const paint = (x: number, y: number, colour: string) => {
    const column = x + border;
    context.fillStyle = colour;
    context.fillRect(
      mirrored ? canvas.width - 1 - column : column,
      y + border,
      1,
      1,
    );
  };
  if (outlined) for (const { x, y } of outlineOf(rows)) paint(x, y, PAL.k);
  rows.forEach((row, y) =>
    [...row].forEach((letter, x) => {
      if (letter !== EMPTY) paint(x, y, recolour[letter] ?? PAL[letter]);
    }),
  );
  return canvas;
}

const baked = new Map<string, HTMLCanvasElement[]>();

/**
 * A sprite's frames as canvases, baked on first use. `swap` recolours palette letters, as
 * "T:#ff7eb6,F:#ffd3a8".
 */
export function frames(name: SpriteName, swap = "", mirrored = false) {
  const key = `${name}|${swap}|${mirrored}`;
  const existing = baked.get(key);
  if (existing) return existing;
  const recolour = Object.fromEntries(
    swap
      .split(",")
      .filter(Boolean)
      .map((pair) => pair.split(":")),
  );
  const canvases = SPRITES[name].map((rows) =>
    bake(rows, { recolour, mirrored, outlined: hasOutline(name) }),
  );
  baked.set(key, canvases);
  return canvases;
}
