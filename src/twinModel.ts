export type SensorId = "flow" | "pressure" | "vibration" | "temperature";
export type SensorStatus = "normal" | "warning";

export type SensorReading = {
  id: SensorId;
  label: string;
  value: number;
  unit: string;
  status: SensorStatus;
  warning: string;
};

export type TwinControls = {
  pumpSpeed: number;
  valvePosition: number;
};

export type TwinSnapshot = {
  sequence: number;
  recordedAt: number;
  controls: TwinControls;
  sensors: Record<SensorId, SensorReading>;
};

export type TwinTelemetryEvent = {
  type: "telemetry.snapshot";
  snapshot: TwinSnapshot;
};

export interface TwinTelemetrySource {
  connect(
    readControls: () => TwinControls,
    publish: (event: TwinTelemetryEvent) => void,
  ): () => void;
}

export type ForecastPoint = {
  timestamp: number;
  flow: number;
  temperature: number;
  vibration: number;
};

export const DEFAULT_CONTROLS: TwinControls = {
  pumpSpeed: 1180,
  valvePosition: 74,
};

export class TwinSimulator {
  private sequence = 0;
  readonly timeOrigin: number;

  constructor(startedAt = Date.now()) {
    this.timeOrigin = startedAt;
  }

  sample(controls: TwinControls, recordedAt = Date.now()) {
    return simulateSnapshot(this.sequence++, recordedAt, controls, this.timeOrigin);
  }
}

export class SimulatedTelemetrySource implements TwinTelemetrySource {
  constructor(
    private readonly simulator: TwinSimulator,
    private readonly intervalMs = 1000,
  ) {}

  connect(
    readControls: () => TwinControls,
    publish: (event: TwinTelemetryEvent) => void,
  ) {
    const timer = window.setInterval(() => {
      publish({
        type: "telemetry.snapshot",
        snapshot: this.simulator.sample(readControls()),
      });
    }, this.intervalMs);
    return () => window.clearInterval(timer);
  }
}

export const SENSOR_LABELS: Record<SensorId, string> = {
  flow: "Flow rate",
  pressure: "Discharge pressure",
  vibration: "Bearing vibration",
  temperature: "Motor temperature",
};

const sensorConfig: Record<SensorId, { unit: string; decimals: number; warning: string }> = {
  flow: { unit: "m³/h", decimals: 1, warning: "Flow below 48 m³/h" },
  pressure: { unit: "bar", decimals: 2, warning: "Pressure outside 1.0–2.8 bar" },
  vibration: { unit: "mm/s", decimals: 2, warning: "Vibration above 3.2 mm/s" },
  temperature: { unit: "°C", decimals: 1, warning: "Motor temperature above 48 °C" },
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function simulateSnapshot(
  sequence: number,
  recordedAt: number,
  controls: TwinControls,
  timeOrigin = recordedAt,
): TwinSnapshot {
  const pumpSpeed = clamp(controls.pumpSpeed, 600, 1800);
  const valvePosition = clamp(controls.valvePosition, 30, 100);
  const elapsed = Math.max(0, recordedAt - timeOrigin) / 1000;
  const speedRatio = pumpSpeed / 1800;
  const vibration =
    0.8 +
    speedRatio * 1.65 +
    Math.max(0, 65 - valvePosition) * 0.045 +
    Math.sin(elapsed * 0.19) * 0.11;
  const values: Record<SensorId, number> = {
    flow:
      38 +
      speedRatio * 52 +
      (valvePosition - 70) * 0.28 +
      Math.sin(elapsed * 0.11) * 1.2,
    pressure:
      1.15 +
      speedRatio * 1.35 -
      (100 - valvePosition) * 0.014 +
      Math.sin(elapsed * 0.13) * 0.035,
    vibration,
    temperature:
      29 +
      speedRatio * 17 +
      (100 - valvePosition) * 0.09 +
      Math.sin(elapsed * 0.04) * 0.35,
  };

  const sensors = Object.fromEntries(
    (Object.keys(values) as SensorId[]).map((id) => {
      const config = sensorConfig[id];
      const value = Number(values[id].toFixed(config.decimals));
      const warning =
        id === "flow"
          ? value < 48
          : id === "pressure"
            ? value < 1 || value > 2.8
            : id === "vibration"
              ? value > 3.2
              : value > 48;
      return [
        id,
        {
          id,
          label: SENSOR_LABELS[id],
          value,
          unit: config.unit,
          status: warning ? "warning" : "normal",
          warning: config.warning,
        } satisfies SensorReading,
      ];
    }),
  ) as Record<SensorId, SensorReading>;

  return {
    sequence,
    recordedAt,
    controls: { pumpSpeed, valvePosition },
    sensors,
  };
}

export function createForecast(
  snapshot: TwinSnapshot,
  controls: TwinControls,
  pointCount = 12,
  intervalMs = 5 * 60 * 1000,
): ForecastPoint[] {
  return Array.from({ length: pointCount + 1 }, (_, index) => {
    const future = simulateSnapshot(
      snapshot.sequence + index,
      snapshot.recordedAt + index * intervalMs,
      controls,
      snapshot.recordedAt,
    );
    return {
      timestamp: future.recordedAt,
      flow: future.sensors.flow.value,
      temperature: future.sensors.temperature.value,
      vibration: future.sensors.vibration.value,
    };
  });
}

export function getSystemStatus(snapshot: TwinSnapshot): SensorStatus {
  return Object.values(snapshot.sensors).some((sensor) => sensor.status === "warning")
    ? "warning"
    : "normal";
}

export function formatTime(timestamp: number, includeSeconds = true) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    ...(includeSeconds ? { second: "2-digit" } : {}),
    hour12: false,
  }).format(timestamp);
}
