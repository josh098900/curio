"use client";

import { useEffect, useRef } from "react";
import { useMotion, useReducedMotion } from "./motion";
import { CampScene } from "./pixel/campScene";
import { onFrame } from "./pixel/ticker";

/** The moment drawn when nothing moves: the newcomer is sitting by the fire, the van has gone. */
const STILL_AT = 20;

/** About 25 frames a second, which is all pixel art needs and costs less. */
const FRAME_LASTS_MS = 40;
/** The most one step can move the scene on, so it doesn't jump after the tab was hidden. */
const LONGEST_STEP_MS = 100;

/** Phones get bigger art pixels for their size, and the fire in the middle. */
const PHONE = { below: 760, pixelSize: 3, focus: 0.5 };
const DESKTOP = { pixelSize: 4, focus: 0.72 };

/** The campfire scene behind the hero, hidden from screen readers. */
export function CampfireScene({ className }: { className: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<CampScene | null>(null);
  const seconds = useRef(STILL_AT);
  const { setBubble, icons, paused } = useMotion();
  const reduced = useReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const scene = new CampScene(canvas, context);
    scene.onBubble = setBubble;
    sceneRef.current = scene;

    const fit = () => {
      const { width } = canvas.getBoundingClientRect();
      const { pixelSize, focus } = width < PHONE.below ? PHONE : DESKTOP;
      if (scene.resize(pixelSize, focus)) scene.draw(seconds.current);
    };
    fit();
    const sizeWatcher = new ResizeObserver(fit);
    sizeWatcher.observe(canvas);
    return () => {
      sizeWatcher.disconnect();
      sceneRef.current = null;
    };
  }, [setBubble]);

  useEffect(() => {
    if (sceneRef.current && icons.length) sceneRef.current.icons = icons;
  }, [icons]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const scene = sceneRef.current;
    if (!canvas || !scene) return;
    if (reduced) {
      seconds.current = STILL_AT;
      scene.draw(STILL_AT);
      return;
    }
    // Paused, the last frame stays.
    if (paused) return;

    let onScreen = true;
    const visibilityWatcher = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
    });
    visibilityWatcher.observe(canvas);

    let lastTime = 0;
    let sinceDrawn = 0;
    const stop = onFrame((time) => {
      const step = lastTime ? Math.min(LONGEST_STEP_MS, time - lastTime) : 16;
      lastTime = time;
      if (!onScreen) return;
      sinceDrawn += step;
      if (sinceDrawn < FRAME_LASTS_MS) return;
      seconds.current += sinceDrawn / 1000;
      sinceDrawn = 0;
      scene.draw(seconds.current);
    });
    return () => {
      stop();
      visibilityWatcher.disconnect();
    };
  }, [paused, reduced]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
}
