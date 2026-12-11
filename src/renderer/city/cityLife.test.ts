import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createCatalog, withPlaceholders } from "@/core/assets";
import { generateCity } from "@/core/generation";
import { parseCityInput } from "@/core/model";
import tiny from "../../../fixtures/tiny.json";
import {
  CAR_TICKS_PER_TILE,
  PERSON_TICKS_PER_TILE,
  actorBitmap,
  lifeAt,
  roadLoop,
  type ActorPose,
  type Facing,
} from "./cityLife";

/** A 4-connected ring. The walk is fixed so a frozen actor fails these literals. */
const RING = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 2, y: 0 },
  { x: 3, y: 0 },
  { x: 3, y: 1 },
  { x: 3, y: 2 },
  { x: 2, y: 2 },
  { x: 1, y: 2 },
  { x: 0, y: 2 },
  { x: 0, y: 1 },
];

const PALETTE = new Set(
  readFileSync("assets/palette/commitcity.hex", "utf8")
    .trim()
    .split(/\s+/)
    .map((hex) => hex.toLowerCase()),
);

function tileOf(pose: ActorPose): { x: number; y: number; facing: Facing; frame: 0 | 1 } {
  return { x: Math.floor(pose.x), y: Math.floor(pose.y), facing: pose.facing, frame: pose.frame };
}

function rgb(bitmap: ReturnType<typeof actorBitmap>, x: number, y: number): string {
  const i = (y * bitmap.width + x) * 4;
  const hex = [0, 1, 2]
    .map((channel) => bitmap.rgba[i + channel]!.toString(16).padStart(2, "0"))
    .join("");
  return hex;
}

describe("roadLoop", () => {
  it("walks the ring in order, starting at the top-left tile", () => {
    expect(roadLoop(RING)).toEqual(RING);
  });
});

describe("lifeAt", () => {
  it("starts the first civilian on the first tile, facing along the road", () => {
    const pose = lifeAt(RING, 0).people[0]!;
    expect(tileOf(pose)).toEqual({ x: 0, y: 0, facing: 0, frame: 0 });
  });

  it("moves that civilian onto the next tile after one tile of walking", () => {
    const pose = lifeAt(RING, PERSON_TICKS_PER_TILE).people[0]!;
    expect(tileOf(pose)).toEqual({ x: 1, y: 0, facing: 0, frame: 0 });
  });

  it("swaps the walk frame halfway across a tile", () => {
    expect(lifeAt(RING, 0).people[0]!.frame).toBe(0);
    expect(lifeAt(RING, PERSON_TICKS_PER_TILE / 2).people[0]!.frame).toBe(1);
  });

  it("starts the car halfway around the ring and drives it farther than a civilian", () => {
    expect(tileOf(lifeAt(RING, 0).car!)).toEqual({ x: 3, y: 2, facing: 2, frame: 0 });
    expect(tileOf(lifeAt(RING, CAR_TICKS_PER_TILE).car!)).toEqual({
      x: 2,
      y: 2,
      facing: 2,
      frame: 0,
    });
    const later = 8;
    expect(tileOf(lifeAt(RING, later).car!)).toEqual({ x: 0, y: 1, facing: 3, frame: 0 });
    expect(tileOf(lifeAt(RING, later).people[0]!)).toEqual({ x: 1, y: 0, facing: 0, frame: 0 });
  });

  it("keeps the same tick deterministic and holds still when motion is reduced", () => {
    expect(lifeAt(RING, 3)).toEqual(lifeAt(RING, 3));
    expect(lifeAt(RING, 20, true)).toEqual(lifeAt(RING, 0));
  });

  it("draws nobody when there is no road to walk", () => {
    expect(lifeAt([], 4)).toEqual({ people: [], car: null });
    expect(lifeAt([{ x: 1, y: 1 }], 4)).toEqual({ people: [], car: null });
  });

  it("moves actors on the tiny fixture without touching buildings", () => {
    const model = generateCity(parseCityInput(tiny), createCatalog(withPlaceholders([])));
    const buildings = JSON.stringify(model.buildings);
    const start = lifeAt(model.roads, 0);
    const later = lifeAt(model.roads, PERSON_TICKS_PER_TILE);
    expect(JSON.stringify(model.buildings)).toBe(buildings);
    expect(start.people.length).toBe(3);
    expect(start.car).not.toBeNull();
    const moved =
      Math.floor(start.people[0]!.x) !== Math.floor(later.people[0]!.x) ||
      Math.floor(start.people[0]!.y) !== Math.floor(later.people[0]!.y);
    expect(moved).toBe(true);
    const carMoved =
      Math.floor(start.car!.x) !== Math.floor(later.car!.x) ||
      Math.floor(start.car!.y) !== Math.floor(later.car!.y);
    expect(carMoved).toBe(true);
  });
});

describe("actor bitmaps", () => {
  const facings: Facing[] = [0, 1, 2, 3];

  it("uses palette colors and hard alpha, and the two frames are not the same picture", () => {
    for (const kind of ["person", "car"] as const) {
      for (const facing of facings) {
        for (const frame of [0, 1] as const) {
          const bitmap = actorBitmap(kind, facing, frame, 0);
          for (let i = 0; i < bitmap.rgba.length; i += 4) {
            const alpha = bitmap.rgba[i + 3]!;
            expect(alpha === 0 || alpha === 255).toBe(true);
            if (alpha === 0) continue;
            const hex = [0, 1, 2]
              .map((c) => bitmap.rgba[i + c]!.toString(16).padStart(2, "0"))
              .join("");
            expect(PALETTE.has(hex)).toBe(true);
          }
        }
      }
    }
    const standing = actorBitmap("person", 0, 0, 0);
    const stepping = actorBitmap("person", 0, 1, 0);
    expect(rgb(standing, 3, 9)).toBe("625565");
    expect(rgb(stepping, 3, 9)).toBe("3e3546");
    const rolling = actorBitmap("car", 0, 0, 0);
    const turned = actorBitmap("car", 0, 1, 0);
    expect(rolling.rgba[7 * rolling.width * 4 + 1 * 4 + 3]).toBe(255);
    expect(turned.rgba[7 * turned.width * 4 + 1 * 4 + 3]).toBe(0);
    expect(rgb(rolling, 8, 6)).toBe("cd683d");
  });
});
