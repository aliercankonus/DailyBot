import { describe, expect, it } from "vitest";
import { assessTick, HealthTracker } from "../src/engine/health.js";

describe("engine health signal (#5)", () => {
  it("an unhealthy tick result is not healthy even though tick() did not throw", () => {
    expect(assessTick({ healthy: false, problems: ["BTCUSDT: reconcile failed: timeout"] }).healthy).toBe(false);
    expect(assessTick({ healthy: true, problems: [] }).healthy).toBe(true);
    expect(assessTick(undefined).healthy).toBe(true); // weights engine: no result, did not throw
    // Readiness, not perfection: a degraded tick keeps trading, an unsafe one does not.
    expect(assessTick({ status: "degraded", ready: true, completed: true, healthy: false, problems: ["x"] }).healthy).toBe(true);
    expect(assessTick({ status: "database_unavailable", ready: false, completed: true, healthy: false, problems: ["x"] })).toMatchObject({ healthy: false, status: "database_unavailable" });
  });
  it("alerts once after N consecutive bad ticks and once on recovery", () => {
    const t = new HealthTracker(3);
    const bad = { healthy: false, status: "execution_unsafe", problems: ["x"] }, good = { healthy: true, status: "healthy", problems: [] };
    expect([t.record(bad).alert, t.record(bad).alert, t.record(bad).alert, t.record(bad).alert]).toEqual([null, null, "unhealthy", null]);
    expect(t.record(good).alert).toBe("recovered");
    expect(t.record(good).alert).toBeNull();
    t.record(bad);
    expect(t.record(good).alert).toBeNull(); // a short blip never alerted, so no recovery message
  });
});
