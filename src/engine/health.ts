// Turns a tick outcome into the health signal the CLI publishes (heartbeat file for the container
// healthcheck, ping for the external dead man's switch). A tick that ran but could not reconcile,
// read the balance or record its state is NOT healthy: the old CLI treated every tick that did not
// throw as healthy, so an engine unable to manage its orders still looked fine.
import type { TickResult } from "./engine.js";

/** `healthy` here means READY to keep trading (status healthy or degraded). */
export interface HealthVerdict { healthy: boolean; status: string; problems: string[] }

/** `void` = an engine without a tick result (weights engine): ready if it did not throw. */
export function assessTick(result: TickResult | void | { healthy: boolean; problems: string[]; ready?: boolean; status?: string }): HealthVerdict {
  if (!result) return { healthy: true, status: "healthy", problems: [] };
  const ready = "ready" in result && result.ready !== undefined ? result.ready : result.healthy;
  return { healthy: ready, status: ("status" in result && result.status) || (ready ? "healthy" : "unhealthy"), problems: result.problems };
}

/** Counts consecutive bad ticks and says when to alert: once at `alertAfter`, once on recovery. */
export class HealthTracker {
  private bad = 0;
  constructor(private readonly alertAfter = 5) {}
  record(v: HealthVerdict): { alert: "unhealthy" | "recovered" | null; consecutive: number } {
    if (v.healthy) {
      const recovered = this.bad >= this.alertAfter;
      this.bad = 0;
      return { alert: recovered ? "recovered" : null, consecutive: 0 };
    }
    this.bad++;
    return { alert: this.bad === this.alertAfter ? "unhealthy" : null, consecutive: this.bad };
  }
}
