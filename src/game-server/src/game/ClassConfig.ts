// ClassConfig — характеристики классов игроков.
// Единственный источник истины (SSOT) для баланса игры.
// Числовые значения: Design SVC-2 § 9.

// ---------------------------------------------------------------------------
// Конфигурация отдельного класса
// ---------------------------------------------------------------------------

export interface SniperConfig {
  readonly hp: number;
  readonly maxHp: number;
  readonly speed: number;
  /** Базовый урон обычного снаряда */
  readonly damage: number;
  /** Урон снайперского выстрела (Q-способность) */
  readonly abilityDamage: number;
  /** Кулдаун Q-способности, мс */
  readonly abilityCooldown: number;
  /** Скорость снаряда (пикс/тик) */
  readonly projectileSpeed: number;
}

export interface TankConfig {
  readonly hp: number;
  readonly maxHp: number;
  readonly speed: number;
  readonly damage: number;
  /** Множитель урона лазера (Q-способность) */
  readonly laserMultiplier: number;
  /** Кулдаун Q-способности, мс */
  readonly abilityCooldown: number;
  /** Время зарядки лазера, мс */
  readonly chargeTime: number;
  readonly projectileSpeed: number;
}

export interface AssaultConfig {
  readonly hp: number;
  readonly maxHp: number;
  readonly speed: number;
  readonly damage: number;
  /** Дистанция рывка (Q-способность), пикс */
  readonly dashDistance: number;
  /** Кулдаун Q-способности, мс */
  readonly abilityCooldown: number;
  readonly projectileSpeed: number;
}

export interface ClassConfigMap {
  readonly sniper: SniperConfig;
  readonly tank: TankConfig;
  readonly assault: AssaultConfig;
}

// ---------------------------------------------------------------------------
// Радиус хитбокса игрока (круговая коллизия)
// Используется в PhysicsEngine
// ---------------------------------------------------------------------------

export const PLAYER_RADIUS = 16;

// ---------------------------------------------------------------------------
// CLASS_CONFIG — числовые значения из Design SVC-2 § 9
// ---------------------------------------------------------------------------

export const CLASS_CONFIG: ClassConfigMap = {
  sniper: {
    hp: 100,
    maxHp: 100,
    speed: 4,
    damage: 10,
    abilityDamage: 20,
    abilityCooldown: 5000,
    projectileSpeed: 56,
  },
  tank: {
    hp: 200,
    maxHp: 200,
    speed: 3,
    damage: 10,
    laserMultiplier: 3,
    abilityCooldown: 5000,
    chargeTime: 1000,
    projectileSpeed: 16,
  },
  assault: {
    hp: 100,
    maxHp: 100,
    speed: 4.8,
    damage: 10,
    dashDistance: 150,
    abilityCooldown: 3000,
    projectileSpeed: 16,
  },
} as const;
