import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SynthesisApp from "./SynthesisApp";

vi.mock("./DigitalTwinScene", () => ({ default: () => null }));

afterEach(cleanup);

describe("SynthesisApp", () => {
  it("explains the simulated asset and exposes accessible operating controls", () => {
    render(<SynthesisApp />);

    expect(screen.getByRole("heading", { name: "Cooling loop" })).toBeInTheDocument();
    expect(screen.getByText(/No physical asset is connected/)).toBeInTheDocument();
    expect(screen.getByRole("slider", { name: "Pump speed setpoint" })).toHaveValue("1180");
    expect(screen.getByRole("slider", { name: "Valve opening setpoint" })).toHaveValue("74");
  });

  it("updates the scenario setpoint and keeps historical controls available", () => {
    render(<SynthesisApp />);
    const pumpSpeed = screen.getByRole("slider", { name: "Pump speed setpoint" });

    fireEvent.change(pumpSpeed, { target: { value: "1800" } });

    expect(pumpSpeed).toHaveValue("1800");
    expect(screen.getByRole("slider", { name: "Historical telemetry position" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Play historical telemetry" })).toBeDisabled();
  });
});
