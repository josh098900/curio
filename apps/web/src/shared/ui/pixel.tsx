import type { SVGProps } from "react";
import styles from "./pixel.module.css";
import { CAMPFIRE, PAL, pixelPaths, TENT } from "./sprites";

// Pixel art drawn as SVG, one unit to each art pixel, scaled up with crisp edges. All of it is
// decorative: it sits beside words that say the same, so screen readers skip it. Nothing here
// moves. The fire and the tent are the landing page's sprites, in its palette.

/** One-colour icons, in the text colour around them. */
const ICONS = {
  compass: [
    12,
    12,
    "M4 0h4v1h-4zM2 1h2v1h-2zM8 1h2v1h-2zM1 2h1v1h-1zM10 2h1v1h-1zM1 3h1v1h-1zM7 3h2v1h-2zM10 3h1v1h-1zM0 4h1v1h-1zM6 4h3v1h-3zM11 4h1v1h-1zM0 5h1v1h-1zM5 5h3v1h-3zM11 5h1v1h-1zM0 6h1v1h-1zM4 6h3v1h-3zM11 6h1v1h-1zM0 7h1v1h-1zM3 7h3v1h-3zM11 7h1v1h-1zM1 8h1v1h-1zM3 8h2v1h-2zM10 8h1v1h-1zM1 9h1v1h-1zM10 9h1v1h-1zM2 10h2v1h-2zM8 10h2v1h-2zM4 11h4v1h-4z",
  ],
  create: [
    12,
    12,
    "M1 0h10v1h-10zM0 1h1v1h-1zM11 1h1v1h-1zM0 2h1v1h-1zM5 2h2v1h-2zM11 2h1v1h-1zM0 3h1v1h-1zM5 3h2v1h-2zM11 3h1v1h-1zM0 4h1v1h-1zM5 4h2v1h-2zM11 4h1v1h-1zM0 5h1v1h-1zM2 5h8v1h-8zM11 5h1v1h-1zM0 6h1v1h-1zM2 6h8v1h-8zM11 6h1v1h-1zM0 7h1v1h-1zM5 7h2v1h-2zM11 7h1v1h-1zM0 8h1v1h-1zM5 8h2v1h-2zM11 8h1v1h-1zM0 9h1v1h-1zM5 9h2v1h-2zM11 9h1v1h-1zM0 10h1v1h-1zM11 10h1v1h-1zM1 11h10v1h-10z",
  ],
  plans: [
    12,
    12,
    "M2 0h1v1h-1zM9 0h1v1h-1zM2 1h1v1h-1zM9 1h1v1h-1zM0 2h12v1h-12zM0 3h1v1h-1zM11 3h1v1h-1zM0 4h12v1h-12zM0 5h1v1h-1zM11 5h1v1h-1zM0 6h1v1h-1zM2 6h2v1h-2zM5 6h2v1h-2zM8 6h2v1h-2zM11 6h1v1h-1zM0 7h1v1h-1zM11 7h1v1h-1zM0 8h1v1h-1zM2 8h2v1h-2zM5 8h2v1h-2zM11 8h1v1h-1zM0 9h1v1h-1zM11 9h1v1h-1zM0 10h1v1h-1zM11 10h1v1h-1zM0 11h12v1h-12z",
  ],
  profile: [
    12,
    12,
    "M4 0h4v1h-4zM3 1h1v1h-1zM8 1h1v1h-1zM3 2h1v1h-1zM8 2h1v1h-1zM3 3h1v1h-1zM8 3h1v1h-1zM3 4h1v1h-1zM8 4h1v1h-1zM4 5h4v1h-4zM2 7h8v1h-8zM1 8h1v1h-1zM10 8h1v1h-1zM0 9h1v1h-1zM11 9h1v1h-1zM0 10h1v1h-1zM11 10h1v1h-1zM0 11h12v1h-12z",
  ],
  bell: [
    12,
    12,
    "M5 0h2v1h-2zM4 1h4v1h-4zM3 2h2v1h-2zM7 2h2v1h-2zM2 3h2v1h-2zM8 3h2v1h-2zM2 4h1v1h-1zM9 4h1v1h-1zM2 5h1v1h-1zM9 5h1v1h-1zM2 6h1v1h-1zM9 6h1v1h-1zM1 7h2v1h-2zM9 7h2v1h-2zM0 8h2v1h-2zM10 8h2v1h-2zM0 9h12v1h-12zM4 10h1v1h-1zM7 10h1v1h-1zM5 11h2v1h-2z",
  ],
  google: [
    12,
    11,
    "M3 0h6v1h-6zM1 1h3v1h-3zM8 1h3v1h-3zM0 2h2v1h-2zM10 2h1v1h-1zM0 3h2v1h-2zM0 4h2v1h-2zM0 5h2v1h-2zM6 5h6v1h-6zM0 6h2v1h-2zM6 6h6v1h-6zM0 7h2v1h-2zM10 7h2v1h-2zM0 8h2v1h-2zM10 8h2v1h-2zM1 9h3v1h-3zM8 9h3v1h-3zM3 10h6v1h-6z",
  ],
  tick: [
    8,
    8,
    "M6 1h2v1h-2zM5 2h2v1h-2zM0 3h1v1h-1zM4 3h2v1h-2zM0 4h2v1h-2zM3 4h2v1h-2zM1 5h3v1h-3zM2 6h1v1h-1z",
  ],
} as const;

export type PixelIconName = keyof typeof ICONS;

export function PixelIcon({ name }: { name: PixelIconName }) {
  const [width, height, path] = ICONS[name];
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      shapeRendering="crispEdges"
      className={styles.icon}
    >
      <path fill="currentColor" d={path} />
    </svg>
  );
}

/** A pine, lit on its left, in the theme's colours: green at night, a silhouette at dusk. */
const PINE = [
  "....p....",
  "...lpp...",
  "..lpppp..",
  "...lpp...",
  "..lpppp..",
  ".lpppppp.",
  "..lpppp..",
  ".lpppppp.",
  "lpppppppp",
  "....t....",
  "....t....",
];
const PINE_COLOURS: Record<string, string> = {
  p: styles.pine,
  l: styles.pineLit,
  t: styles.trunk,
};

/** A sprite as SVG, one path per colour, each painted by `paint`. */
function Art({
  rows,
  paint,
  className,
}: {
  rows: string[];
  paint: (letter: string) => SVGProps<SVGPathElement>;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${Math.max(...rows.map((row) => row.length))} ${rows.length}`}
      shapeRendering="crispEdges"
      className={`${styles.art} ${className ?? ""}`}
    >
      {pixelPaths(rows).map(([letter, path]) => (
        <path key={letter} d={path} {...paint(letter)} />
      ))}
    </svg>
  );
}

const inPalette = (letter: string) => ({ fill: PAL[letter] });

/** The campfire: the wordmark's mark, and the fire on the ground at the foot of a page. */
export function Fire({ className }: { className?: string }) {
  return <Art rows={CAMPFIRE[0]} paint={inPalette} className={className} />;
}

/** A tent, its door lit by the fire. */
export function Tent({ className }: { className?: string }) {
  return <Art rows={TENT[0]} paint={inPalette} className={className} />;
}

export function Pine({ className }: { className?: string }) {
  return (
    <Art
      rows={PINE}
      paint={(letter) => ({ className: PINE_COLOURS[letter] })}
      className={className}
    />
  );
}
