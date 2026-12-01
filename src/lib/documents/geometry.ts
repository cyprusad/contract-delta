import type { BBox } from './types';

type Viewport = { width: number; height: number; transform: number[] };

/** Convert PDF-space corners through PDF.js's viewport into bottom-left-origin PDF-point boxes. */
export function pointsToBBox(points: Array<[number, number]>, page: number, viewport: Viewport): BBox {
  const [a, b, c, d, e, f] = viewport.transform;
  const converted = points.map(([x, y]) => {
    const screenX = a * x + c * y + e;
    const screenY = b * x + d * y + f;
    return [screenX, viewport.height - screenY] as const;
  });
  const xs = converted.map(([x]) => x);
  const ys = converted.map(([, y]) => y);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return {
    page,
    x: round(left),
    y: round(top),
    w: round(Math.max(...xs) - left),
    h: round(Math.max(...ys) - top),
  };
}

export function rectToBBox(rect: [number, number, number, number], page: number, viewport: Viewport): BBox {
  const [x0, y0, x1, y1] = rect;
  return pointsToBBox([[x0, y0], [x0, y1], [x1, y0], [x1, y1]], page, viewport);
}

export function textItemToBBox(
  item: { transform: number[]; width: number; height: number },
  page: number,
  viewport: Viewport,
): BBox {
  const [a, b, c, d, e, f] = item.transform;
  const xLength = Math.hypot(a, b) || 1;
  const yLength = Math.hypot(c, d) || 1;
  const height = item.height || yLength;
  const ux = a / xLength;
  const uy = b / xLength;
  const vx = c / yLength;
  const vy = d / yLength;
  return pointsToBBox([
    [e, f], [e + ux * item.width, f + uy * item.width],
    [e + vx * height, f + vy * height],
    [e + ux * item.width + vx * height, f + uy * item.width + vy * height],
  ], page, viewport);
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}
