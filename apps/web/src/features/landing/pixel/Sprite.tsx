"use client";

import { useEffect, useRef } from "react";
import { useStill } from "../motion";
import { frames, spriteSize, type SpriteName } from "./sprites";
import { onFrame } from "./ticker";
import styles from "./Sprite.module.css";

/**
 * A pixel sprite, `scale` screen pixels to each art pixel. It cycles its frames at `fps` until
 * the page's motion is paused; with reduced motion it shows its first frame. Decorative, so
 * screen readers skip it.
 */
export function Sprite({
  name,
  scale = 4,
  fps = 3,
  swap = "",
  className = "",
}: {
  name: SpriteName;
  scale?: number;
  fps?: number;
  swap?: string;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useStill();
  const { width, height } = spriteSize(name);

  useEffect(() => {
    const el = canvas.current;
    const context = el?.getContext("2d");
    if (!el || !context) return;
    context.imageSmoothingEnabled = false;
    const art = frames(name, swap);
    let shown = -1;
    const show = (i: number) => {
      if (i === shown) return;
      shown = i;
      context.clearRect(0, 0, el.width, el.height);
      context.drawImage(art[i], 0, 0, el.width, el.height);
    };
    show(0);
    if (still || art.length < 2) return;
    return onFrame((now) => show(Math.floor((now / 1000) * fps) % art.length));
  }, [name, swap, fps, still]);

  return (
    <canvas
      ref={canvas}
      width={width * scale}
      height={height * scale}
      className={`${styles.sprite} ${className}`}
      aria-hidden="true"
    />
  );
}
