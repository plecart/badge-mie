import { describe, expect, it } from "vitest";
import { capBar } from "./skeleton-bar";

describe("capBar", () => {
  it("pose la barre de la hauteur des capitales sur la ligne de base, de la largeur de la ligne", () => {
    expect(
      capBar({ x: 0, y: 0, width: 56.5, ascender: 20, capHeight: 14 }),
    ).toEqual({ left: 0, top: 6, width: 56.5, height: 14, borderRadius: 7 });
  });

  it("suit la place de la ligne dans la boîte du texte", () => {
    expect(
      capBar({ x: 3, y: 2, width: 40, ascender: 13, capHeight: 9 }),
    ).toEqual({ left: 3, top: 6, width: 40, height: 9, borderRadius: 4.5 });
  });
});
