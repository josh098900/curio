// S01's list of sample plans: what each turn changes.
import { describe, expect, it } from "vitest";
import {
  arrivedLately,
  placesOf,
  STARTING_LIST,
  updatePlanList,
  type PlanList,
} from "./planList";

const turn = (list: PlanList, random = 0) =>
  updatePlanList(list, { type: "turn", random });
/** Types until the new plan's title is all there. */
function finishTyping(list: PlanList) {
  while (list.typing) list = updatePlanList(list, { type: "typeLetter" });
  return list;
}
const turns = (count: number) => {
  let list = STARTING_LIST;
  for (let taken = 0; taken < count; taken++) list = finishTyping(turn(list));
  return list;
};

describe("S01's list of sample plans", () => {
  it("has someone join a plan each turn, the one the random number picks", () => {
    const [harbour, , walk] = STARTING_LIST.plans;
    const joinedFirst = turn(STARTING_LIST, 0);
    expect(joinedFirst.justJoined).toBe(harbour.title);
    expect(joinedFirst.plans[0]).toMatchObject({ going: 5, spacesLeft: 3 });
    expect(turn(STARTING_LIST, 0.99).justJoined).toBe(walk.title);
    expect(
      updatePlanList(joinedFirst, { type: "settle" }).justJoined,
    ).toBeNull();
  });

  it("never has anyone join a full plan", () => {
    const full = {
      ...STARTING_LIST,
      plans: STARTING_LIST.plans.map((plan) => ({ ...plan, spacesLeft: 0 })),
    };
    expect(turn(full).plans).toEqual(full.plans);
    expect(turn(full).justJoined).toBeNull();
  });

  it("adds a plan every fourth turn, typed in letter by letter while the list waits", () => {
    const list = turn(turns(3));
    expect(list.plans).toHaveLength(3);
    const [added] = list.plans;
    expect(added.title).toBe("Ice cave tour, shared ride");
    expect(list.typing).toEqual({ title: added.title, lettersShown: 0 });
    expect(turn(list)).toBe(list);
    const typed = updatePlanList(list, { type: "typeLetter" });
    expect(typed.typing?.lettersShown).toBe(1);
    expect(finishTyping(list).typing).toBeNull();
  });

  it("marks an added plan as new for three turns, and never lists one twice", () => {
    expect(turns(3).plans.some((plan) => arrivedLately(plan, 3))).toBe(false);
    const { plans } = turns(4);
    expect([4, 5, 6, 7].map((now) => arrivedLately(plans[0], now))).toEqual([
      true,
      true,
      true,
      false,
    ]);
    for (let count = 4; count <= 60; count += 4) {
      const titles = turns(count).plans.map((plan) => plan.title);
      expect(new Set(titles).size).toBe(3);
    }
  });

  it("says how many are going until two spaces or fewer are left", () => {
    const [plan] = STARTING_LIST.plans;
    const textWith = (spacesLeft: number) =>
      placesOf({ ...plan, spacesLeft }).text;
    expect([3, 2, 1, 0].map(textWith)).toEqual([
      "4 going",
      "2 spaces left",
      "1 space left",
      "Full",
    ]);
  });
});
