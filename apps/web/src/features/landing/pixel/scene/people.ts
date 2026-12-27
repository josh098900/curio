import { TRAVELLERS, type Art } from "./art";
import { INK, WHITE, YELLOW } from "./colours";
import type { Frame, Point } from "./frame";
import { newcomersSeat, vanAt, type Walker } from "./newcomer";

export function drawVan(frame: Frame, art: Art) {
  const van = vanAt(frame);
  if (!van) return;
  const { context, seconds, horizon } = frame;
  const top = horizon - 8;
  // Its headlights, widening and fading ahead of it.
  context.fillStyle = YELLOW;
  for (let ahead = 0; ahead < 14; ahead++) {
    context.globalAlpha = 0.35 * (1 - ahead / 14);
    context.fillRect(
      van.x + 22 + ahead,
      top + 5 - (ahead >> 2),
      1,
      2 + (ahead >> 1),
    );
  }
  context.globalAlpha = 1;
  const bounce = van.moving ? Math.round(Math.sin(seconds * 10) * 0.5) : 0;
  context.drawImage(art.van, van.x, top + bounce);
}

export function drawWalker({ context }: Frame, art: Art, walker: Walker) {
  const x = Math.floor(walker.x);
  const y = Math.floor(walker.y);
  context.fillStyle = "rgba(0,0,0,0.35)";
  context.fillRect(x - 4, y, 8, 1);
  context.fillRect(x - 3, y + 1, 6, 1);
  const { walkingLeft, walkingRight } = art.newcomer;
  const lift = walker.hopping || walker.stride === 1 ? 0 : 1;
  context.drawImage(
    (walker.facingLeft ? walkingLeft : walkingRight)[walker.stride],
    x - 6,
    y - 16 - lift,
  );
}

/** The travellers round the fire, nodding and glancing about as they chat. */
export function drawTravellers({ context, seconds, fire }: Frame, art: Art) {
  TRAVELLERS.forEach(({ seat }, index) => {
    const { head, body } = art.travellers[index];
    const x = fire.x + seat.x - 5;
    const y = fire.y + seat.y - 12;
    const glance = Math.floor(seconds / (1.7 + index * 0.4)) % 2;
    const nod = Math.round(Math.abs(Math.sin(seconds * 1.3 + index)) * 0.6);
    context.drawImage(head[glance], x, y - nod);
    context.drawImage(body, x, y + 10);
  });
}

/** The newcomer in their seat, settling into it as they sit down. */
export function drawSeatedNewcomer(
  frame: Frame,
  art: Art,
  secondsSitting: number,
) {
  const { context, seconds, fire } = frame;
  const { head, body } = art.newcomer;
  const x = newcomersSeat(frame).x - 5;
  const y = fire.y - 9;
  const dip = secondsSitting < 0.25 ? 2 : secondsSitting < 0.45 ? 1 : 0;
  context.fillStyle = "rgba(0,0,0,0.3)";
  context.fillRect(x + 1, y + 14, 8, 1);
  context.drawImage(head[Math.floor(seconds / 1.9) % 2], x, y + dip);
  context.drawImage(body, x, y + 10);
}

/** A speech bubble with an icon in it, over the head of whoever's foot is at the point given. */
export function drawBubble(
  { context }: Frame,
  foot: Point,
  icon: HTMLCanvasElement,
) {
  const x = foot.x - 6;
  const y = foot.y - 28;
  context.fillStyle = INK;
  context.fillRect(x, y, 13, 10);
  context.fillStyle = WHITE;
  context.fillRect(x + 1, y + 1, 11, 8);
  context.fillStyle = INK;
  context.fillRect(x + 4, y + 10, 2, 1);
  context.fillRect(x + 4, y + 11, 1, 1);
  context.drawImage(
    icon,
    x + 1 + Math.floor((11 - icon.width) / 2),
    y + 1 + Math.floor((8 - icon.height) / 2),
  );
}
