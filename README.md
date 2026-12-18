# Synthesis — Digital Twin

A browser-based digital-twin simulation for a virtual centrifugal pump and cooling loop. Explore a generated 3D asset, simulated sensor telemetry, threshold events, operating scenarios, a physics-inspired forecast, and bounded historical playback.

> **Simulation only:** this project is not connected to physical equipment. Sensor values, alerts, and forecasts are generated locally and are not suitable for operational decisions.

## Run locally

```sh
npm ci
npm run dev
```

Run the focused tests and production build with:

```sh
npm test
npm run build
```

## Architecture

- `src/twinModel.ts` defines typed sensor snapshots, a bounded simulation model, an event-based telemetry source contract, and forecast calculations.
- `src/SynthesisApp.tsx` synchronizes the live simulation, controls, alert stream, and historical playback.
- `src/DigitalTwinScene.tsx` renders generated pump and pipe geometry with Three.js / React Three Fiber.

`TwinTelemetrySource` is the integration boundary for a future real telemetry adapter. A production connection still requires an agreed sensor schema, transport, authentication, deployment, and safety requirements.

The GitHub Pages base path is configured for `/twin/`.
