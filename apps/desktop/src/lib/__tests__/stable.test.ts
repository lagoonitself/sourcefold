import { describe, expect, it } from "vitest";
import { reuseUnchanged } from "../stable";

const row = (id: string, title: string) => ({ id, title, meta: { tags: ["a"], site: null } });

describe("reuseUnchanged", () => {
  it("gives back the list on screen when a reload brought nothing new", () => {
    const shown = [row("1", "One"), row("2", "Two")];
    expect(reuseUnchanged(shown, [row("1", "One"), row("2", "Two")])).toBe(shown);
  });

  it("keeps the rows that stayed the same and takes the ones that changed", () => {
    const shown = [row("1", "One"), row("2", "Two")];
    const next = reuseUnchanged(shown, [row("1", "One"), row("2", "Renamed"), row("3", "New")]);
    expect(next[0]).toBe(shown[0]);
    expect(next.map((r) => r.title)).toEqual(["One", "Renamed", "New"]);
  });

  it("notices a new order, a removed row and a change inside meta", () => {
    const shown = [row("1", "One"), row("2", "Two")];
    expect(reuseUnchanged(shown, [row("2", "Two"), row("1", "One")])[0]).toBe(shown[1]);
    expect(reuseUnchanged(shown, [row("1", "One")])).toEqual([shown[0]]);
    const tagged = { ...row("1", "One"), meta: { tags: ["a", "b"], site: null } };
    expect(reuseUnchanged(shown, [tagged, row("2", "Two")])[0]).toBe(tagged);
  });
});
