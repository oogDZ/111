// TickLoop — game tick at 20 tps (50ms interval)
// Full implementation: TASK-20

const TICK_INTERVAL_MS = 50;

export class TickLoop {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private tickCount = 0;
  private lastTickAt: number = Date.now();

  start(): void {
    if (this.intervalId !== null) {
      return;
    }
    this.lastTickAt = Date.now();
    this.intervalId = setInterval(() => {
      this.tick();
    }, TICK_INTERVAL_MS);
  }

  stop(): void {
    if (this.intervalId !== null) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  getTickCount(): number {
    return this.tickCount;
  }

  getLastTickAt(): number {
    return this.lastTickAt;
  }

  private tick(): void {
    this.lastTickAt = Date.now();
    this.tickCount += 1;
    // TODO TASK-20: integrate GameState + PhysicsEngine + broadcast
  }
}
