/**
 * TC-11 (component): FogOfWar.vue SVG overlay.
 *
 * Verifies that:
 *   - The component renders an SVG with the correct data-testid attributes.
 *   - The fog polygon `<polygon>` element has the correct `points` string
 *     derived from the FogPolygon prop.
 *   - Camera transform is applied to the polygon (translate attribute).
 *   - An empty polygon renders an empty `points` attribute (full fog).
 *   - The dark mask `<rect>` has the expected fill colour.
 *   - When the polygon updates (reactive prop change), the rendered `points`
 *     string updates accordingly.
 */
import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import FogOfWar from '../../components/game/FogOfWar.vue';
import type { FogPolygon } from '../../composables/useFogOfWar';

// ---------------------------------------------------------------------------
// Fixture
// ---------------------------------------------------------------------------

/** Simple triangle polygon for basic tests. */
const trianglePolygon: FogPolygon = [
  { x: 100, y: 200 },
  { x: 300, y: 150 },
  { x: 250, y: 400 },
];

/** Expected SVG points string for the triangle fixture. */
const trianglePointsString = '100,200 300,150 250,400';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('FogOfWar.vue SVG overlay', () => {
  it('renders the SVG element with data-testid="fog-of-war"', () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX: 0,
        cameraY: 0,
      },
    });

    const svg = wrapper.find('[data-testid="fog-of-war"]');
    expect(svg.exists(), 'fog-of-war SVG should exist').toBe(true);
    expect(svg.element.tagName.toLowerCase()).toBe('svg');
  });

  it('renders <polygon> with correct points string from fogPolygon prop', () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX: 0,
        cameraY: 0,
      },
    });

    const polygon = wrapper.find('[data-testid="fog-polygon"]');
    expect(polygon.exists(), 'fog-polygon should exist').toBe(true);
    expect(polygon.attributes('points')).toBe(trianglePointsString);
  });

  it('applies camera transform translate(-cameraX, -cameraY) to the polygon', () => {
    const cameraX = 120;
    const cameraY = 80;

    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX,
        cameraY,
      },
    });

    const polygon = wrapper.find('[data-testid="fog-polygon"]');
    const transform = polygon.attributes('transform');
    expect(transform, 'polygon should have translate transform').toBe(
      `translate(${-cameraX}, ${-cameraY})`,
    );
  });

  it('renders dark mask <rect> with fill rgba(0,0,0,0.7)', () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX: 0,
        cameraY: 0,
      },
    });

    const rect = wrapper.find('[data-testid="fog-mask"]');
    expect(rect.exists(), 'fog-mask rect should exist').toBe(true);
    expect(rect.attributes('fill')).toBe('rgba(0,0,0,0.7)');
  });

  it('renders empty points string when fogPolygon is empty (full fog)', () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: [] as FogPolygon,
        cameraX: 0,
        cameraY: 0,
      },
    });

    const polygon = wrapper.find('[data-testid="fog-polygon"]');
    expect(polygon.exists(), 'fog-polygon should exist even with empty polygon').toBe(true);
    expect(polygon.attributes('points')).toBe('');
  });

  it('uses default width 800 and height 600 when not provided', () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX: 0,
        cameraY: 0,
      },
    });

    const svg = wrapper.find('[data-testid="fog-of-war"]');
    expect(svg.attributes('width')).toBe('800');
    expect(svg.attributes('height')).toBe('600');
  });

  it('uses custom width and height when provided', () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX: 0,
        cameraY: 0,
        width: 1920,
        height: 1080,
      },
    });

    const svg = wrapper.find('[data-testid="fog-of-war"]');
    expect(svg.attributes('width')).toBe('1920');
    expect(svg.attributes('height')).toBe('1080');
  });

  it('updates points string reactively when fogPolygon prop changes', async () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX: 0,
        cameraY: 0,
      },
    });

    // Initial state
    const polygon = wrapper.find('[data-testid="fog-polygon"]');
    expect(polygon.attributes('points')).toBe(trianglePointsString);

    // Update the polygon
    const newPolygon: FogPolygon = [
      { x: 10, y: 20 },
      { x: 30, y: 40 },
    ];
    await wrapper.setProps({ fogPolygon: newPolygon });

    expect(polygon.attributes('points')).toBe('10,20 30,40');
  });

  it('updates camera transform reactively when cameraX/cameraY props change', async () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX: 0,
        cameraY: 0,
      },
    });

    const polygon = wrapper.find('[data-testid="fog-polygon"]');
    expect(polygon.attributes('transform')).toBe('translate(0, 0)');

    await wrapper.setProps({ cameraX: 200, cameraY: 150 });

    expect(polygon.attributes('transform')).toBe('translate(-200, -150)');
  });

  it('has pointer-events: none so it does not block game interaction', () => {
    const wrapper = mount(FogOfWar, {
      props: {
        fogPolygon: trianglePolygon,
        cameraX: 0,
        cameraY: 0,
      },
    });

    const svg = wrapper.find('[data-testid="fog-of-war"]');
    const style = (svg.element as SVGSVGElement).style.pointerEvents;
    expect(style, 'fog SVG should have pointer-events: none').toBe('none');
  });
});
