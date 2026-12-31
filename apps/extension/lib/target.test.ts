import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getCachedTarget, invalidateTargetCache, resolveTarget } from "./target";

const up = async () => true;
const down = async () => false;

describe("resolveTarget", () => {
  beforeEach(invalidateTargetCache);
  afterEach(invalidateTargetCache);

  it("uses the open app's local server first, without starting the native host", async () => {
    const pingNative = vi.fn(up);
    const target = await resolveTarget({ deps: { pingHttp: up, pingNative, nativeOnly: false } });
    expect(target).toMatchObject({ type: "desktop", transport: "http" });
    expect(pingNative).not.toHaveBeenCalled();
  });

  it("uses native messaging while the app is closed", async () => {
    const target = await resolveTarget({
      deps: { pingHttp: down, pingNative: up, nativeOnly: false },
    });
    expect(target).toMatchObject({ type: "desktop", transport: "native" });
  });

  it("never tries the local server in Zen and Firefox", async () => {
    const pingHttp = vi.fn(up);
    const target = await resolveTarget({ deps: { pingHttp, pingNative: up, nativeOnly: true } });
    expect(target).toMatchObject({ type: "desktop", transport: "native" });
    expect(pingHttp).not.toHaveBeenCalled();
  });

  it("says the app can't be reached, and doesn't remember that", async () => {
    const target = await resolveTarget({
      deps: { pingHttp: down, pingNative: down, nativeOnly: false },
    });
    expect(target.type).toBe("missing");
    expect(getCachedTarget()).toBeNull();
  });

  it("remembers a found app until asked again", async () => {
    const pingHttp = vi.fn(up);
    const deps = { pingHttp, pingNative: down, nativeOnly: false };
    await resolveTarget({ deps });
    await resolveTarget({ deps });
    expect(pingHttp).toHaveBeenCalledTimes(1);
    await resolveTarget({ deps, forceRefresh: true });
    expect(pingHttp).toHaveBeenCalledTimes(2);
  });
});
