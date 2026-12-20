export type Point = { x: number; y: number };

/**
 * The mouse over the page. `at`: how far it is from the middle, from -0.5 to 0.5 on each side, followed with a lag;
 * `point`: where it is, in px, null away from the page. Nothing from a finger.
 */
export type Mouse = { at: Point; point: Point | null; step: (dt: number) => void; stop: () => void };

export function followMouse(): Mouse {
  let goal = { x: 0, y: 0 };
  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    mouse.point = { x: e.clientX, y: e.clientY };
    goal = { x: e.clientX / innerWidth - 0.5, y: e.clientY / innerHeight - 0.5 };
  };
  const onLeave = () => {
    mouse.point = null;
    goal = { x: 0, y: 0 };
  };
  const mouse: Mouse = {
    at: { x: 0, y: 0 },
    point: null,
    step: (dt) => {
      const part = 1 - Math.exp(-dt * 4.5);
      mouse.at.x += (goal.x - mouse.at.x) * part;
      mouse.at.y += (goal.y - mouse.at.y) * part;
    },
    stop: () => {
      removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    },
  };
  addEventListener("pointermove", onMove);
  document.documentElement.addEventListener("pointerleave", onLeave);
  return mouse;
}
