import { describe, expect, it } from "vitest";
import {
  createForecast,
  DEFAULT_CONTROLS,
  getSystemStatus,
  SimulatedTelemetrySource,
  simulateSnapshot,
  TwinSimulator,
} from "./twinModel";
import { vi } from "vitest";

describe("digital twin model", () => {
  it("keeps nominal telemetry within the configured operating limits", () => {
    const snapshot = simulateSnapshot(1, 10_000, DEFAULT_CONTROLS, 10_000);

    expect(snapshot.sensors.flow.value).toBeGreaterThan(48);
    expect(snapshot.sensors.pressure.value).toBeGreaterThan(1);
    expect(snapshot.sensors.vibration.value).toBeLessThan(3.2);
    expect(getSystemStatus(snapshot)).toBe("normal");
  });

  it("raises a warning when a high-speed, restricted-flow scenario exceeds limits", () => {
    const snapshot = simulateSnapshot(
      2,
      10_000,
      { pumpSpeed: 1800, valvePosition: 30 },
      10_000,
    );

    expect(snapshot.sensors.vibration.status).toBe("warning");
    expect(getSystemStatus(snapshot)).toBe("warning");
  });

  it("projects the selected operating point into the future", () => {
    const snapshot = simulateSnapshot(1, 10_000, DEFAULT_CONTROLS, 10_000);
    const forecast = createForecast(snapshot, { pumpSpeed: 1800, valvePosition: 100 }, 4);

    expect(forecast).toHaveLength(5);
    expect(forecast[4].timestamp).toBe(10_000 + 4 * 5 * 60 * 1000);
    expect(forecast[4].flow).toBeGreaterThan(forecast[0].flow);
  });

  it("publishes typed telemetry events and stops after disconnect", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(10_000);
    try {
      const source = new SimulatedTelemetrySource(new TwinSimulator(10_000), 250);
      const events: Array<{ type: string; sequence: number }> = [];
      const disconnect = source.connect(
        () => DEFAULT_CONTROLS,
        (event) => events.push({ type: event.type, sequence: event.snapshot.sequence }),
      );

      await vi.advanceTimersByTimeAsync(500);
      expect(events).toEqual([
        { type: "telemetry.snapshot", sequence: 0 },
        { type: "telemetry.snapshot", sequence: 1 },
      ]);

      disconnect();
      await vi.advanceTimersByTimeAsync(500);
      expect(events).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
