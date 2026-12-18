import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ErrorInfo,
  type ReactNode,
} from "react";
import {
  createForecast,
  DEFAULT_CONTROLS,
  formatTime,
  getSystemStatus,
  SimulatedTelemetrySource,
  SENSOR_LABELS,
  TwinSimulator,
  type TwinTelemetrySource,
  type SensorId,
  type SensorReading,
  type TwinControls,
  type TwinSnapshot,
} from "./twinModel";
import "./synthesis.css";

const DigitalTwinScene = lazy(() => import("./DigitalTwinScene"));

const HISTORY_LIMIT = 90;
const PORTFOLIO_URL = "https://dperry713.github.io/resume/";

type ActivityEvent = {
  id: number;
  time: number;
  title: string;
  detail: string;
  kind: "system" | "control" | "warning";
};

const sensorOrder: SensorId[] = ["flow", "pressure", "vibration", "temperature"];

function SceneFallback() {
  return (
    <div className="twin-static-model" role="img" aria-label="Illustration of the virtual pump and cooling loop">
      <div className="static-pipe static-pipe-vertical" />
      <div className="static-pipe static-pipe-horizontal" />
      <div className="static-motor"><span /></div>
      <div className="static-pump"><span /></div>
      <i className="static-sensor static-sensor-flow" />
      <i className="static-sensor static-sensor-pressure" />
      <i className="static-sensor static-sensor-temp" />
      <span className="static-label label-flow">FLOW</span>
      <span className="static-label label-pressure">PRESSURE</span>
      <span className="static-label label-temp">TEMP</span>
    </div>
  );
}

class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, _info: ErrorInfo) {
    console.warn("The digital-twin 3D model could not start; showing the static equipment diagram.", error);
  }

  render() {
    return this.state.failed ? <SceneFallback /> : this.props.children;
  }
}

function SensorIcon({ id }: { id: SensorId }) {
  if (id === "flow") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7" /></svg>;
  }
  if (id === "pressure") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17a8 8 0 1 1 16 0M12 13l4-4M7 17h10" /><circle cx="12" cy="13" r="1" /></svg>;
  }
  if (id === "vibration") {
    return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h3l2-6 4 12 3-9 2 3h4" /></svg>;
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a5 5 0 1 0 4 0Z" /><path d="M12 12v6" /></svg>;
}

function chartPath(values: number[], width: number, height: number, min: number, max: number) {
  const range = Math.max(max - min, 0.001);
  return values
    .map((value, index) => {
      const x = values.length < 2 ? width / 2 : (index / (values.length - 1)) * width;
      const y = height - ((value - min) / range) * height;
      return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(" ");
}

function SensorTrend({
  sensor,
  history,
  selectedSequence,
}: {
  sensor: SensorReading;
  history: TwinSnapshot[];
  selectedSequence: number | null;
}) {
  const values = history.map((snapshot) => snapshot.sensors[sensor.id].value);
  const min = Math.min(...values, sensor.id === "flow" ? 40 : sensor.id === "pressure" ? 0.8 : 0);
  const max = Math.max(...values, sensor.id === "flow" ? 100 : sensor.id === "pressure" ? 3 : 55);
  const path = chartPath(values, 720, 168, min, max);
  const selectedIndex = selectedSequence === null
    ? history.length - 1
    : history.findIndex((snapshot) => snapshot.sequence === selectedSequence);
  const selectedValue = selectedIndex >= 0 ? values[selectedIndex] : values[values.length - 1];
  const selectedX = values.length < 2 ? 360 : (Math.max(0, selectedIndex) / (values.length - 1)) * 720;
  const selectedY = 168 - ((selectedValue - min) / Math.max(max - min, 0.001)) * 168;

  return (
    <div className={`trend-chart trend-chart-${sensor.id}`}>
      <div className="chart-y-labels" aria-hidden="true">
        <span>{max.toFixed(sensor.id === "pressure" || sensor.id === "vibration" ? 1 : 0)}</span>
        <span>{min.toFixed(sensor.id === "pressure" || sensor.id === "vibration" ? 1 : 0)}</span>
      </div>
      <svg
        viewBox="0 0 720 168"
        preserveAspectRatio="none"
        role="img"
        aria-label={`${sensor.label} trend over the last ${Math.max(1, history.length - 1)} recorded samples`}
      >
        <defs>
          <linearGradient id="trend-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity=".22" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="chart-grid-line" d="M0 1H720M0 84H720M0 167H720" />
        <path className="chart-area" d={`${path} L720 168 L0 168 Z`} />
        <path className="chart-line" d={path} />
        {selectedIndex >= 0 && <circle className="chart-current-point" cx={selectedX} cy={selectedY} r="5" />}
      </svg>
      <div className="chart-x-labels" aria-hidden="true">
        <span>{formatTime(history[0]?.recordedAt ?? Date.now(), false)}</span>
        <span>{selectedSequence === null ? "LIVE" : formatTime(history[selectedIndex]?.recordedAt ?? Date.now(), false)}</span>
        <span>{formatTime(history.at(-1)?.recordedAt ?? Date.now(), false)}</span>
      </div>
    </div>
  );
}

function ForecastChart({ values }: { values: number[] }) {
  const min = Math.min(...values) - 4;
  const max = Math.max(...values) + 4;
  const path = chartPath(values, 360, 104, min, max);
  return (
    <svg
      className="forecast-chart"
      viewBox="0 0 360 104"
      preserveAspectRatio="none"
      role="img"
      aria-label={`Projected flow rate over the next hour, from ${values[0].toFixed(1)} to ${values.at(-1)?.toFixed(1)} cubic meters per hour`}
    >
      <path className="chart-grid-line" d="M0 1H360M0 52H360M0 103H360" />
      <path className="forecast-area" d={`${path} L360 104 L0 104 Z`} />
      <path className="forecast-line" d={path} />
    </svg>
  );
}

function App() {
  const simulatorRef = useRef<TwinSimulator | null>(null);
  if (!simulatorRef.current) simulatorRef.current = new TwinSimulator();
  const simulator = simulatorRef.current;
  const telemetrySourceRef = useRef<TwinTelemetrySource | null>(null);
  if (!telemetrySourceRef.current) {
    telemetrySourceRef.current = new SimulatedTelemetrySource(simulator);
  }
  const telemetrySource = telemetrySourceRef.current;
  const initialSnapshotRef = useRef<TwinSnapshot | null>(null);
  if (!initialSnapshotRef.current) initialSnapshotRef.current = simulator.sample(DEFAULT_CONTROLS);
  const initialSnapshot = initialSnapshotRef.current;
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [history, setHistory] = useState([initialSnapshot]);
  const [controls, setControls] = useState<TwinControls>(DEFAULT_CONTROLS);
  const [selectedSequence, setSelectedSequence] = useState<number | null>(null);
  const [selectedSensor, setSelectedSensor] = useState<SensorId>("flow");
  const [playing, setPlaying] = useState(false);
  const [streamPaused, setStreamPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() =>
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  const [events, setEvents] = useState<ActivityEvent[]>([
    {
      id: 1,
      time: initialSnapshot.recordedAt,
      title: "Simulation session started",
      detail: "Virtual asset · P-101",
      kind: "system",
    },
  ]);
  const historyRef = useRef(history);
  const selectedSequenceRef = useRef<number | null>(null);
  const playbackTargetRef = useRef<number | null>(null);
  const controlsRef = useRef(controls);
  const streamPausedRef = useRef(false);
  const previousStatusRef = useRef(getSystemStatus(initialSnapshot));
  const eventIdRef = useRef(2);
  const lastLoggedControlsRef = useRef(DEFAULT_CONTROLS);

  useEffect(() => {
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!preference) return;
    const updatePreference = (event: MediaQueryListEvent) => setReducedMotion(event.matches);
    preference.addEventListener?.("change", updatePreference);
    return () => preference.removeEventListener?.("change", updatePreference);
  }, []);

  const addEvent = useCallback((event: Omit<ActivityEvent, "id">) => {
    setEvents((current) => [{ ...event, id: eventIdRef.current++ }, ...current].slice(0, 5));
  }, []);

  const selectSequence = (sequence: number | null) => {
    selectedSequenceRef.current = sequence;
    setSelectedSequence(sequence);
  };

  useEffect(() => {
    return telemetrySource.connect(
      () => controlsRef.current,
      (event) => {
        if (streamPausedRef.current) return;
        const next = event.snapshot;
        setSnapshot(next);
        setHistory((current) => {
          const updated = [...current, next].slice(-HISTORY_LIMIT);
          historyRef.current = updated;
          return updated;
        });
        const status = getSystemStatus(next);
        if (status !== previousStatusRef.current) {
          previousStatusRef.current = status;
          if (status === "warning") {
            const warning = Object.values(next.sensors).find((sensor) => sensor.status === "warning");
            addEvent({
              time: next.recordedAt,
              title: "Operating threshold exceeded",
              detail: warning ? `${warning.label}: ${warning.value} ${warning.unit}` : "Check the sensor panel",
              kind: "warning",
            });
          } else {
            addEvent({
              time: next.recordedAt,
              title: "System returned to normal",
              detail: "All sensors within limits",
              kind: "system",
            });
          }
        }
      },
    );
  }, [addEvent, telemetrySource]);

  useEffect(() => {
    const previous = lastLoggedControlsRef.current;
    if (previous.pumpSpeed === controls.pumpSpeed && previous.valvePosition === controls.valvePosition) return;
    const timer = window.setTimeout(() => {
      const current = controlsRef.current;
      lastLoggedControlsRef.current = current;
      addEvent({
        time: Date.now(),
        title: "Operating setpoint updated",
        detail: `Pump ${current.pumpSpeed.toLocaleString()} rpm · valve ${current.valvePosition}%`,
        kind: "control",
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [addEvent, controls]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const currentHistory = historyRef.current;
      const currentSequence = selectedSequenceRef.current;
      const currentIndex = currentSequence === null
        ? currentHistory.length - 1
        : currentHistory.findIndex((item) => item.sequence === currentSequence);
      const next = currentHistory[currentIndex + 1];
      const target = playbackTargetRef.current;
      if (!next || next.sequence >= (target ?? next.sequence)) {
        if (target !== null) selectSequence(target);
        setPlaying(false);
        return;
      }
      selectSequence(next.sequence);
    }, 500);
    return () => window.clearInterval(timer);
  }, [playing]);

  const liveIndex = history.length - 1;
  const selectedIndex = selectedSequence === null
    ? liveIndex
    : history.findIndex((item) => item.sequence === selectedSequence);
  const visibleSnapshot = selectedSequence === null
    ? snapshot
    : history[Math.max(0, selectedIndex)] ?? snapshot;
  const systemStatus = getSystemStatus(visibleSnapshot);
  const forecast = createForecast(visibleSnapshot, controls);
  const forecastFlow = forecast.map((point) => point.flow);
  const forecastDelta = forecastFlow.at(-1)! - forecastFlow[0];
  const activeWarnings = Object.values(visibleSnapshot.sensors).filter((sensor) => sensor.status === "warning");
  const playbackPosition = selectedSequence === null ? liveIndex : Math.max(0, selectedIndex);

  const updateControls = (key: keyof TwinControls, value: number) => {
    const updated = { ...controlsRef.current, [key]: value };
    controlsRef.current = updated;
    setControls(updated);
  };

  const togglePlayback = () => {
    if (playing) {
      setPlaying(false);
      return;
    }
    const currentHistory = historyRef.current;
    if (currentHistory.length < 2) return;
    const first = currentHistory[0];
    const last = currentHistory.at(-1)!;
    if (selectedSequence === null || selectedSequence >= last.sequence) {
      selectSequence(first.sequence);
    }
    playbackTargetRef.current = last.sequence;
    setPlaying(true);
  };

  const toggleStream = () => {
    const paused = !streamPausedRef.current;
    streamPausedRef.current = paused;
    setStreamPaused(paused);
    addEvent({
      time: Date.now(),
      title: paused ? "Telemetry stream paused" : "Telemetry stream resumed",
      detail: paused ? "Incoming samples are not displayed" : "Synthetic readings resumed",
      kind: "system",
    });
  };

  return (
    <main className="synthesis-app">
      <header className="twin-topbar">
        <a className="twin-brand" href={PORTFOLIO_URL} aria-label="Synthesis digital twin, return to portfolio">
          <span className="twin-brand-mark" aria-hidden="true"><i /><i /><i /></span>
          <span><strong>SYNTHESIS</strong><small>REAL-TIME DIGITAL TWIN</small></span>
        </a>
        <div className="topbar-center">
          <span className={`connection-indicator${streamPaused ? " is-paused" : ""}`} />
          <span>{streamPaused ? "STREAM PAUSED" : "SIMULATION STREAM"}</span>
          <span className="demo-badge">SIMULATED DATA</span>
        </div>
        <a className="portfolio-link" href={PORTFOLIO_URL}>
          <span>Portfolio</span>
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 12 12 4M5 4h7v7" /></svg>
        </a>
      </header>

      <div className="twin-layout">
        <aside className="asset-sidebar" aria-label="Digital twin navigation">
          <div className="sidebar-label">WORKSPACE</div>
          <button className="workspace-switcher" type="button" aria-label="Current workspace: North plant">
            <span className="workspace-avatar">NP</span>
            <span><strong>North plant</strong><small>Demo environment</small></span>
            <span className="switcher-chevron" aria-hidden="true">⌄</span>
          </button>
          <div className="sidebar-label asset-label">ASSETS <span>01</span></div>
          <button className="asset-select is-active" type="button" aria-current="true">
            <span className="asset-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24"><path d="M4 18h16M6 18v-5l3-3 3 3 3-6 3 6v5M9 10V6h6v4" /></svg>
            </span>
            <span className="asset-name"><strong>Cooling loop</strong><small>P-101 · Centrifugal pump</small></span>
            <span className={`asset-status status-${systemStatus}`} />
          </button>
          <div className="sidebar-rule" />
          <div className="sidebar-label">MONITORING</div>
          <a className="sidebar-link is-active" href="#overview"><span>◫</span> Overview</a>
          <a className="sidebar-link" href="#telemetry"><span>⌁</span> Telemetry</a>
          <a className="sidebar-link" href="#forecast"><span>⌗</span> Forecast</a>
          <div className="sidebar-bottom">
            <div className="data-source-card">
              <span className="source-icon" aria-hidden="true">↗</span>
              <div><small>DATA SOURCE</small><strong>Local simulator</strong></div>
              <span className="source-dot" />
              <p>This session uses generated telemetry. No physical asset is connected.</p>
            </div>
            <a className="sidebar-help" href="#about"><span>i</span> About this model</a>
          </div>
        </aside>

        <section className="twin-workspace" id="overview" aria-labelledby="asset-title">
          <div className="workspace-heading">
            <div className="breadcrumb"><span>North plant</span><i>/</i><span>Assets</span><i>/</i><strong>Cooling loop</strong></div>
            <div className="asset-heading">
              <div>
                <p className="eyebrow">ASSET / P-101</p>
                <h1 id="asset-title">Cooling loop</h1>
              </div>
              <div className={`system-state state-${systemStatus}`}>
                <i />
                <span>{systemStatus === "normal" ? "Within operating range" : "Attention required"}</span>
              </div>
              <div className="updated-at"><span>LAST UPDATE</span><strong>{formatTime(visibleSnapshot.recordedAt)}</strong></div>
            </div>
          </div>

          <div className="sensor-grid" aria-label="Current sensor readings">
            {sensorOrder.map((id) => {
              const sensor = visibleSnapshot.sensors[id];
              return (
                <button
                  type="button"
                  key={id}
                  className={`sensor-card${selectedSensor === id ? " is-selected" : ""}${sensor.status === "warning" ? " has-warning" : ""}`}
                  onClick={() => setSelectedSensor(id)}
                  aria-pressed={selectedSensor === id}
                  aria-label={`${sensor.label}: ${sensor.value} ${sensor.unit}${sensor.status === "warning" ? ", warning" : ""}. Show trend.`}
                >
                  <span className={`sensor-icon icon-${id}`}><SensorIcon id={id} /></span>
                  <span className="sensor-label">{sensor.label}</span>
                  <span className="sensor-value">{sensor.value.toFixed(id === "pressure" || id === "vibration" ? 2 : 1)}<small>{sensor.unit}</small></span>
                  <span className={`sensor-state${sensor.status === "warning" ? " warning" : ""}`}>
                    <i />{sensor.status === "warning" ? "Alert" : "Normal"}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="twin-content-grid">
            <section className="panel model-panel" aria-labelledby="model-title">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">LIVE ASSET MODEL</p>
                  <h2 id="model-title">Pump &amp; cooling loop</h2>
                </div>
                <div className="model-actions">
                  <span className="model-chip"><i /> 3D MODEL</span>
                  <span className="model-chip">{visibleSnapshot.controls.pumpSpeed.toLocaleString()} RPM</span>
                </div>
              </div>
              <div className="model-stage" role="group" aria-label="Interactive 3D model. Select the equipment to focus its sensor. Drag to rotate and scroll to zoom.">
                <SceneErrorBoundary>
                  <Suspense fallback={<SceneFallback />}>
                    <DigitalTwinScene
                      selectedSensor={selectedSensor}
                      onSelectSensor={setSelectedSensor}
                      reducedMotion={reducedMotion}
                    />
                  </Suspense>
                </SceneErrorBoundary>
                <span className="model-coordinate coordinate-one">ASSET P-101 <i>·</i> NORTH PLANT</span>
                <span className="model-coordinate coordinate-two">SIMULATION VIEW <i>·</i> NOT TO SCALE</span>
                <div className="model-scale"><i /><i /><i /><span>Y</span></div>
              </div>
              <div className="model-footer">
                <div className="model-legend">
                  {sensorOrder.map((id) => (
                    <button
                      type="button"
                      key={id}
                      className={selectedSensor === id ? "is-focused" : ""}
                      onClick={() => setSelectedSensor(id)}
                    >
                      <i className={`legend-dot dot-${id}`} />{id === "flow" ? "Flow" : id === "pressure" ? "Pressure" : id === "vibration" ? "Vibration" : "Temperature"}
                    </button>
                  ))}
                </div>
                <span className="model-hint">Drag to orbit <i>·</i> scroll to zoom</span>
              </div>
            </section>

            <section className="panel events-panel" aria-labelledby="events-title">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">EVENT STREAM</p>
                  <h2 id="events-title">Recent activity</h2>
                </div>
                <button className="icon-button" type="button" onClick={toggleStream} aria-label={streamPaused ? "Resume simulated telemetry stream" : "Pause simulated telemetry stream"} title={streamPaused ? "Resume stream" : "Pause stream"}>
                  {streamPaused ? "▶" : "Ⅱ"}
                </button>
              </div>
              {activeWarnings.length > 0 && (
                <div className="active-alert">
                  <span className="alert-icon">!</span>
                  <div><strong>{activeWarnings.length} active alert{activeWarnings.length > 1 ? "s" : ""}</strong><span>{activeWarnings[0].warning}</span></div>
                </div>
              )}
              <ol className="event-list" aria-live="polite">
                {events.map((event) => (
                  <li className={`event-item event-${event.kind}`} key={event.id}>
                    <span className="event-marker" />
                    <div className="event-copy"><strong>{event.title}</strong><span>{event.detail}</span></div>
                    <time dateTime={new Date(event.time).toISOString()}>{formatTime(event.time)}</time>
                  </li>
                ))}
              </ol>
              <div className="event-footnote"><span className="live-pulse" /> Events are generated by this local simulation</div>
            </section>
          </div>

          <div className="analysis-grid">
            <section className="panel telemetry-panel" id="telemetry" aria-labelledby="telemetry-title">
              <div className="panel-heading trend-heading">
                <div>
                  <p className="eyebrow">TELEMETRY HISTORY</p>
                  <h2 id="telemetry-title">{SENSOR_LABELS[selectedSensor]} <span>· last 90 samples</span></h2>
                </div>
                <button className="period-chip" type="button" onClick={toggleStream} aria-pressed={streamPaused}>
                  <span className={streamPaused ? "paused-pulse" : "live-pulse"} />{streamPaused ? "PAUSED" : "LIVE"}
                </button>
              </div>
              <SensorTrend sensor={visibleSnapshot.sensors[selectedSensor]} history={history} selectedSequence={selectedSequence} />
              <div className="history-controls">
                <button className="playback-button" type="button" onClick={togglePlayback} disabled={history.length < 2} aria-label={playing ? "Pause historical playback" : "Play historical telemetry"}>
                  {playing ? "Ⅱ" : "▶"}
                </button>
                <span className="history-start">{formatTime(history[0].recordedAt, false)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0, history.length - 1)}
                  value={playbackPosition}
                  aria-label="Historical telemetry position"
                  onChange={(event) => {
                    setPlaying(false);
                    const index = Number(event.currentTarget.value);
                    selectSequence(index === liveIndex ? null : history[index].sequence);
                  }}
                />
                <span className="history-end">{selectedSequence === null ? "LIVE" : formatTime(visibleSnapshot.recordedAt, false)}</span>
                <button className="live-button" type="button" onClick={() => { setPlaying(false); selectSequence(null); }} aria-current={selectedSequence === null ? "time" : undefined}>Live</button>
              </div>
            </section>

            <section className="panel forecast-panel" id="forecast" aria-labelledby="forecast-title">
              <div className="panel-heading">
                <div>
                  <p className="eyebrow">PREDICTIVE SIMULATION</p>
                  <h2 id="forecast-title">Operating forecast</h2>
                </div>
                <span className="forecast-horizon">+60 MIN</span>
              </div>
              <div className="forecast-summary">
                <div><span>PROJECTED FLOW</span><strong>{forecastFlow.at(-1)?.toFixed(1)} <small>m³/h</small></strong></div>
                <span className={`forecast-change${forecastDelta < 0 ? " is-negative" : ""}`}>{forecastDelta >= 0 ? "+" : ""}{forecastDelta.toFixed(1)} m³/h</span>
              </div>
              <ForecastChart values={forecastFlow} />
              <div className="forecast-axis"><span>NOW</span><span>+30 MIN</span><span>+60 MIN</span></div>
              <p className="forecast-note">Physics-inspired estimate from current setpoints. Not an operational prediction.</p>
            </section>
          </div>

          <section className="panel controls-panel" aria-labelledby="controls-title">
            <div className="panel-heading">
              <div>
                <p className="eyebrow">SCENARIO CONTROLS</p>
                <h2 id="controls-title">Explore operating conditions</h2>
              </div>
              <span className="controls-caption">Changes update the simulated twin and forecast</span>
            </div>
            <div className="control-grid">
              <label className="range-control">
                <span className="range-heading"><span>Pump speed</span><strong>{controls.pumpSpeed.toLocaleString()} <small>rpm</small></strong></span>
                <input
                  type="range"
                  min={600}
                  max={1800}
                  step={20}
                  value={controls.pumpSpeed}
                  onChange={(event) => updateControls("pumpSpeed", Number(event.currentTarget.value))}
                  aria-label="Pump speed setpoint"
                />
                <span className="range-bounds"><span>600 rpm</span><span>1,800 rpm</span></span>
              </label>
              <label className="range-control">
                <span className="range-heading"><span>Valve position</span><strong>{controls.valvePosition}<small>% open</small></strong></span>
                <input
                  type="range"
                  min={30}
                  max={100}
                  step={1}
                  value={controls.valvePosition}
                  onChange={(event) => updateControls("valvePosition", Number(event.currentTarget.value))}
                  aria-label="Valve opening setpoint"
                />
                <span className="range-bounds"><span>30% closed</span><span>100% open</span></span>
              </label>
              <button
                className="reset-button"
                type="button"
                onClick={() => {
                  controlsRef.current = DEFAULT_CONTROLS;
                  setControls(DEFAULT_CONTROLS);
                }}
                disabled={controls.pumpSpeed === DEFAULT_CONTROLS.pumpSpeed && controls.valvePosition === DEFAULT_CONTROLS.valvePosition}
              >
                Reset scenario
              </button>
            </div>
          </section>

          <footer className="twin-footer" id="about">
            <span>SYNTHESIS <i>·</i> DIGITAL TWIN PROTOTYPE</span>
            <span>All readings and events are simulated; this page is not connected to physical equipment.</span>
            <a href={PORTFOLIO_URL}>Return to portfolio <span aria-hidden="true">↗</span></a>
          </footer>
        </section>
      </div>
    </main>
  );
}

export default App;
