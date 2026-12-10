import { useEffect, useState } from "react";

/**
 * Keep an element mounted long enough to animate out.
 *
 * React unmounts on the render that drops the element, so anything behind a
 * `{open && ...}` left instantly however carefully its entrance was timed.
 * One direction animated and the other did not, which reads as an interface
 * that is careful about opening and careless about closing.
 *
 * Returns whether to render, and which way it is going. Exits run shorter
 * than entrances: an entrance is the interface answering, an exit is the
 * reader having already moved on.
 *
 * `ms` must match the exit animation's duration in the stylesheet. Too short
 * and the element is cut off mid-animation; too long and a reopen waits on a
 * ghost. The two numbers sit beside each other in `globals.css`.
 */
export function useExit(open: boolean, ms: number): { render: boolean; state: "in" | "out" } {
  const [exiting, setExiting] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  // Adjusting state during render rather than in an effect: this is derived
  // from `open` changing, and an effect would mount the element for one
  // frame before the exit could start.
  if (open !== wasOpen) {
    setWasOpen(open);
    // Reopening during an exit cancels it instead of queueing behind it.
    setExiting(!open);
  }

  useEffect(() => {
    if (!exiting) return;
    const t = setTimeout(() => setExiting(false), ms);
    return () => clearTimeout(t);
  }, [exiting, ms]);

  return { render: open || exiting, state: open ? "in" : "out" };
}
