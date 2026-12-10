export type OverlayView = 'closed' | 'collapsed' | 'expanded';
export type OverlayEvent = 'toggle' | 'expand' | 'collapse' | 'close';
export type OverlayCommand = Extract<OverlayEvent, 'toggle' | 'expand'>;

const NEXT: Record<OverlayView, Record<OverlayEvent, OverlayView>> = {
  closed: { toggle: 'expanded', expand: 'expanded', collapse: 'closed', close: 'closed' },
  collapsed: { toggle: 'expanded', expand: 'expanded', collapse: 'collapsed', close: 'closed' },
  expanded: { toggle: 'collapsed', expand: 'expanded', collapse: 'collapsed', close: 'closed' },
};

export function nextView(view: OverlayView, event: OverlayEvent): OverlayView {
  return NEXT[view][event];
}

export const BUTTON_SIZE = 44;
export const LAYER_WIDTH = 380;
const EDGE = 12;
const GAP = 8;
const MAX_HEIGHT_RATIO = 0.8;

export interface Offset {
  right: number;
  top: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const DEFAULT_OFFSET: Offset = { right: 20, top: 88 };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

export function clampOffset({ right, top }: Offset, viewport: Viewport): Offset {
  return {
    right: clamp(right, EDGE, viewport.width - BUTTON_SIZE - EDGE),
    top: clamp(top, EDGE, viewport.height - BUTTON_SIZE - EDGE),
  };
}

export function dragOffset(start: Offset, dx: number, dy: number, viewport: Viewport): Offset {
  return clampOffset({ right: start.right - dx, top: start.top + dy }, viewport);
}

export function buttonBox(offset: Offset, viewport: Viewport): Box {
  const { right, top } = clampOffset(offset, viewport);
  return { left: viewport.width - right - BUTTON_SIZE, top, width: BUTTON_SIZE, height: BUTTON_SIZE };
}

export function layerBox(offset: Offset, viewport: Viewport): Box {
  const button = buttonBox(offset, viewport);
  const width = Math.min(LAYER_WIDTH, viewport.width - 2 * EDGE);
  const left = clamp(button.left + BUTTON_SIZE - width, EDGE, viewport.width - EDGE - width);
  const cap = Math.round(viewport.height * MAX_HEIGHT_RATIO);
  const below = viewport.height - (button.top + BUTTON_SIZE + GAP) - EDGE;
  const above = button.top - GAP - EDGE;
  if (below >= above) return { left, top: button.top + BUTTON_SIZE + GAP, width, height: Math.min(cap, below) };
  const height = Math.min(cap, above);
  return { left, top: button.top - GAP - height, width, height };
}
