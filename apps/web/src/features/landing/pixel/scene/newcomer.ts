import type { Frame, Point } from "./frame";

// The newcomer's story, which starts again every 36 seconds: a van drops them off, they walk to the
// fire, sit with the others, then turn in for the night. Times are in seconds from its start.
const STORY_LASTS = 36;
const VAN_STOPS_AT = 7;
const HOPS_OUT_AT = 7.6;
const WALKS_IN_AT = 8.1;
const VAN_LEAVES_AT = 10.5;
const VAN_GONE_AT = 16.5;
const TURNS_IN_AT = 24;

const VAN_LENGTH = 26;
/** Art pixels a second. */
const WALKING_SPEED = 13;

export const storyTime = ({ seconds }: Frame) => seconds % STORY_LASTS;

/** The lane beside the camp, where the van stops and the newcomer walks down. */
const laneX = ({ fire }: Frame) => Math.max(9, fire.x - 81);

/** Where the newcomer sits. */
export const newcomersSeat = ({ fire }: Frame): Point => ({
  x: fire.x - 33,
  y: fire.y + 5,
});

/** Where the van is and whether it's moving, or null while it's out of sight. */
export function vanAt(frame: Frame): { x: number; moving: boolean } | null {
  const story = storyTime(frame);
  const stop = laneX(frame) - 9;
  if (story < VAN_STOPS_AT) {
    const share = story / VAN_STOPS_AT;
    const slowingDown = 1 - (1 - share) * (1 - share);
    return {
      x: Math.floor(-VAN_LENGTH + (stop + VAN_LENGTH) * slowingDown),
      moving: share < 0.97,
    };
  }
  if (story < VAN_LEAVES_AT) return { x: stop, moving: false };
  if (story < VAN_GONE_AT) {
    const share = (story - VAN_LEAVES_AT) / (VAN_GONE_AT - VAN_LEAVES_AT);
    const wayOut = frame.width + 30 - stop;
    return { x: Math.floor(stop + wayOut * share * share), moving: true };
  }
  return null;
}

export type Walker = Point & {
  facingLeft: boolean;
  /** Which of the two walking frames to draw. */
  stride: number;
  /** In the air, getting out of the van. */
  hopping: boolean;
};

export type Newcomer =
  | { doing: "riding" | "sitting" | "sleeping" }
  | { doing: "walking"; walker: Walker };

export function newcomerAt(frame: Frame): Newcomer {
  const { horizon, fire } = frame;
  const story = storyTime(frame);
  const lane = laneX(frame);
  const seat = newcomersSeat(frame);
  const roadside = horizon + 6;

  if (story < HOPS_OUT_AT) return { doing: "riding" };
  if (story < WALKS_IN_AT) {
    const share = (story - HOPS_OUT_AT) / (WALKS_IN_AT - HOPS_OUT_AT);
    const jump = Math.round(Math.sin(Math.PI * share) * 3);
    return {
      doing: "walking",
      walker: {
        x: lane,
        y: roadside - jump,
        facingLeft: false,
        stride: 0,
        hopping: true,
      },
    };
  }
  if (story < TURNS_IN_AT) {
    // Down the lane, then along the front of the camp.
    const wayIn = [
      { x: lane, y: roadside },
      { x: lane, y: fire.y + 10 },
      { x: seat.x, y: fire.y + 10 },
      seat,
    ];
    const walker = walkAlong(wayIn, story - WALKS_IN_AT);
    return walker ? { doing: "walking", walker } : { doing: "sitting" };
  }
  const toTheTent = [
    seat,
    { x: seat.x - 6, y: seat.y - 4 },
    { x: fire.x - 49, y: fire.y - 6 },
  ];
  const walker = walkAlong(toTheTent, story - TURNS_IN_AT);
  return walker
    ? { doing: "walking", walker: { ...walker, facingLeft: true } }
    : { doing: "sleeping" };
}

/** Someone who has walked along a path for so many seconds, or null once they've reached its end. */
function walkAlong(path: Point[], seconds: number): Walker | null {
  const walked = seconds * WALKING_SPEED;
  let left = walked;
  for (let leg = 0; leg < path.length - 1; leg++) {
    const start = path[leg];
    const end = path[leg + 1];
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    if (left <= length) {
      const share = length ? left / length : 0;
      return {
        x: start.x + (end.x - start.x) * share,
        y: start.y + (end.y - start.y) * share,
        facingLeft: end.x < start.x,
        stride: Math.floor(walked / 3) % 2,
        hopping: false,
      };
    }
    left -= length;
  }
  return null;
}
