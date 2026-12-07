import { useEffect, useRef, useState } from "react";

/**
 * Wall-clock countdown in whole seconds (Training V2). Calls onSecond(left) once per
 * second (total … 1) and onDone() at 0. Survives slow frames because it reads Date.now().
 */
export function useSecondsCountdown(
  total: number,
  active: boolean,
  onSecond: (left: number) => void,
  onDone: () => void,
) {
  const [left, setLeft] = useState(total);
  const secondRef = useRef(onSecond);
  const doneRef = useRef(onDone);
  secondRef.current = onSecond;
  doneRef.current = onDone;

  useEffect(() => {
    if (!active) return undefined;
    const startedAt = Date.now();
    let last = total;
    setLeft(total);
    secondRef.current(total);
    const id = window.setInterval(() => {
      const next = total - Math.floor((Date.now() - startedAt) / 1000);
      if (next === last) return;
      last = next;
      setLeft(Math.max(0, next));
      if (next > 0) {
        secondRef.current(next);
        return;
      }
      window.clearInterval(id);
      doneRef.current();
    }, 100);
    return () => window.clearInterval(id);
  }, [active, total]);

  return left;
}
