// One painted window, two phases. Renderer only: the city model does not change.
// Both colors are already in the palette and already used as lit windows
// (ART_DIRECTION.md §6, §11). The building stays put; only those pixels recolor.

/** Warm lit window, palette `fbb954`. */
export const LIT_WINDOW: readonly [number, number, number] = [0xfb, 0xb9, 0x54];
/** Cool lit window, palette `8fd3ff`. The second phase. */
export const COOL_WINDOW: readonly [number, number, number] = [0x8f, 0xd3, 0xff];

/**
 * Frame rate of the phase swap. Art direction asks for 4–8 fps on small elements
 * and forbids the building itself from moving.
 */
export const WINDOW_FPS = 6;

/** A real pane is 2×3. Specks and whole glass walls are not one window. */
const MIN_PANE = 2;
const MAX_PANE = 12;

export interface PixelPoint {
  x: number;
  y: number;
}

/**
 * The topmost lit window already painted in `rgba` (row-major, 4 bytes per pixel).
 * Panes are 4-connected. Returns null when no pane is in range.
 */
export function findLitWindow(
  rgba: ArrayLike<number>,
  width: number,
  height: number,
): PixelPoint[] | null {
  const seen = new Uint8Array(width * height);
  let best: PixelPoint[] | null = null;
  const lit = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return (
      rgba[i] === LIT_WINDOW[0] &&
      rgba[i + 1] === LIT_WINDOW[1] &&
      rgba[i + 2] === LIT_WINDOW[2] &&
      rgba[i + 3] === 255
    );
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = y * width + x;
      if (seen[start] || !lit(x, y)) continue;
      const pane: PixelPoint[] = [];
      const stack: PixelPoint[] = [{ x, y }];
      seen[start] = 1;
      while (stack.length > 0) {
        const point = stack.pop()!;
        pane.push(point);
        const neighbors: PixelPoint[] = [
          { x: point.x + 1, y: point.y },
          { x: point.x - 1, y: point.y },
          { x: point.x, y: point.y + 1 },
          { x: point.x, y: point.y - 1 },
        ];
        for (const next of neighbors) {
          if (next.x < 0 || next.y < 0 || next.x >= width || next.y >= height) continue;
          const index = next.y * width + next.x;
          if (seen[index] || !lit(next.x, next.y)) continue;
          seen[index] = 1;
          stack.push(next);
        }
      }
      if (pane.length < MIN_PANE || pane.length > MAX_PANE) continue;
      if (!best || paneBeats(pane, best)) best = pane;
    }
  }
  return best;
}

/** A copy of `rgba` with one pane recolored. Alpha stays fully opaque. */
export function withWindowPhase(
  rgba: Uint8ClampedArray,
  width: number,
  pane: readonly PixelPoint[],
  color: readonly [number, number, number],
): Uint8ClampedArray {
  const next = new Uint8ClampedArray(rgba);
  for (const point of pane) {
    const i = (point.y * width + point.x) * 4;
    next[i] = color[0];
    next[i + 1] = color[1];
    next[i + 2] = color[2];
    next[i + 3] = 255;
  }
  return next;
}

/** Topmost, then leftmost. */
function paneBeats(candidate: readonly PixelPoint[], current: readonly PixelPoint[]): boolean {
  const top = (pane: readonly PixelPoint[]) => Math.min(...pane.map((p) => p.y));
  const left = (pane: readonly PixelPoint[]) => Math.min(...pane.map((p) => p.x));
  const candidateTop = top(candidate);
  const currentTop = top(current);
  if (candidateTop !== currentTop) return candidateTop < currentTop;
  return left(candidate) < left(current);
}
