/**
 * TC-1: При инициализации приложения генерируется анонимный guestId (UUID)
 * и сохраняется в sessionStorage. При повторной инициализации используется
 * тот же guestId в пределах сессии.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { setActivePinia, createPinia } from 'pinia';
import { useAuthStore } from '../../stores/authStore';

describe('TC-1: guest session initialization', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    sessionStorage.clear();
  });

  it('generates a UUID and saves it to sessionStorage on first call', () => {
    const store = useAuthStore();
    store.initGuestSession();

    const saved = sessionStorage.getItem('guestId');
    expect(saved, 'guestId should be saved to sessionStorage').not.toBeNull();

    // UUID v4 format: xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx
    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(saved, 'guestId should match UUID format').toMatch(uuidPattern);

    expect(store.guestId, 'store.guestId should match sessionStorage value').toBe(saved);
    expect(store.isGuest, 'isGuest should be true after initGuestSession').toBe(true);
  });

  it('reuses existing guestId on repeated calls within same session', () => {
    const store = useAuthStore();

    // First call — generates UUID
    store.initGuestSession();
    const firstId = store.guestId;

    // Second call — should reuse existing UUID
    store.initGuestSession();
    const secondId = store.guestId;

    expect(firstId, 'guestId should not change on repeated initGuestSession').toBe(secondId);
    expect(sessionStorage.getItem('guestId'), 'sessionStorage value should remain the same').toBe(firstId);
  });

  it('loads guestId from sessionStorage via loadFromSession', () => {
    const existingId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890';
    sessionStorage.setItem('guestId', existingId);

    const store = useAuthStore();
    store.loadFromSession();

    expect(store.guestId, 'guestId should be loaded from sessionStorage').toBe(existingId);
    expect(store.isGuest, 'isGuest should be true after loadFromSession').toBe(true);
  });

  it('does not set isGuest if sessionStorage is empty on loadFromSession', () => {
    const store = useAuthStore();
    store.loadFromSession();

    expect(store.guestId, 'guestId should be null when sessionStorage is empty').toBeNull();
    expect(store.isGuest, 'isGuest should remain false').toBe(false);
  });
});
