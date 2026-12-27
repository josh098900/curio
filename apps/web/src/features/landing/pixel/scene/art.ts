import { frames, PLAN_ICONS, type PlanIcon } from "../sprites";

type Look = { hair: string; skin: string; top: string };

/** The four travellers already at the fire, and where each sits from its foot. */
export const TRAVELLERS: (Look & { seat: { x: number; y: number } })[] = [
  { hair: "#2b2140", skin: "#b07a4f", top: "#ffd23f", seat: { x: -24, y: -4 } },
  { hair: "#ffd23f", skin: "#ffd3a8", top: "#5fd97a", seat: { x: -15, y: 4 } },
  { hair: "#6e4632", skin: "#e8b48a", top: "#ff7eb6", seat: { x: 10, y: 4 } },
  { hair: "#4a3028", skin: "#ffd3a8", top: "#a47bff", seat: { x: 19, y: -4 } },
];
const NEWCOMER: Look = { hair: "#ff5a5f", skin: "#ffd3a8", top: "#4fb0ff" };

/** Someone sitting: their head, which has two frames, and their body. */
const sitting = ({ hair, skin, top }: Look) => ({
  head: frames("face", `H:${hair},F:${skin},T:${top}`),
  body: frames("sit", `T:${top},F:${skin}`)[0],
});

/** Every sprite the scene draws. */
export function loadArt() {
  return {
    van: frames("van")[0],
    orangeTent: frames("tent")[0],
    violetTent: frames("tent", "o:#a47bff,y:#cdb8ff")[0],
    fire: frames("campfire"),
    fox: frames("fox", "", true),
    travellers: TRAVELLERS.map(sitting),
    newcomer: {
      ...sitting(NEWCOMER),
      walkingRight: frames("traveller"),
      walkingLeft: frames("traveller", "", true),
    },
    heart: frames("heart")[0],
    planIcons: Object.fromEntries(
      PLAN_ICONS.map((name) => [name, frames(name)[0]]),
    ) as Record<PlanIcon, HTMLCanvasElement>,
  };
}

export type Art = ReturnType<typeof loadArt>;
