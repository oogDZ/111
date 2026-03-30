// Unit-тесты для jwtVerify middleware
// TC-20: extractUserFromHandshake с валидным JWT → {userId, username}
// TC-21: extractUserFromHandshake с expired JWT → null; соединение не блокируется

import jwt from "jsonwebtoken";
import { extractUserFromHandshake } from "../../src/middleware/jwtVerify";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Создаёт минимальный mock Socket с заданным cookie-заголовком */
function makeSocket(cookie: string | undefined): Parameters<typeof extractUserFromHandshake>[0] {
  return {
    handshake: {
      headers: {
        cookie,
      },
    },
  } as Parameters<typeof extractUserFromHandshake>[0];
}

// ---------------------------------------------------------------------------
// TC-20: Валидный JWT → {userId, username}
// Fixture: connection_with_jwt
//   socketId: "sock_def456"
//   userId:   "550e8400-e29b-41d4-a716-446655440000"
//   username: "player_one"
// ---------------------------------------------------------------------------

describe("TC-20 — extractUserFromHandshake с валидным JWT", () => {
  const TEST_SECRET = "test-secret";
  const TEST_USER_ID = "550e8400-e29b-41d4-a716-446655440000";
  const TEST_USERNAME = "player_one";

  beforeEach(() => {
    process.env["JWT_SECRET"] = TEST_SECRET;
  });

  afterEach(() => {
    delete process.env["JWT_SECRET"];
  });

  it("возвращает {userId, username} при валидном JWT в cookie", () => {
    const token = jwt.sign(
      { sub: TEST_USER_ID, username: TEST_USERNAME },
      TEST_SECRET,
      { expiresIn: "24h" },
    );
    const socket = makeSocket(`token=${token}`);

    const result = extractUserFromHandshake(socket);

    expect(result).not.toBeNull();
    expect(result?.userId).toBe(TEST_USER_ID);
    expect(result?.username).toBe(TEST_USERNAME);
  });

  it("корректно парсит cookie с дополнительными полями перед token=", () => {
    const token = jwt.sign(
      { sub: TEST_USER_ID, username: TEST_USERNAME },
      TEST_SECRET,
      { expiresIn: "24h" },
    );
    const socket = makeSocket(`sessionid=abc123; token=${token}; path=/`);

    const result = extractUserFromHandshake(socket);

    expect(result).not.toBeNull();
    expect(result?.userId).toBe(TEST_USER_ID);
  });
});

// ---------------------------------------------------------------------------
// TC-21: Expired JWT → null; соединение не блокируется (гостевой режим)
// Fixture: expired_jwt
//   exp: 1700000000 (прошедший timestamp)
// ---------------------------------------------------------------------------

describe("TC-21 — extractUserFromHandshake с expired JWT → null", () => {
  const TEST_SECRET = "test-secret";
  const TEST_USER_ID = "550e8400-e29b-41d4-a716-446655440000";
  const TEST_USERNAME = "player_one";

  beforeEach(() => {
    process.env["JWT_SECRET"] = TEST_SECRET;
  });

  afterEach(() => {
    delete process.env["JWT_SECRET"];
  });

  it("возвращает null при истёкшем JWT (expiresIn: -1)", () => {
    const expiredToken = jwt.sign(
      { sub: TEST_USER_ID, username: TEST_USERNAME },
      TEST_SECRET,
      { expiresIn: -1 },
    );
    const socket = makeSocket(`token=${expiredToken}`);

    const result = extractUserFromHandshake(socket);

    expect(result).toBeNull();
  });

  it("не бросает исключение при истёкшем JWT", () => {
    const expiredToken = jwt.sign(
      { sub: TEST_USER_ID, username: TEST_USERNAME },
      TEST_SECRET,
      { expiresIn: -1 },
    );
    const socket = makeSocket(`token=${expiredToken}`);

    expect(() => extractUserFromHandshake(socket)).not.toThrow();
  });
});

// ---------------------------------------------------------------------------
// Граничные случаи: отсутствие cookie, пустой токен, неверная подпись
// ---------------------------------------------------------------------------

describe("extractUserFromHandshake — граничные случаи", () => {
  const TEST_SECRET = "test-secret";

  beforeEach(() => {
    process.env["JWT_SECRET"] = TEST_SECRET;
  });

  afterEach(() => {
    delete process.env["JWT_SECRET"];
  });

  it("возвращает null если cookie отсутствует", () => {
    const socket = makeSocket(undefined);
    expect(extractUserFromHandshake(socket)).toBeNull();
  });

  it("возвращает null если поле token= отсутствует в cookie", () => {
    const socket = makeSocket("sessionid=abc123");
    expect(extractUserFromHandshake(socket)).toBeNull();
  });

  it("возвращает null при неверной подписи JWT", () => {
    const tokenWithWrongSig = jwt.sign(
      { sub: "user-id", username: "user" },
      "wrong-secret",
      { expiresIn: "24h" },
    );
    const socket = makeSocket(`token=${tokenWithWrongSig}`);

    expect(extractUserFromHandshake(socket)).toBeNull();
  });

  it("возвращает null если JWT_SECRET не задан", () => {
    delete process.env["JWT_SECRET"];

    const token = jwt.sign(
      { sub: "user-id", username: "user" },
      TEST_SECRET,
      { expiresIn: "24h" },
    );
    const socket = makeSocket(`token=${token}`);

    expect(extractUserFromHandshake(socket)).toBeNull();
  });
});
