import { defineStore } from 'pinia';

/** Auth state: current user (authenticated) or guest session. */
export interface AuthUser {
  id: string;
  username: string;
}

export const useAuthStore = defineStore('auth', {
  state: () => ({
    /** Authenticated user profile, or null if not logged in. */
    user: null as AuthUser | null,
    /** Anonymous guest ID from sessionStorage. */
    guestId: null as string | null,
    /** True when user is in guest mode (no JWT). */
    isGuest: false,
  }),

  actions: {
    /**
     * Initialize guest session: generate UUID via crypto.randomUUID()
     * and save to sessionStorage. If guestId already exists in
     * sessionStorage, reuse it (idempotent within the session).
     */
    initGuestSession(): void {
      const existing = sessionStorage.getItem('guestId');
      if (existing) {
        this.guestId = existing;
      } else {
        const id = crypto.randomUUID();
        sessionStorage.setItem('guestId', id);
        this.guestId = id;
      }
      this.isGuest = true;
    },

    /**
     * Restore guestId from sessionStorage on app re-initialization
     * (e.g. component remount within the same session).
     */
    loadFromSession(): void {
      const stored = sessionStorage.getItem('guestId');
      if (stored) {
        this.guestId = stored;
        this.isGuest = true;
      }
    },

    /** Set authenticated user and clear guest state. */
    setUser(user: AuthUser): void {
      this.user = user;
      this.isGuest = false;
    },

    /** Clear auth state on logout. */
    clearUser(): void {
      this.user = null;
    },
  },
});
