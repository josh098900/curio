// One animation-frame loop for every moving thing on the page, running only while something
// listens, so a paused or hidden page does no work.
type Listener = (time: number) => void;

const listeners = new Set<Listener>();
let frame = 0;

// The next frame is asked for first, so a listener that throws can't stop the loop.
function loop(time: number) {
  frame = requestAnimationFrame(loop);
  for (const listener of listeners) listener(time);
}

/** Calls `listener` on each animation frame until the returned function is called. */
export function onFrame(listener: Listener) {
  listeners.add(listener);
  if (!frame) frame = requestAnimationFrame(loop);
  return () => {
    listeners.delete(listener);
    if (!listeners.size && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}
