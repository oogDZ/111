// authService — HTTP-клиент для auth /internal/match-result
// SSOT: game-server.md § "auth — запись результатов матча" | Issue #32 (TASK-22)
//
// Вызывается при отключении авторизованного игрока.
// При недоступности auth — retry до 3 раз с exponential backoff (1s, 2s, 4s);
// после исчерпания попыток — логировать ошибку, запрос теряется.

const AUTH_URL = process.env["AUTH_URL"] ?? "http://auth:4000";
const INTERNAL_SECRET = process.env["INTERNAL_SECRET"] ?? "";

const RETRY_DELAYS_MS = [1000, 2000, 4000];

async function postMatchResult(
  userId: string,
  kills: number,
  deaths: number,
  timePlayed: number,
  attempt: number,
): Promise<void> {
  const response = await fetch(`${AUTH_URL}/internal/match-result`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Internal-Secret": INTERNAL_SECRET,
    },
    body: JSON.stringify({ userId, kills, deaths, timePlayed }),
  });

  if (!response.ok) {
    throw new Error(`auth responded with status ${response.status} (attempt ${attempt})`);
  }
}

async function reportMatchResultWithRetry(
  userId: string,
  kills: number,
  deaths: number,
  timePlayed: number,
): Promise<void> {
  for (let i = 0; i <= RETRY_DELAYS_MS.length; i++) {
    try {
      await postMatchResult(userId, kills, deaths, timePlayed, i + 1);
      return;
    } catch (err) {
      if (i < RETRY_DELAYS_MS.length) {
        const delay = RETRY_DELAYS_MS[i]!;
        await new Promise<void>((resolve) => setTimeout(resolve, delay));
      } else {
        console.error(
          `[authService] reportMatchResult failed after ${i + 1} attempts for userId=${userId}:`,
          err,
        );
      }
    }
  }
}

/**
 * Отправляет результат матча игрока в auth-сервис.
 * Вызывается только для авторизованных игроков (с userId).
 * Async, не блокирует — запускается без await.
 */
export function reportMatchResult(
  userId: string,
  kills: number,
  deaths: number,
  timePlayed: number,
): void {
  reportMatchResultWithRetry(userId, kills, deaths, timePlayed).catch((err) => {
    console.error("[authService] unexpected error in reportMatchResultWithRetry:", err);
  });
}
