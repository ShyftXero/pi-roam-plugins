/** Coordinates are CSS pixels relative to the usable (safe-area inset) viewport. */
export type Size = { width: number; height: number };
export type Rect = Size & { x: number; y: number };
export type Gesture = 'move' | 'resize';
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function contain(rect: Rect, view: Size): Rect {
  const width = clamp(rect.width, Math.min(288, view.width), view.width);
  const height = clamp(rect.height, Math.min(160, view.height), view.height);
  return { width, height, x: clamp(rect.x, 0, view.width - width), y: clamp(rect.y, 0, view.height - height) };
}

export function initialRect(view: Size): Rect {
  const compact = view.width <= 640 || view.height <= 440;
  const width = compact ? view.width - 12 : Math.min(1152, Math.round(.96 * view.width));
  const height = compact ? view.height - 12 : Math.min(736, Math.round(.9 * view.height));
  return contain({ width, height, x: Math.round((view.width-width)/2), y: Math.round((view.height-height)/2) }, view);
}

export function adjust(kind: Gesture, start: Rect, dx: number, dy: number, view: Size): Rect {
  const r = contain(start, view);
  if (kind === 'move') return contain({ ...r, x: r.x + dx, y: r.y + dy }, view);
  // The upper left corner stays anchored even when the pointer overshoots an edge.
  return contain({ ...r, width: Math.min(view.width-r.x, r.width+dx), height: Math.min(view.height-r.y, r.height+dy) }, view);
}
