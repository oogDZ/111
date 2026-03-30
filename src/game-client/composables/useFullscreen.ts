import { ref, onUnmounted } from 'vue';

/**
 * useFullscreen — manages Fullscreen API for the game.
 *
 * Wraps `document.documentElement.requestFullscreen()` /
 * `document.exitFullscreen()` and keeps `isFullscreen` reactive.
 *
 * Usage:
 * ```ts
 * const { isFullscreen, toggleFullscreen } = useFullscreen();
 * ```
 */
export function useFullscreen() {
  /** Whether the document is currently in fullscreen mode. */
  const isFullscreen = ref<boolean>(!!document.fullscreenElement);

  function handleFullscreenChange(): void {
    isFullscreen.value = !!document.fullscreenElement;
  }

  document.addEventListener('fullscreenchange', handleFullscreenChange);

  onUnmounted(() => {
    document.removeEventListener('fullscreenchange', handleFullscreenChange);
  });

  /**
   * Toggle fullscreen: enter if not active, exit if active.
   * Requests fullscreen on the root `<html>` element so all layers are covered.
   */
  function toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {
        // Silently ignore errors (e.g. permission denied in some browsers).
      });
    } else {
      document.exitFullscreen().catch(() => {
        // Silently ignore errors.
      });
    }
  }

  return { isFullscreen, toggleFullscreen };
}
