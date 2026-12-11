import { describe, expect, it } from "vitest";
import { COOL_WINDOW, LIT_WINDOW, findLitWindow, withWindowPhase } from "./windowBreath";

function blank(width: number, height: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 20;
    rgba[i + 1] = 30;
    rgba[i + 2] = 40;
    rgba[i + 3] = 255;
  }
  return rgba;
}

function paint(
  rgba: Uint8ClampedArray,
  width: number,
  points: readonly { x: number; y: number }[],
  color: readonly [number, number, number],
) {
  for (const point of points) {
    const i = (point.y * width + point.x) * 4;
    rgba[i] = color[0];
    rgba[i + 1] = color[1];
    rgba[i + 2] = color[2];
    rgba[i + 3] = 255;
  }
}

/** A 2×3 pane, the size the building art actually paints. */
function byPoint(a: { x: number; y: number }, b: { x: number; y: number }) {
  return a.y - b.y || a.x - b.x;
}

function pane(x: number, y: number): { x: number; y: number }[] {
  const points = [];
  for (let dy = 0; dy < 3; dy++)
    for (let dx = 0; dx < 2; dx++) points.push({ x: x + dx, y: y + dy });
  return points;
}

describe("findLitWindow", () => {
  it("returns nothing when no lit pane is painted", () => {
    expect(findLitWindow(blank(8, 8), 8, 8)).toBeNull();
  });

  it("ignores a single speck and a glass wall", () => {
    const rgba = blank(16, 8);
    paint(rgba, 16, [{ x: 0, y: 0 }], LIT_WINDOW);
    paint(
      rgba,
      16,
      Array.from({ length: 14 }, (_, i) => ({ x: i, y: 4 })),
      LIT_WINDOW,
    );
    expect(findLitWindow(rgba, 16, 8)).toBeNull();
  });

  it("picks the topmost 2×3 pane and leaves the lower one", () => {
    const rgba = blank(16, 16);
    paint(rgba, 16, pane(4, 8), LIT_WINDOW);
    paint(rgba, 16, pane(2, 2), LIT_WINDOW);
    const found = findLitWindow(rgba, 16, 16);
    expect(found?.slice().sort(byPoint)).toEqual(pane(2, 2).sort(byPoint));
  });
});

describe("withWindowPhase", () => {
  it("recolors only the pane, and keeps every pixel opaque", () => {
    const rgba = blank(8, 8);
    const points = pane(1, 1);
    paint(rgba, 8, points, LIT_WINDOW);
    const next = withWindowPhase(rgba, 8, points, COOL_WINDOW);
    for (const point of points) {
      const i = (point.y * 8 + point.x) * 4;
      expect([next[i], next[i + 1], next[i + 2], next[i + 3]]).toEqual([
        COOL_WINDOW[0],
        COOL_WINDOW[1],
        COOL_WINDOW[2],
        255,
      ]);
    }
    const other = 0;
    expect([next[other], next[other + 1], next[other + 2]]).toEqual([20, 30, 40]);
    const painted = (1 * 8 + 1) * 4;
    expect(rgba[painted]).toBe(LIT_WINDOW[0]);
    expect(next[painted]).toBe(COOL_WINDOW[0]);
  });
});
