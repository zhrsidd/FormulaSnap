// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import App from "./App";
import { invoke } from "@tauri-apps/api/core";

const hide = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true, invoke: vi.fn() }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => ({ hide }) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
vi.mock("./components/AppUpdates", () => ({ AppUpdates: () => null }));
vi.mock("./components/ShortcutSettings", () => ({ ShortcutSettings: () => null }));

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  HTMLElement.prototype.scrollIntoView = vi.fn();
  vi.mocked(invoke).mockImplementation(async (_, args) => ({
    mode: args && "reduceTransparency" in args && args.reduceTransparency ? "solid" : "glass",
    radius: 24,
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it.each([["junk", "regular"], ["clear", "clear"], ["regular", "regular"]])(
  "validates stored glass style %s and ignores obsolete blur", async (stored, expected) => {
    localStorage.setItem("formulasnap-background-blur", "junk");
    localStorage.setItem("formulasnap-glass-style", stored);
    render(<App />);
    fireEvent.click(screen.getByTitle("Open Settings"));
    const style = await screen.findByLabelText<HTMLSelectElement>("Glass");
    expect(style.value).toBe(expected);
    expect(document.querySelector(".panel")?.getAttribute("data-glass")).toBe(expected);
    // AppKit supplies all three window buttons outside the webview.
    expect(screen.queryByRole("button", { name: /^(Close|Minimize|Maximize)$/ })).toBeNull();
    expect(document.querySelector<HTMLElement>(".panel")?.style.getPropertyValue("--window-radius")).toBe("24px");
    fireEvent.change(style, { target: { value: "clear" } });
    expect(localStorage.getItem("formulasnap-glass-style")).toBe("clear");
    fireEvent.click(screen.getByLabelText("Reduce transparency"));
    expect(screen.queryByLabelText("Glass")).toBeNull();
    expect(document.querySelector('[data-material="solid"]')).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Reduce transparency"));
    expect((await screen.findByLabelText<HTMLSelectElement>("Glass")).value).toBe("clear");
  }
);

it("expands with Space, waits for the copy before hiding and closes Settings first", async () => {
  let resolve!: () => void;
  const writeText = vi.fn(() => new Promise<void>(done => { resolve = done; }));
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<App />);
  const search = screen.getByLabelText("Search formulas");
  expect(document.activeElement).toBe(search);
  fireEvent.change(search, { target: { value: "work done" } });
  fireEvent.keyDown(search, { code: "Space", key: " " });
  expect(screen.getByLabelText("Collapse Work Done")).toBeTruthy();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(writeText).toHaveBeenCalledOnce();
  expect(hide).not.toHaveBeenCalled();
  resolve();
  await waitFor(() => expect(hide).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByTitle("Open Settings"));
  fireEvent.keyDown(screen.getByText("Done"), { key: "Escape" });
  expect(hide).toHaveBeenCalledOnce();
  fireEvent.keyDown(screen.getByLabelText("Search formulas"), { key: "Escape" });
  expect(hide).toHaveBeenCalledTimes(2);
});

it("filters by subject and module, dismisses nested popups and restores search", async () => {
  render(<App />);
  const button = screen.getByRole("button", { name: "Filters" });
  fireEvent.click(button);
  const subject = screen.getByLabelText("Subject");
  expect(document.activeElement).toBe(subject);
  fireEvent.change(subject, { target: { value: "Maths" } });
  const module = screen.getByLabelText("Module");
  fireEvent.focus(module);
  fireEvent.keyDown(module, { key: "Escape" });
  expect(screen.getByRole("dialog")).toBeTruthy();
  fireEvent.focus(module);
  const option = screen.getByRole("option", { name: "Mechanics 1" });
  fireEvent.pointerDown(option);
  fireEvent.click(option);
  fireEvent.click(screen.getByText("Done"));
  expect(document.activeElement).toBe(screen.getByLabelText("Search formulas"));
  expect(localStorage.getItem("formulasnap-topic")).toBe("Mechanics 1");
  expect(screen.getByLabelText("Expand Newton's Second Law")).toBeTruthy();
  fireEvent.click(button);
  fireEvent.click(screen.getByText("Reset"));
  fireEvent.keyDown(screen.getByLabelText("Subject"), { key: "Escape" });
  expect(hide).not.toHaveBeenCalled();
  expect(localStorage.getItem("formulasnap-topic")).toBe("All");
  fireEvent.click(button);
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole("dialog")).toBeNull();
  await waitFor(() => expect(document.querySelector('[data-material="glass"]')).toBeTruthy());
});
