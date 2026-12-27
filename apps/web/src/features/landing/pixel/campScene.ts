// S01's hero: a campfire at night under the northern lights, drawn in pixels on a canvas. A van
// drops a traveller off, who walks to the fire and sits with the others; speech bubbles show the
// plans in the list beside it. Decorative: the page says everything it shows in words.
//
// This file puts the scene together, back to front. Each part is drawn by a file in scene/.
import { loadArt, TRAVELLERS } from "./scene/art";
import { Aurora } from "./scene/aurora";
import {
  drawFire,
  drawFox,
  drawGlow,
  drawSnow,
  drawStringLights,
  drawTentLamp,
  drawTents,
  makeSnow,
  Sparks,
} from "./scene/camp";
import type { Frame } from "./scene/frame";
import {
  drawFjord,
  drawForest,
  drawGlaciers,
  drawGrass,
  drawRoad,
  skyOffset,
} from "./scene/landscape";
import {
  newcomerAt,
  newcomersSeat,
  storyTime,
  type Newcomer,
} from "./scene/newcomer";
import {
  drawBubble,
  drawSeatedNewcomer,
  drawTravellers,
  drawVan,
  drawWalker,
} from "./scene/people";
import { seededRandom } from "./scene/random";
import {
  drawNightSky,
  drawShootingStar,
  drawStars,
  makeStars,
} from "./scene/sky";
import type { PlanIcon } from "./sprites";

/** The speech bubbles' slots: one for each plan in the list, or none. */
const NO_PLAN = -1;
const PLANS_LISTED = 3;

/** A bubble's corner, from the foot of whoever is talking. */
const BUBBLE_OFFSET = { x: -6, y: -28 };

export class CampScene {
  /** The scene's size in art pixels, and where the fire is as a share of its width. */
  private width = 0;
  private height = 0;
  private focus = 0.72;

  private readonly art = loadArt();
  private readonly stars;
  private readonly snow;
  private readonly aurora = new Aurora();
  private readonly sparks = new Sparks();
  /** When in the story the newcomer sat down. */
  private satDownAt: number | null = null;
  private planShown: number | null = null;

  /** The icons of the three plans in the list, for the speech bubbles. */
  icons: PlanIcon[] = ["mug", "car", "star"];
  /** Told which plan (0 to 2) a speech bubble shows, or -1 for none. */
  onBubble?: (slot: number) => void;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly context: CanvasRenderingContext2D,
  ) {
    const random = seededRandom(7);
    this.stars = makeStars(random);
    this.snow = makeSnow(random);
  }

  /**
   * Fits the canvas to its box, `pixelSize` screen pixels to each art pixel, and says whether its
   * size changed.
   */
  resize(pixelSize: number, focus: number) {
    const box = this.canvas.getBoundingClientRect();
    const width = Math.max(40, Math.ceil(box.width / pixelSize));
    const height = Math.max(40, Math.ceil(box.height / pixelSize));
    this.focus = focus;
    if (width === this.width && height === this.height) return false;
    this.width = this.canvas.width = width;
    this.height = this.canvas.height = height;
    this.context.imageSmoothingEnabled = false;
    return true;
  }

  /** Draws the scene as it is after so many seconds. */
  draw(seconds: number) {
    if (!this.width) return;
    const { art, context } = this;
    const frame = this.frameAt(seconds);
    const newcomer = newcomerAt(frame);
    const secondsSitting = this.timeSitting(frame, newcomer);
    const walker = newcomer.doing === "walking" ? newcomer.walker : null;
    const behindTheCamp = walker !== null && walker.y < frame.fire.y - 6;

    drawNightSky(frame);
    context.save();
    context.translate(0, skyOffset(frame));
    drawStars(frame, this.stars);
    drawShootingStar(frame);
    this.aurora.draw(frame);
    context.restore();

    drawGlaciers(frame);
    drawFjord(frame);
    drawForest(frame);
    drawRoad(frame);
    drawVan(frame, art);
    drawGrass(frame);

    drawGlow(frame);
    if (walker && behindTheCamp) drawWalker(frame, art, walker);
    drawTents(frame, art);
    if (newcomer.doing === "sleeping") drawTentLamp(frame);
    drawStringLights(frame);
    drawTravellers(frame, art);
    if (secondsSitting !== null) drawSeatedNewcomer(frame, art, secondsSitting);
    drawFire(frame, art);
    this.sparks.draw(frame);
    if (walker && !behindTheCamp) drawWalker(frame, art, walker);

    this.drawConversation(frame);
    if (secondsSitting !== null && secondsSitting > 0.6 && secondsSitting < 3.2)
      drawBubble(
        frame,
        {
          x: newcomersSeat(frame).x + BUBBLE_OFFSET.x,
          y: frame.fire.y + 3 + BUBBLE_OFFSET.y,
        },
        art.heart,
      );

    drawFox(frame, art);
    drawSnow(frame, this.snow);
  }

  private frameAt(seconds: number): Frame {
    const { canvas, context, width, height } = this;
    const horizon = Math.floor(height * 0.66);
    const box = canvas.getBoundingClientRect();
    return {
      canvas,
      context,
      seconds,
      width,
      height,
      horizon,
      fire: {
        x: Math.floor(width * this.focus),
        y: Math.floor(horizon + (height - horizon) * 0.55),
      },
      scrolled: box.height ? Math.max(0, -box.top) / (box.height / height) : 0,
    };
  }

  /** How long the newcomer has been sitting, or null while they aren't. */
  private timeSitting(frame: Frame, newcomer: Newcomer) {
    if (newcomer.doing !== "sitting") {
      this.satDownAt = null;
      return null;
    }
    const story = storyTime(frame);
    this.satDownAt ??= story;
    return story - this.satDownAt;
  }

  /**
   * The travellers take turns to talk, three seconds each: the first three about a plan in the list,
   * which `onBubble` hears of, and the last with a heart.
   */
  private drawConversation(frame: Frame) {
    const { seconds, fire } = frame;
    const speaker = Math.floor(seconds / 3) % TRAVELLERS.length;
    const intoTurn = seconds % 3;
    const talking = intoTurn > 0.3 && intoTurn < 2.6;
    const aboutAPlan = speaker < PLANS_LISTED;
    if (talking) {
      const { seat } = TRAVELLERS[speaker];
      drawBubble(
        frame,
        {
          x: fire.x + seat.x + BUBBLE_OFFSET.x,
          y: fire.y + seat.y + BUBBLE_OFFSET.y,
        },
        aboutAPlan ? this.art.planIcons[this.icons[speaker]] : this.art.heart,
      );
    }
    const plan = talking && aboutAPlan ? speaker : NO_PLAN;
    if (plan === this.planShown) return;
    this.planShown = plan;
    this.onBubble?.(plan);
  }
}
