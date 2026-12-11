/**
 * Civilians and one car on the fixture city's roads. Pure: no clock, no randomness,
 * no building coordinates. The renderer advances a tick; buildings are never an input,
 * so this cannot move them.
 */

export const LIFE_FPS = 6;
export const PERSON_COUNT = 3;
/** Ticks a civilian spends crossing one road tile. */
export const PERSON_TICKS_PER_TILE = 8;
/** Ticks the car spends crossing one road tile. Faster than a civilian. */
export const CAR_TICKS_PER_TILE = 2;

export type Facing = 0 | 1 | 2 | 3;

export interface ActorPose {
  kind: "person" | "car";
  /** Shirt for a person. The car is always 0. */
  variant: number;
  /** World-tile position of the feet, at the tile center when `t` is 0. */
  x: number;
  y: number;
  /** 0 = +x, 1 = +y, 2 = -x, 3 = -y, in world space. */
  facing: Facing;
  frame: 0 | 1;
}

export interface LifeFrame {
  people: ActorPose[];
  car: ActorPose | null;
}

export interface Bitmap {
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

interface Tile {
  x: number;
  y: number;
}

const DIRS: readonly Tile[] = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
];

/**
 * A closed walk along road tiles, straight when it can, otherwise turning right.
 * The same roads always give the same loop. Empty when the roads do not connect.
 */
export function roadLoop(roads: readonly Tile[]): Tile[] {
  if (roads.length === 0) return [];
  const open = new Set(roads.map((road) => `${road.x},${road.y}`));
  const start = roads.reduce((best, road) =>
    road.y < best.y || (road.y === best.y && road.x < best.x) ? road : best,
  );
  let heading = -1;
  for (let side = 0; side < DIRS.length; side++) {
    const dir = DIRS[side]!;
    if (open.has(`${start.x + dir.x},${start.y + dir.y}`)) {
      heading = side;
      break;
    }
  }
  if (heading < 0) return [];

  const path: Tile[] = [{ x: start.x, y: start.y }];
  let x = start.x;
  let y = start.y;
  for (let step = 0; step < roads.length + 2; step++) {
    const turn = [0, 1, 3, 2]
      .map((offset) => (heading + offset) % 4)
      .find((side) => {
        const dir = DIRS[side]!;
        return open.has(`${x + dir.x},${y + dir.y}`);
      });
    if (turn === undefined) break;
    const dir = DIRS[turn]!;
    x += dir.x;
    y += dir.y;
    heading = turn;
    if (x === start.x && y === start.y) break;
    path.push({ x, y });
  }
  return path.length >= 2 ? path : [];
}

/** Where the actors are after `tick` steps. `still` keeps everyone on the first step. */
export function lifeAt(roads: readonly Tile[], tick: number, still = false): LifeFrame {
  const loop = roadLoop(roads);
  if (loop.length < 2) return { people: [], car: null };
  const t = still ? 0 : tick;
  const people = Array.from({ length: PERSON_COUNT }, (_, index) =>
    poseAt(loop, index * (loop.length / PERSON_COUNT) + t / PERSON_TICKS_PER_TILE, "person", index),
  );
  const car = poseAt(loop, loop.length / 2 + t / CAR_TICKS_PER_TILE, "car", 0);
  return { people, car };
}

function poseAt(
  loop: readonly Tile[],
  distance: number,
  kind: ActorPose["kind"],
  variant: number,
): ActorPose {
  const length = loop.length;
  const wrapped = ((distance % length) + length) % length;
  const index = Math.floor(wrapped);
  const along = wrapped - index;
  const from = loop[index]!;
  const to = loop[(index + 1) % length]!;
  const frame = (Math.floor(wrapped * 2) % 2) as 0 | 1;
  return {
    kind,
    variant,
    x: from.x + (to.x - from.x) * along + 0.5,
    y: from.y + (to.y - from.y) * along + 0.5,
    facing: facingOf(from, to),
    frame,
  };
}

function facingOf(from: Tile, to: Tile): Facing {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx > 0) return 0;
  if (dy > 0) return 1;
  if (dx < 0) return 2;
  return 3;
}

const PERSON_W = 8;
const PERSON_H = 13;
const CAR_W = 16;
const CAR_H = 12;

const INK = "2e222f";
const SHIRTS = [
  { l: "4d9be6", c: "4d65b4" },
  { l: "e83b3b", c: "ae2334" },
  { l: "1ebc73", c: "239063" },
] as const;

/** Walk cycles. Light stays on the upper left; the face turns with `facing`. */
const PEOPLE: readonly (readonly string[])[][] = [
  [
    [
      "........",
      "...hh...",
      "..hhhh..",
      "..hssh..",
      "...sk...",
      "..lcco..",
      ".llcco..",
      "..lcco..",
      "...cc...",
      "...np...",
      "..n..p..",
      ".o....o.",
      "........",
    ],
    [
      "........",
      "...hh...",
      "..hhhh..",
      "..hssh..",
      "...sk...",
      "..lcco..",
      ".llcco..",
      "..lcco..",
      "...cc...",
      "...pn...",
      "..p..n..",
      ".o....o.",
      "........",
    ],
  ],
  [
    [
      "........",
      "...hh...",
      "..hhhh..",
      "..hssh..",
      "...ks...",
      "..occl..",
      "..occll.",
      "..occl..",
      "...cc...",
      "...np...",
      "..n..p..",
      ".o....o.",
      "........",
    ],
    [
      "........",
      "...hh...",
      "..hhhh..",
      "..hssh..",
      "...ks...",
      "..occl..",
      "..occll.",
      "..occl..",
      "...cc...",
      "...pn...",
      "..p..n..",
      ".o....o.",
      "........",
    ],
  ],
  [
    [
      "........",
      "...hh...",
      "..hhhh..",
      "..hhhh..",
      "...hh...",
      "..lcco..",
      ".llcco..",
      "..lcco..",
      "...cc...",
      "...np...",
      "..n..p..",
      ".o....o.",
      "........",
    ],
    [
      "........",
      "...hh...",
      "..hhhh..",
      "..hhhh..",
      "...hh...",
      "..lcco..",
      ".llcco..",
      "..lcco..",
      "...cc...",
      "...pn...",
      "..p..n..",
      ".o....o.",
      "........",
    ],
  ],
  [
    [
      "........",
      "...hh...",
      "..hhhh..",
      "..hhhh..",
      "...hh...",
      "..occl..",
      "..occll.",
      "..occl..",
      "...cc...",
      "...np...",
      "..n..p..",
      ".o....o.",
      "........",
    ],
    [
      "........",
      "...hh...",
      "..hhhh..",
      "..hhhh..",
      "...hh...",
      "..occl..",
      "..occll.",
      "..occl..",
      "...cc...",
      "...pn...",
      "..p..n..",
      ".o....o.",
      "........",
    ],
  ],
];

/** One car, four headings, two wheel positions. Highlight stays on the upper left. */
const CARS: readonly (readonly string[])[][] = [
  [
    [
      "................",
      ".....oooooo.....",
      "...ooLLLLLLoo...",
      "..oLLLLLLLLLLo..",
      ".oLLLGGGGGLLLo..",
      "oLLLyGGGGGLLLyo.",
      "oDDDDDDDDDDDDDDo",
      ".oWWo......oWWo.",
      "..oo........oo..",
      "................",
      "................",
      "................",
    ],
    [
      "................",
      ".....oooooo.....",
      "...ooLLLLLLoo...",
      "..oLLLLLLLLLLo..",
      ".oLLLGGGGGLLLo..",
      "oLLLyGGGGGLLLyo.",
      "oDDDDDDDDDDDDDDo",
      "..oWWo....oWWo..",
      "..oo........oo..",
      "................",
      "................",
      "................",
    ],
  ],
  [
    [
      "................",
      ".....oooooo.....",
      "...ooLLLLLLoo...",
      "..oLLLLLLLLLLo..",
      "..oLLGGGGGLLLo..",
      ".oyLLLGGGGGyLLLo",
      "oDDDDDDDDDDDDDDo",
      ".oWWo......oWWo.",
      "..oo........oo..",
      "................",
      "................",
      "................",
    ],
    [
      "................",
      ".....oooooo.....",
      "...ooLLLLLLoo...",
      "..oLLLLLLLLLLo..",
      "..oLLGGGGGLLLo..",
      ".oyLLLGGGGGyLLLo",
      "oDDDDDDDDDDDDDDo",
      "..oWWo....oWWo..",
      "..oo........oo..",
      "................",
      "................",
      "................",
    ],
  ],
  [
    [
      "................",
      "....oooooooo....",
      "..ooLLLLLLLLoo..",
      "ooLLLLLLLLLLLLoo",
      ".oLLLGGGGGGLLLo.",
      "oLLLyGGGGGGyLLLo",
      "oDDDDDDDDDDDDDDo",
      ".oWWo......oWWo.",
      "..oo........oo..",
      "................",
      "................",
      "................",
    ],
    [
      "................",
      "....oooooooo....",
      "..ooLLLLLLLLoo..",
      "ooLLLLLLLLLLLLoo",
      ".oLLLGGGGGGLLLo.",
      "oLLLyGGGGGGyLLLo",
      "oDDDDDDDDDDDDDDo",
      "..oWWo....oWWo..",
      "..oo........oo..",
      "................",
      "................",
      "................",
    ],
  ],
  [
    [
      "................",
      "....oooooooo....",
      "..ooLLLLLLLLoo..",
      "ooLLLLLLLLLLLLoo",
      ".oLLLGGGGGGLLLo.",
      "oLLLGGGGGGyLLLyo",
      "oDDDDDDDDDDDDDDo",
      ".oWWo......oWWo.",
      "..oo........oo..",
      "................",
      "................",
      "................",
    ],
    [
      "................",
      "....oooooooo....",
      "..ooLLLLLLLLoo..",
      "ooLLLLLLLLLLLLoo",
      ".oLLLGGGGGGLLLo.",
      "oLLLGGGGGGyLLLyo",
      "oDDDDDDDDDDDDDDo",
      "..oWWo....oWWo..",
      "..oo........oo..",
      "................",
      "................",
      "................",
    ],
  ],
];

/** A walk or wheel frame. Opaque pixels are palette colors at alpha 255. */
export function actorBitmap(
  kind: "person" | "car",
  facing: Facing,
  frame: 0 | 1,
  variant: number,
): Bitmap {
  if (kind === "person") {
    const shirt = SHIRTS[variant % SHIRTS.length]!;
    return paint(PEOPLE[facing]![frame]!, PERSON_W, PERSON_H, {
      o: INK,
      h: "4c3e24",
      s: "fdcbb0",
      k: "ab947a",
      l: shirt.l,
      c: shirt.c,
      n: "625565",
      p: "3e3546",
    });
  }
  return paint(CARS[facing]![frame]!, CAR_W, CAR_H, {
    o: INK,
    L: "fbb954",
    D: "cd683d",
    G: "8fd3ff",
    y: "f9c22b",
    W: INK,
  });
}

function paint(
  rows: readonly string[],
  width: number,
  height: number,
  colors: Record<string, string>,
): Bitmap {
  if (rows.length !== height)
    throw new Error(`city life grid is ${rows.length} rows, expected ${height}`);
  const rgba = new Uint8ClampedArray(width * height * 4);
  rows.forEach((row, y) => {
    if (row.length !== width)
      throw new Error(`city life row ${y} is ${row.length} px, expected ${width}`);
    [...row].forEach((glyph, x) => {
      if (glyph === ".") return;
      const hex = colors[glyph];
      if (!hex) throw new Error(`city life glyph ${glyph}`);
      const i = (y * width + x) * 4;
      rgba[i] = Number.parseInt(hex.slice(0, 2), 16);
      rgba[i + 1] = Number.parseInt(hex.slice(2, 4), 16);
      rgba[i + 2] = Number.parseInt(hex.slice(4, 6), 16);
      rgba[i + 3] = 255;
    });
  });
  return { width, height, rgba };
}
