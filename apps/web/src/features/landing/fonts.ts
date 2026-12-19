import { Silkscreen } from "next/font/google";

// S01's small labels, in a third pixel face only the landing page uses, served by next/font from
// Curio itself like the app's other two (src/shared/theme/fonts.ts): the browser never asks Google,
// and the CSP's font-src 'self' holds. Latin covers Icelandic place names, so it's the only subset.
const label = Silkscreen({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-camp-label",
});

export const campFonts = label.variable;
