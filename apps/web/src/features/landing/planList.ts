import { SAMPLE_PLANS, type SamplePlan } from "./samples";

// What happens on the landing page's list of sample plans: every few seconds someone joins one, and
// every fourth time a new plan arrives instead and its title is typed in.
const NEW_PLAN_EVERY = 4;
const PLANS_SHOWN = 3;
/** How many turns a plan is marked as new for. */
const NEW_FOR = 3;

export type ListedPlan = SamplePlan & {
  /** The turn it arrived in, or null for the plans there from the start. */
  arrivedIn: number | null;
};

export type PlanList = {
  plans: ListedPlan[];
  /** How many times something has happened. */
  turn: number;
  /** The next sample plan to arrive, counting on past the last one. */
  nextSample: number;
  /** The title of the plan someone has just joined. */
  justJoined: string | null;
  /** The title being typed in. */
  typing: { title: string; lettersShown: number } | null;
};

type PlanListAction =
  /** `random`, from 0 to 1, picks whose plan is joined, so the reducer stays pure. */
  | { type: "turn"; random: number }
  | { type: "typeLetter" }
  | { type: "settle" };

const [first, second, third] = SAMPLE_PLANS;

export const STARTING_LIST: PlanList = {
  plans: [second, third, first].map((plan) => ({ ...plan, arrivedIn: null })),
  turn: 0,
  nextSample: PLANS_SHOWN,
  justJoined: null,
  typing: null,
};

export function updatePlanList(
  list: PlanList,
  action: PlanListAction,
): PlanList {
  switch (action.type) {
    case "settle":
      return { ...list, justJoined: null };
    case "typeLetter":
      return typeLetter(list);
    case "turn": {
      // Nothing else happens until a new plan's title is all there.
      if (list.typing) return list;
      const next = { ...list, turn: list.turn + 1 };
      return next.turn % NEW_PLAN_EVERY === 0
        ? addPlan(next)
        : joinPlan(next, action.random);
    }
  }
}

function typeLetter(list: PlanList): PlanList {
  if (!list.typing) return list;
  const { title, lettersShown } = list.typing;
  const finished = lettersShown === title.length;
  return {
    ...list,
    typing: finished ? null : { title, lettersShown: lettersShown + 1 },
  };
}

/** Puts the next sample plan that isn't already listed at the top, and drops the last. */
function addPlan(list: PlanList): PlanList {
  const listed = new Set(list.plans.map((plan) => plan.title));
  const sampleAt = (position: number) =>
    SAMPLE_PLANS[position % SAMPLE_PLANS.length];
  let position = list.nextSample;
  while (listed.has(sampleAt(position).title)) position++;
  const plan = sampleAt(position);
  return {
    ...list,
    nextSample: position + 1,
    plans: [
      { ...plan, arrivedIn: list.turn },
      ...list.plans.slice(0, PLANS_SHOWN - 1),
    ],
    typing: { title: plan.title, lettersShown: 0 },
  };
}

function joinPlan(list: PlanList, random: number): PlanList {
  const open = list.plans.filter((plan) => plan.spacesLeft > 0);
  if (!open.length) return list;
  const joined = open[Math.floor(random * open.length)];
  return {
    ...list,
    justJoined: joined.title,
    plans: list.plans.map((plan) =>
      plan === joined
        ? { ...plan, going: plan.going + 1, spacesLeft: plan.spacesLeft - 1 }
        : plan,
    ),
  };
}

/** Whether a plan arrived in the last few turns. */
export const arrivedLately = (plan: ListedPlan, turn: number) =>
  plan.arrivedIn !== null && turn - plan.arrivedIn < NEW_FOR;

/** What the list says about a plan's places: the spaces once few are left, else who's going. */
export function placesOf({ going, spacesLeft }: ListedPlan): {
  text: string;
  kind: "full" | "spaces" | "going";
} {
  if (spacesLeft === 0) return { text: "Full", kind: "full" };
  if (spacesLeft === 1) return { text: "1 space left", kind: "spaces" };
  if (spacesLeft === 2) return { text: "2 spaces left", kind: "spaces" };
  return { text: `${going} going`, kind: "going" };
}
