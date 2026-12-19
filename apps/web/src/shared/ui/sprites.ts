// Pixel art as rows of palette letters ("." is empty), shared by the landing page's canvas scene
// and the app's still SVG art (pixel.tsx), so each sprite is drawn once. Decorative only.

/** The art's palette. */
export const PAL: Record<string, string> = {
  k: "#2b2140",
  w: "#fff7ea",
  r: "#ff5a5f",
  o: "#ff8a3d",
  y: "#ffd23f",
  b: "#4fb0ff",
  B: "#3d6fd0",
  c: "#a8ecf7",
  n: "#b07a4f",
  N: "#6e4632",
  s: "#ffd3a8",
  h: "#4a3028",
  l: "#d6d0e0",
  m: "#9a92b0",
  H: "#4a3028",
  F: "#ffd3a8",
  T: "#4fb0ff",
  X: "#3d6fd0",
};

/** The campfire, in two frames; the app shows the first, still. */
export const CAMPFIRE = [
  [
    ".....y......",
    "....yo......",
    "....yoo.y...",
    "...yooo.o...",
    "..yoorroo...",
    "..yorrrro...",
    "..oorryroo..",
    "...orryro...",
    ".NnNnNnNnN..",
    "NnNnNnNnNnN.",
    ".kkkkkkkkk..",
  ],
  [
    "......y.....",
    "......oy....",
    "...y.ooy....",
    "...o.oooy...",
    "...oorrooy..",
    "...orrrroy..",
    "..oorwyrroo.",
    "...orryro...",
    ".NnNnNnNnN..",
    "NnNnNnNnNnN.",
    ".kkkkkkkkk..",
  ],
];

export const TENT = [
  [
    "......k......",
    ".....kok.....",
    "....kooyk....",
    "...koooyyk...",
    "..kookkyyyk..",
    ".kookkkkyyyk.",
    "kookkkkkkyyyk",
    "kkkkkkkkkkkkk",
  ],
];

/**
 * Each letter's pixels as one SVG path, a rectangle per run along a row: one unit to an art pixel.
 */
export function pixelPaths(rows: string[]): [letter: string, path: string][] {
  const paths = new Map<string, string>();
  rows.forEach((row, y) => {
    for (const { 0: run, index: x } of row.matchAll(/([^.])\1*/g))
      paths.set(
        run[0],
        `${paths.get(run[0]) ?? ""}M${x} ${y}h${run.length}v1h-${run.length}z`,
      );
  });
  return [...paths];
}
