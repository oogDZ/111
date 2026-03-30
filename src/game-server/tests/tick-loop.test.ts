// TC-22: Tick loop executes at 20 tps (50ms interval)
import { TickLoop } from "../src/game/TickLoop";

describe("TickLoop — TC-22", () => {
  it("performs ~20 ticks per second (±2 tolerance)", (done) => {
    const loop = new TickLoop();
    loop.start();

    setTimeout(() => {
      loop.stop();
      const ticks = loop.getTickCount();
      // In 1 second at 20 tps we expect ~20 ticks; allow ±2 for timing jitter
      expect(ticks).toBeGreaterThanOrEqual(18);
      expect(ticks).toBeLessThanOrEqual(22);
      done();
    }, 1000);
  });

  it("updates lastTickAt on each tick", (done) => {
    const loop = new TickLoop();
    const before = Date.now();
    loop.start();

    setTimeout(() => {
      loop.stop();
      expect(loop.getLastTickAt()).toBeGreaterThanOrEqual(before);
      done();
    }, 200);
  });

  it("does not start a second interval when start() called twice", (done) => {
    const loop = new TickLoop();
    loop.start();
    loop.start(); // second call — should be ignored

    setTimeout(() => {
      loop.stop();
      const ticks = loop.getTickCount();
      // If two intervals ran, ticks would be ~40 in 1s — we expect ~20
      expect(ticks).toBeLessThanOrEqual(25);
      done();
    }, 1000);
  });
});
