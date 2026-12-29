// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

// Reads the theme as shipped, so a colour change that breaks contrast fails here before axe sees it.
const css = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
// Only the colours: the type and spacing that follow them name tokens next/font defines.
const [colourPart] = css.split("/* ---------- Type, spacing and shape");
// A theme file without the night block fails here, rather than checking the day colours twice.
const [dayPart, nightPart] = colourPart!.split(
  "@media (prefers-color-scheme: dark)",
) as [string, string];

/** Each token's value as written: a hex colour, or another token by `var(--name)`. */
function declared(block: string) {
  const found: Record<string, string> = {};
  for (const [, name, value] of block.matchAll(
    /--([a-z0-9-]+):\s*(#[0-9a-f]{6}\b|var\(--[a-z0-9-]+\))/gi,
  ))
    found[name] = value;
  return found;
}

/** The theme's hex colours, with each `var(--name)` followed to the colour it names. */
function resolved(tokens: Record<string, string>) {
  const hex = (name: string, seen: string[]): string | undefined => {
    const ref = /^var\(--(.+)\)$/.exec(tokens[name] ?? "")?.[1];
    if (!ref) return tokens[name];
    return seen.includes(ref) ? undefined : hex(ref, [...seen, name]);
  };
  return Object.fromEntries(
    Object.keys(tokens).map((name) => [name, hex(name, [])]),
  );
}

const dayTokens = declared(dayPart);
const day = resolved(dayTokens);
// The night theme overrides the roles; the rest, such as the campfire palette, are shared.
const night = resolved({ ...dayTokens, ...declared(nightPart) });

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const KINDS = ["going-out", "food", "day-trips", "outdoors", "chilled"];
// What text and the focus ring sit on: the page, panels, quiet fills, inputs and the tab bar.
const GROUNDS = ["bg", "surface", "well", "field", "tab-bar"];

// [foreground, background]: text needs 4.5:1; large text, icons, borders and the focus ring 3:1.
const TEXT = [
  ...["text", "text2"].flatMap((fg) => GROUNDS.map((bg) => [fg, bg])),
  ["text", "tint"],
  ["on-accent", "accent"],
  ["on-accent", "accent-light"], // the primary button under the pointer
  ["on-tint", "tint"],
  ["err", "bg"],
  ["err", "surface"],
  ["err", "field"],
  ["on-err", "err"],
  ["warn", "bg"],
  ["warn", "surface"],
  ["on-toast", "toast"],
  ["on-bar", "bar"], // the wordmark, and desktop's destinations
  ["on-ground", "ground"], // the legal links at the foot of signed-out pages
  ["bg", "focus"], // "You're here" on the map
  // An activity's card, where the focus ring and the buttons' edges are in the text's colour too.
  ...KINDS.map((kind) => [`on-cat-${kind}`, `cat-${kind}`]),
];
const NON_TEXT = [
  ["text3", "bg"],
  ["text3", "surface"],
  ["input", "field"],
  ["input", "surface"],
  ["input", "bg"],
  ...GROUNDS.map((bg) => ["focus", bg]),
  // Where the focus colour would fade into a dark bar, the ring takes the bar's own colour.
  ["bar-focus", "bar"],
  ["bar-focus", "ground"],
  ["verified", "bg"],
  ["verified", "surface"],
  ["verified", "tint"],
  ["on-verified", "verified"],
];

// The landing page's campfire (S01), the same in both themes; the night theme reuses it.
const CAMP_TEXT = [
  ...["camp-text", "camp-text2", "camp-text3", "camp-gold"].flatMap((fg) =>
    ["camp-ink", "camp-sky", "camp-wood", "camp-wood-deep"].map((bg) => [
      fg,
      bg,
    ]),
  ),
  ["camp-text", "camp-ground"],
  ["camp-mint", "camp-wood"],
  ["camp-mint", "camp-wood-deep"],
  ["camp-muted", "camp-wood"],
  ["camp-muted", "camp-wood-deep"],
  ["on-camp-flame", "camp-flame"],
  ["on-camp-rose", "camp-rose"],
  ...["camp-note-text", "camp-note-text2"].flatMap((fg) =>
    [
      "camp-paper",
      "camp-note-1",
      "camp-note-2",
      "camp-note-3",
      "camp-note-4",
    ].map((bg) => [fg, bg]),
  ),
  ["camp-note-accent", "camp-paper"],
  // A count that has just changed, the button under the pointer and Sign in under it.
  ["camp-mint", "camp-wood-edge"],
  ["camp-gold", "camp-wood-edge"],
  ["camp-muted", "camp-wood-edge"],
  ["on-camp-flame", "camp-flame-light"],
  ["camp-wood-edge", "camp-text"],
  // The deleted-account banner, and the example card in each kind of plan.
  ["camp-text", "camp-tint"],
  ["camp-mint", "camp-tint"],
  ...KINDS.map((kind) => [`on-camp-${kind}`, `camp-${kind}`]),
];

function expectContrast(
  theme: Record<string, string | undefined>,
  [fg, bg]: string[],
  least: number,
) {
  expect(theme[fg], `--${fg} is a hex colour`).toMatch(/^#/);
  expect(theme[bg], `--${bg} is a hex colour`).toMatch(/^#/);
  expect(contrast(theme[fg]!, theme[bg]!)).toBeGreaterThanOrEqual(least);
}

describe.each([
  ["day", day],
  ["night", night],
])("NF-A11Y-03 the %s theme's contrast", (_, theme) => {
  test.each(TEXT)("text %s on %s is at least 4.5:1", (fg, bg) =>
    expectContrast(theme, [fg, bg], 4.5),
  );

  test.each(NON_TEXT)("%s on %s is at least 3:1", (fg, bg) =>
    expectContrast(theme, [fg, bg], 3),
  );

  // By day the flame is close to the page, so the button's dark edge carries its boundary.
  test.each(["bg", "surface"])(
    "the primary button stands out from %s by its fill or its edge, at least 3:1",
    (bg) => {
      expect(
        Math.max(
          contrast(theme.accent!, theme[bg]!),
          contrast(theme.edge!, theme[bg]!),
        ),
      ).toBeGreaterThanOrEqual(3);
    },
  );
});

describe("NF-A11Y-03 the campfire's contrast (S01, and the night theme's palette)", () => {
  test.each(CAMP_TEXT)("text %s on %s is at least 4.5:1", (fg, bg) =>
    expectContrast(day, [fg, bg], 4.5),
  );
});

test("NF-A11Y-03 every token a theme names by var() is a colour the file defines", () => {
  for (const theme of [day, night])
    for (const [name, value] of Object.entries(theme))
      expect(value, `--${name} resolves to a hex colour`).toMatch(/^#/);
});
