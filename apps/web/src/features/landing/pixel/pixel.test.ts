// S01's pixel art: sprites bake to the right pixels, one frame loop serves every moving thing, and
// the campfire scene draws every moment of its story. jsdom can't draw, so a context that records
// each call stands in for the canvas.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CampScene } from "./campScene";
import { frames, spriteSize } from "./sprites";
import { onFrame } from "./ticker";

type Call = { op: string; args: unknown[]; fill: unknown };
const drawn = new Map<HTMLCanvasElement, Call[]>();
const OPS = [
  "fillRect",
  "drawImage",
  "save",
  "restore",
  "translate",
  "putImageData",
];

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    function (this: HTMLCanvasElement) {
      const log = drawn.get(this) ?? [];
      drawn.set(this, log);
      const context: Record<string, unknown> = {};
      for (const op of OPS)
        context[op] = (...args: unknown[]) =>
          log.push({ op, args, fill: context.fillStyle });
      return context as unknown as CanvasRenderingContext2D;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext,
  );
  vi.stubGlobal(
    "ImageData",
    class {
      data: Uint8ClampedArray;
      constructor(
        public width: number,
        public height: number,
      ) {
        this.data = new Uint8ClampedArray(width * height * 4);
      }
    },
  );
});

afterEach(() => {
  drawn.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pixels = (canvas: HTMLCanvasElement, row: number, colour: string) =>
  drawn
    .get(canvas)!
    .filter(
      (c) => c.op === "fillRect" && c.args[1] === row && c.fill === colour,
    )
    .map((c) => c.args[0])
    .sort();

describe("S01's sprites", () => {
  it("bake each pixel, recoloured and mirrored as asked, and outline the fox", () => {
    expect(spriteSize("pin")).toEqual({ width: 9, height: 12 });
    expect(spriteSize("fox")).toEqual({ width: 14, height: 8 });
    const [pin] = frames("pin", "r:#123456");
    // The pin's top row is "..kkkkk..", in ink; its third, "krrwwrrrk", has white at 3 and 4.
    expect(pixels(pin, 0, "#2b2140")).toEqual([2, 3, 4, 5, 6]);
    expect(pixels(pin, 2, "#fff7ea")).toEqual([3, 4]);
    expect(pixels(pin, 2, "#123456")).toEqual([1, 2, 5, 6, 7]);
    expect(frames("pin", "r:#123456")[0]).toBe(pin);
    const [mirrored] = frames("pin", "r:#123456", true);
    expect(pixels(mirrored, 2, "#fff7ea")).toEqual([4, 5]);
    // The fox's third row starts "ww", so the outline sits one pixel left of it, a row down.
    const [fox] = frames("fox", "w:#fffffe");
    expect(fox.width).toBe(14);
    expect(pixels(fox, 3, "#2b2140")).toContain(0);
  });
});

describe("S01's frame loop", () => {
  it("runs one loop for every listener, and stops when the last one leaves", () => {
    const queued: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (next: FrameRequestCallback) =>
      queued.push(next),
    );
    const cancel = vi.fn();
    vi.stubGlobal("cancelAnimationFrame", cancel);
    const first = vi.fn();
    const second = vi.fn();
    const stopFirst = onFrame(first);
    const stopSecond = onFrame(second);
    expect(queued).toHaveLength(1);
    queued.shift()!(100);
    expect(first).toHaveBeenCalledWith(100);
    expect(second).toHaveBeenCalledWith(100);
    expect(queued).toHaveLength(1);
    stopFirst();
    expect(cancel).not.toHaveBeenCalled();
    stopSecond();
    expect(cancel).toHaveBeenCalledOnce();
  });
});

function sceneOn(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.getBoundingClientRect = () =>
    ({ width, height, top: 0, left: 0 }) as DOMRect;
  const scene = new CampScene(canvas, canvas.getContext("2d")!);
  return { canvas, scene, log: drawn.get(canvas)! };
}

describe("S01's campfire scene", () => {
  it("draws nothing until it's sized, then fits its box, four screen pixels to each art pixel", () => {
    const { canvas, scene, log } = sceneOn(1440, 828);
    scene.draw(1);
    expect(log).toEqual([]);
    expect(scene.resize(4, 0.72)).toBe(true);
    expect([canvas.width, canvas.height]).toEqual([360, 207]);
    expect(scene.resize(4, 0.72)).toBe(false);
  });

  it("draws every moment of its story, its speech bubbles pointing only at the three listed plans", () => {
    for (const [width, height, px, focus] of [
      [1440, 828, 4, 0.72],
      [390, 880, 3, 0.5],
    ]) {
      const { scene, log } = sceneOn(width, height);
      scene.resize(px, focus);
      const talkedAbout = new Set<number>();
      scene.onBubble = (slot) => talkedAbout.add(slot);
      for (let t = 0; t < 72; t += 0.2) {
        log.length = 0;
        scene.draw(t);
      }
      expect([...talkedAbout].sort()).toEqual([-1, 0, 1, 2]);
      // The aurora is drawn off screen, then laid over the sky.
      const laidOver = log.filter((c) => c.op === "drawImage");
      expect(
        laidOver.some((c) =>
          drawn
            .get(c.args[0] as HTMLCanvasElement)
            ?.some((d) => d.op === "putImageData"),
        ),
      ).toBe(true);
    }
  });

  it("has the newcomer seated by the fire in its still frame, and not while the van arrives", () => {
    const { scene, log } = sceneOn(1440, 828);
    scene.resize(4, 0.72);
    const seated = frames("sit", "T:#4fb0ff,F:#ffd3a8")[0];
    const showsSeated = (t: number) => {
      log.length = 0;
      scene.draw(t);
      return log.some((c) => c.op === "drawImage" && c.args[0] === seated);
    };
    expect(showsSeated(5)).toBe(false);
    expect(showsSeated(20)).toBe(true);
  });
});
