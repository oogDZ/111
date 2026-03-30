<template>
  <!--
    FogOfWar.vue — SVG fog-of-war overlay.

    Renders an opaque dark mask over the entire map and cuts out the visibility
    polygon computed by useFogOfWar (via useRenderer) using an SVG <clipPath>.
    Only the area inside the clip polygon is visible; everything else is covered
    by a semi-transparent dark rectangle.

    The camera transform (`translateX` / `translateY`) is applied to the inner
    <g> to keep the fog aligned with the other rendering layers (CanvasBehind,
    SvgLayer, CanvasFront) which use the same camera offset.

    Props:
      - fogPolygon  — FogPolygon (Point[]) from useFogOfWar; updated each rAF tick
      - cameraX     — camera top-left X in world coordinates (from useRenderer)
      - cameraY     — camera top-left Y in world coordinates (from useRenderer)
      - width       — viewport width  (default 800, matches GameCanvas)
      - height      — viewport height (default 600, matches GameCanvas)
  -->
  <svg
    class="fog-of-war"
    :width="width"
    :height="height"
    :viewBox="`0 0 ${width} ${height}`"
    style="position: absolute; top: 0; left: 0; z-index: 3; pointer-events: none"
    aria-hidden="true"
    data-testid="fog-of-war"
  >
    <defs>
      <!--
        fogClip: defines the visible area as the fog polygon.
        Everything inside the clip polygon will show through.
      -->
      <clipPath id="fogClip">
        <!--
          The polygon is in world coordinates, so we translate it by -camera
          to convert to viewport space. This matches the camera transform applied
          to the other layers.
        -->
        <polygon
          :transform="`translate(${-cameraX}, ${-cameraY})`"
          :points="fogPointsString"
          data-testid="fog-polygon"
        />
      </clipPath>
    </defs>

    <!--
      The dark mask covers the entire viewport.
      clip-path="url(#fogClip)" cuts out the visibility polygon,
      revealing the layers below within the visible area.
    -->
    <rect
      x="0"
      y="0"
      :width="width"
      :height="height"
      fill="rgba(0,0,0,0.7)"
      clip-path="url(#fogClip)"
      data-testid="fog-mask"
    />
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { FogPolygon } from '../../composables/useFogOfWar';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

const props = withDefaults(
  defineProps<{
    /** Visibility polygon from useFogOfWar — updated every rAF tick. */
    fogPolygon: FogPolygon;
    /** Camera top-left X in world coordinates (from useRenderer). */
    cameraX: number;
    /** Camera top-left Y in world coordinates (from useRenderer). */
    cameraY: number;
    /** Viewport width in pixels (should match GameCanvas width). */
    width?: number;
    /** Viewport height in pixels (should match GameCanvas height). */
    height?: number;
  }>(),
  {
    width: 800,
    height: 600,
  },
);

// ---------------------------------------------------------------------------
// Derived SVG string
// ---------------------------------------------------------------------------

/**
 * Convert FogPolygon (Point[]) to SVG <polygon points> string format:
 * "x1,y1 x2,y2 x3,y3 ..."
 *
 * Returns an empty string when the polygon has no vertices (fog disabled /
 * not yet computed), which renders no clip and the mask covers everything.
 */
const fogPointsString = computed<string>(() => {
  if (props.fogPolygon.length === 0) return '';
  return props.fogPolygon.map((p) => `${p.x},${p.y}`).join(' ');
});
</script>
