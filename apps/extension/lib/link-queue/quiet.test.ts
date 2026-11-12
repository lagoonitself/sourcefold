import { describe, expect, it } from "vitest";
import { canSkipTick, quietKey } from "./quiet";

describe("quiet link-queue ticks", () => {
  const key = quietKey({ stamp: "3:2026-11-12T10:00:00Z", canRun: true });

  it("skips only when nothing changed and nothing was waiting", () => {
    expect(canSkipTick({ key: key!, quiet: true }, key)).toBe(true);
    expect(canSkipTick({ key: key!, quiet: false }, key)).toBe(false);
    expect(canSkipTick(null, key)).toBe(false);
  });

  it("runs when the links or what this browser can do changed", () => {
    const memo = { key: key!, quiet: true };
    expect(canSkipTick(memo, quietKey({ stamp: "4:2026-11-12T10:01:00Z", canRun: true }))).toBe(
      false,
    );
    expect(canSkipTick(memo, quietKey({ stamp: "3:2026-11-12T10:00:00Z", canRun: false }))).toBe(
      false,
    );
  });

  it("always runs without a stamp (older server, failed check-in)", () => {
    expect(quietKey(null)).toBeNull();
    expect(quietKey({ stamp: null, canRun: true })).toBeNull();
    expect(canSkipTick({ key: key!, quiet: true }, null)).toBe(false);
  });
});
