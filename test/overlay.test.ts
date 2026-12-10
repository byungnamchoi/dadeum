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
const SHORT = { width: 700, height: 360 };

describe('nextView', () => {
  it.each<[OverlayView, OverlayEvent, OverlayView]>([
    ['collapsed', 'toggle', 'expanded'],
    ['expanded', 'toggle', 'collapsed'],
    ['collapsed', 'expand', 'expanded'],
    ['expanded', 'expand', 'expanded'],
    ['expanded', 'collapse', 'collapsed'],
    ['collapsed', 'collapse', 'collapsed'],
  ])('%s + %s → %s', (view, event, next) => {
    expect(nextView(view, event)).toBe(next);
  });
});

describe('overlay geometry', () => {
  it('places the button at the bottom-right by default', () => {
    const box = buttonBox(DEFAULT_OFFSET, DESKTOP);
    expect(box.left + box.width).toBe(DESKTOP.width - DEFAULT_OFFSET.right);
    expect(box.top + box.height).toBe(DESKTOP.height - DEFAULT_OFFSET.bottom);
  });

  it('keeps the button fully inside the viewport', () => {
    expect(clampOffset({ right: -50, bottom: -10 }, DESKTOP)).toEqual({ right: 12, bottom: 12 });
    expect(clampOffset({ right: 5000, bottom: 5000 }, DESKTOP)).toEqual({
      right: DESKTOP.width - BUTTON_SIZE - 12,
      bottom: DESKTOP.height - BUTTON_SIZE - 12,
    });
  });

  it('moves the button with the pointer and stops at the edges', () => {
    expect(dragOffset({ right: 100, bottom: 100 }, -30, -40, DESKTOP)).toEqual({ right: 130, bottom: 140 });
    expect(dragOffset({ right: 100, bottom: 100 }, 500, 500, DESKTOP)).toEqual({ right: 12, bottom: 12 });
  });

  it('opens the layer above the button, right-aligned, within 80% of the height', () => {
    for (const viewport of [DESKTOP, NARROW, SHORT]) {
      const button = buttonBox(DEFAULT_OFFSET, viewport);
      const layer = layerBox(DEFAULT_OFFSET, viewport);
      expect(layer.width).toBe(LAYER_WIDTH);
      expect(layer.left + layer.width).toBe(button.left + button.width);
      expect(layer.top + layer.height).toBe(button.top - 8);
      expect(layer.top).toBeGreaterThanOrEqual(12);
      expect(layer.height).toBeLessThanOrEqual(viewport.height * 0.8);
    }
  });

  it('opens downward when the button is dragged to the top', () => {
    const offset = { right: 20, bottom: 700 };
    const layer = layerBox(offset, DESKTOP);
    expect(layer.top).toBeGreaterThan(buttonBox(offset, DESKTOP).top + BUTTON_SIZE);
    expect(layer.top + layer.height).toBeLessThanOrEqual(DESKTOP.height - 12);
  });

  it('stays inside narrow and tiny viewports', () => {
    for (const viewport of [NARROW, SHORT, { width: 320, height: 480 }]) {
      for (const offset of [DEFAULT_OFFSET, { right: viewport.width, bottom: viewport.height }]) {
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
