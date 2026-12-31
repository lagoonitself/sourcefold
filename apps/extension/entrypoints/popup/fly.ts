const FLIGHT_MS = 460;
const EASE = "cubic-bezier(0.32, 0.72, 0, 1)";

/** Drops a copy of the page's tile into the row of the group it was saved to. */
export function flyIntoGroup(tile: HTMLElement | null, groupId: string): void {
  if (!tile || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const row = document.querySelector<HTMLElement>(`[data-group-id="${CSS.escape(groupId)}"]`);
  const list = row?.parentElement?.getBoundingClientRect();
  if (!row || !list) return;
  const from = tile.getBoundingClientRect();
  const to = row.getBoundingClientRect();
  const y = to.top + to.height / 2;
  if (y < list.top || y > list.bottom) return;

  const ghost = tile.cloneNode(true) as HTMLElement;
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${from.left}px`,
    top: `${from.top}px`,
    margin: "0",
    zIndex: "60",
    pointerEvents: "none",
  });
  document.body.append(ghost);

  const dx = to.right - 24 - (from.left + from.width / 2);
  const dy = y - (from.top + from.height / 2);
  const flight = ghost.animate(
    [
      { transform: "none", opacity: 1 },
      { transform: `translate(${dx * 0.7}px, ${dy * 0.7}px) scale(0.7)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.3)`, opacity: 0 },
    ],
    { duration: FLIGHT_MS, easing: EASE },
  );
  flight.onfinish = flight.oncancel = () => ghost.remove();
  row.animate(
    [{ backgroundColor: "var(--held)" }, { backgroundColor: "var(--held)", offset: 0.3 }, {}],
    { duration: 420, delay: FLIGHT_MS * 0.75, easing: "ease-out" },
  );
}
