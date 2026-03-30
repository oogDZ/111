/**
 * TC-71: При инициализации игрового экрана создаются 3 слоя рендеринга:
 *   - Canvas behind (z:0, трейлы)
 *   - SVG (z:1, игровые объекты)
 *   - Canvas front (z:2, эффекты)
 * Каждый слой имеет корректный z-index и размеры viewport (800×600).
 */
import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia } from 'pinia';
import GameCanvas from '../../components/game/GameCanvas.vue';

describe('TC-71: 3 rendering layers init', () => {
  it('renders canvas#behind with z-index 0 and 800×600', () => {
    const wrapper = mount(GameCanvas, {
      global: { plugins: [createPinia()] },
    });

    const canvas = wrapper.find('canvas#behind');
    expect(canvas.exists(), 'canvas#behind should exist').toBe(true);

    const el = canvas.element as HTMLCanvasElement;
    expect(el.width, 'canvas#behind width should be 800').toBe(800);
    expect(el.height, 'canvas#behind height should be 600').toBe(600);

    const zIndex = el.style.zIndex;
    expect(zIndex, 'canvas#behind z-index should be 0').toBe('0');
  });

  it('renders svg#objects with z-index 1 and 800×600', () => {
    const wrapper = mount(GameCanvas, {
      global: { plugins: [createPinia()] },
    });

    const svg = wrapper.find('svg#objects');
    expect(svg.exists(), 'svg#objects should exist').toBe(true);

    const el = svg.element as SVGSVGElement;
    expect(el.getAttribute('width'), 'svg#objects width should be 800').toBe('800');
    expect(el.getAttribute('height'), 'svg#objects height should be 600').toBe('600');

    const zIndex = (el as unknown as HTMLElement).style.zIndex;
    expect(zIndex, 'svg#objects z-index should be 1').toBe('1');
  });

  it('renders canvas#front with z-index 2 and 800×600', () => {
    const wrapper = mount(GameCanvas, {
      global: { plugins: [createPinia()] },
    });

    const canvas = wrapper.find('canvas#front');
    expect(canvas.exists(), 'canvas#front should exist').toBe(true);

    const el = canvas.element as HTMLCanvasElement;
    expect(el.width, 'canvas#front width should be 800').toBe(800);
    expect(el.height, 'canvas#front height should be 600').toBe(600);

    const zIndex = el.style.zIndex;
    expect(zIndex, 'canvas#front z-index should be 2').toBe('2');
  });

  it('has layers in correct z-index order: 0 < 1 < 2', () => {
    const wrapper = mount(GameCanvas, {
      global: { plugins: [createPinia()] },
    });

    const behind = (wrapper.find('canvas#behind').element as HTMLElement).style.zIndex;
    const objects = (wrapper.find('svg#objects').element as unknown as HTMLElement).style.zIndex;
    const front = (wrapper.find('canvas#front').element as HTMLElement).style.zIndex;

    expect(Number(behind)).toBeLessThan(Number(objects));
    expect(Number(objects)).toBeLessThan(Number(front));
  });
});
