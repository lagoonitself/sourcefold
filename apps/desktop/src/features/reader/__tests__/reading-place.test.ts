import { describe, expect, it, vi } from "vitest";
import { firstBlockBelow } from "../blocks";
import { createReadingPlace, minutesLeftOf } from "../use-reading-flow";

describe("the reading place", () => {
  it("tells listeners only when it changed", () => {
    const place = createReadingPlace();
    const listener = vi.fn();
    const off = place.subscribe(listener);
    place.set({ current: 2, progress: 0.5, minutesLeft: 3 });
    place.set({ current: 2, progress: 0.5, minutesLeft: 3 });
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    place.set({ current: 3, progress: 0.6, minutesLeft: 2 });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(place.get().current).toBe(3);
  });

  it("counts whole minutes left, and none in the last one", () => {
    expect(minutesLeftOf(2300, 0)).toBe(10);
    expect(minutesLeftOf(2300, 0.5)).toBe(5);
    expect(minutesLeftOf(2300, 0.95)).toBeNull();
    expect(minutesLeftOf(0, 0)).toBeNull();
  });
});

describe("firstBlockBelow", () => {
  const blocks = (bottoms: number[]) =>
    bottoms.map((bottom) => ({ getBoundingClientRect: () => ({ bottom }) }) as Element);

  it("finds the block the top of the view is in", () => {
    const list = blocks([-300, -20, 40, 200, 900]);
    expect(firstBlockBelow(list, 0)).toBe(2);
    expect(firstBlockBelow(list, -1000)).toBe(0);
    expect(firstBlockBelow(list, 900)).toBe(5);
    expect(firstBlockBelow([], 0)).toBe(0);
  });
});
