import { describe, expect, it } from 'vitest';
import {
  BUTTON_SIZE,
  buttonBox,
  clampOffset,
  DEFAULT_OFFSET,
  dragOffset,
  LAYER_WIDTH,
  layerBox,
  nextView,
  type OverlayEvent,
  type OverlayView,
} from '../src/core/overlay';

const DESKTOP = { width: 1280, height: 800 };
const NARROW = { width: 700, height: 800 };

describe('nextView', () => {
  it.each<[OverlayView, OverlayEvent, OverlayView]>([
    ['closed', 'toggle', 'expanded'],
    ['expanded', 'toggle', 'collapsed'],
    ['collapsed', 'toggle', 'expanded'],
    ['expanded', 'expand', 'expanded'],
    ['collapsed', 'expand', 'expanded'],
    ['closed', 'expand', 'expanded'],
    ['expanded', 'collapse', 'collapsed'],
    ['closed', 'collapse', 'closed'],
    ['expanded', 'close', 'closed'],
    ['collapsed', 'close', 'closed'],
  ])('%s + %s → %s', (view, event, next) => {
    expect(nextView(view, event)).toBe(next);
  });
});

describe('overlay geometry', () => {
  it('places the button near the top-right by default', () => {
    const box = buttonBox(DEFAULT_OFFSET, DESKTOP);
    expect(box.left + box.width).toBe(DESKTOP.width - DEFAULT_OFFSET.right);
    expect(box.top).toBe(DEFAULT_OFFSET.top);
  });

  it('keeps the button fully inside the viewport', () => {
    expect(clampOffset({ right: -50, top: -10 }, DESKTOP)).toEqual({ right: 12, top: 12 });
    expect(clampOffset({ right: 5000, top: 5000 }, DESKTOP)).toEqual({
      right: DESKTOP.width - BUTTON_SIZE - 12,
      top: DESKTOP.height - BUTTON_SIZE - 12,
    });
  });

  it('moves the button with the pointer and stops at the edges', () => {
    expect(dragOffset({ right: 100, top: 100 }, -30, 40, DESKTOP)).toEqual({ right: 130, top: 140 });
    expect(dragOffset({ right: 100, top: 100 }, 500, -500, DESKTOP)).toEqual({ right: 12, top: 12 });
  });

  it('anchors the layer under the button, right-aligned, within 80% of the height', () => {
    const button = buttonBox(DEFAULT_OFFSET, DESKTOP);
    const layer = layerBox(DEFAULT_OFFSET, DESKTOP);
    expect(layer.width).toBe(LAYER_WIDTH);
    expect(layer.left + layer.width).toBe(button.left + button.width);
    expect(layer.top).toBeGreaterThan(button.top + button.height);
    expect(layer.height).toBeLessThanOrEqual(DESKTOP.height * 0.8);
    expect(layer.top + layer.height).toBeLessThanOrEqual(DESKTOP.height);
  });

  it('opens upward when the button sits low', () => {
    const offset = { right: 20, top: 700 };
    const layer = layerBox(offset, DESKTOP);
    expect(layer.top + layer.height).toBeLessThan(buttonBox(offset, DESKTOP).top);
    expect(layer.top).toBeGreaterThanOrEqual(12);
  });

  it('stays inside narrow and tiny viewports', () => {
    for (const viewport of [NARROW, { width: 320, height: 480 }]) {
      for (const offset of [DEFAULT_OFFSET, { right: viewport.width, top: 0 }]) {
        const layer = layerBox(offset, viewport);
        expect(layer.left).toBeGreaterThanOrEqual(12);
        expect(layer.left + layer.width).toBeLessThanOrEqual(viewport.width - 12);
        expect(layer.top).toBeGreaterThanOrEqual(12);
        expect(layer.top + layer.height).toBeLessThanOrEqual(viewport.height - 12);
      }
    }
    expect(layerBox(DEFAULT_OFFSET, { width: 320, height: 480 }).width).toBe(296);
  });
});
