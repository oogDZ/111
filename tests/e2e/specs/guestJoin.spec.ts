import { test, expect } from '@playwright/test';
import { connectGuest, waitForEvent } from '../helpers/socketHelper';

/**
 * TC-59: E2E гостевой вход и начало игры (STS-1, REQ-13, INT-1)
 *
 * Fixture: e2e_guest_join
 * guestId: "e2e-guest-001", selectedClass: "sniper", name: "E2EGuest"
 */

const GUEST_ID = 'e2e-guest-001';

test.describe('TC-59: E2E гостевой вход', () => {
  test('загружается AuthScreen при открытии baseURL', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('[data-testid="auth-screen"]')).toBeVisible({
      timeout: 10_000,
    });
  });

  test('клик «Играть как гость» открывает ClassSelectScreen с тремя классами', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('[data-testid="auth-screen"]')).toBeVisible({
      timeout: 10_000,
    });

    await page.getByText('Играть как гость').click();

    await expect(page.locator('[data-testid="class-select-screen"]')).toBeVisible({
      timeout: 5_000,
    });

    await expect(page.getByText('Снайпер')).toBeVisible();
    await expect(page.getByText('Танк')).toBeVisible();
    await expect(page.getByText('Штурмовик')).toBeVisible();
  });

  test('выбор класса «Снайпер» — game-canvas появляется и gameStateDelta приходит', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.locator('[data-testid="auth-screen"]')).toBeVisible({
      timeout: 10_000,
    });

    await page.getByText('Играть как гость').click();
    await expect(page.locator('[data-testid="class-select-screen"]')).toBeVisible({
      timeout: 5_000,
    });

    await page.getByText('Снайпер').click();

    await expect(page.locator('[data-testid="game-canvas"]')).toBeVisible({
      timeout: 5_000,
    });

    // Прямая проверка через Socket.IO — убедиться, что gameStateDelta поступает
    const socket = connectGuest(GUEST_ID);
    try {
      await waitForEvent(socket, 'gameStateDelta', 3_000);
    } finally {
      socket.disconnect();
    }
  });
});
