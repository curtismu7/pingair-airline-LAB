// PingAir pilot: shared Console first; prepared evidence, presets and the existing real controller.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { loadConfig } from "./quickConfig";
import { forgetWorkspace, workspaceId } from "./workspace";
import { FULL_INFO, INFO, mockApi, realBody, runBody } from "./testFixtures";
import { diagramCaption } from "./agent-run/TopologyView.jsx";

const seenModes = () => {
  window.sessionStorage.setItem("ma-mode-seen-mock", "1");
  window.sessionStorage.setItem("ma-mode-seen-real", "1");
};
const boot = async (state = {}, route = "/#chat") => {
  if (route !== null) window.history.replaceState(null, "", route); // explicit direct-link and Story tests pass null to preserve their startup
  vi.stubGlobal("matchMedia", (query) => ({ matches: query === "(prefers-reduced-motion: reduce)", media: query, addEventListener() {}, removeEventListener() {} }));
  const api = mockApi(state);
  vi.stubGlobal("fetch", api);
  render(<App />);
  await screen.findByTestId("shell-bar");
  return { api, user: userEvent.setup() };
};
const draft = () => screen.getByTestId("composer-input");
beforeEach(() => { window.history.replaceState(null, "", "/#chat"); sessionStorage.clear(); localStorage.clear(); forgetWorkspace(); seenModes(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// This suite opts into Console; the rest of the suite retains the original Details default.
vi.stubEnv("VITE_START_VIEW", "console");

const answer = (body) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
const refusedMock = runBody("MA3", { outcome: "DENY", expectedOutcome: "DENY", hops: [
  { n: 1, from: "browser", to: "idp", kind: "sign-in", title: "Sign-in", label: "Sign-in", verdict: "ok" },
  { n: 2, from: "bff", to: "authorize", kind: "authorize-decision", title: "Authorize decision", label: "Authorize decision", verdict: "deny" },
] });
const heldMock = runBody("MA6", { hops: [
  { n: 1, from: "browser", to: "idp", kind: "sign-in", title: "Sign-in", label: "Sign-in", verdict: "ok" },
  { n: 2, from: "bff", to: "authorize", kind: "authorize-decision", title: "Authorize decision", label: "Authorize decision", verdict: "obligation" },
  { n: 3, from: "authorize", to: "hitl", kind: "step-up", title: "Approval required", label: "Approval required", verdict: "held" },
  { n: 4, from: "gateway", to: "mcp", kind: "tool-held", title: "Held", label: "Held", verdict: "held" },
] });

describe("PingAir ConsoleViews integration", () => {
  test("the intro says what the lab does under the title, the old how-to sentence is gone, and the API guide follows the four steps", async () => {
    await boot();
    const intro = document.querySelector(".console-intro");
    expect(intro.querySelector(".console-summary").textContent).toMatch(/PingAir Airlines runs on AI agents/);
    expect(intro.textContent).not.toMatch(/Ask the passenger agent, then inspect/);
    const order = [...intro.children].map((el) => el.className.split(" ")[0] || el.tagName.toLowerCase());
    expect(order).toEqual(["console-intro__head", "console-summary", "console-journey", "console-api-guide"]);
  });

  test("Console is the default: presets fill and auto-submit once and the empty run invents no evidence", async () => {
    const { api, user } = await boot();
    expect(draft().value).toBe("");
    expect(screen.getByTestId("console-empty-run")).toBeTruthy();
    expect(await screen.findByText("Identity provider (mock)")).toBeTruthy();
    expect(screen.getByTestId("tokens-empty")).toBeTruthy();
    await user.click(screen.getByTestId("console-prompt-MA1"));
    expect(await screen.findByTestId("console-trace-1")).toBeTruthy();
    expect(api.calls.filter((call) => call.path === "/api/run/MA1")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Show details" })).toBeTruthy();
    expect(screen.queryByTestId("story-toggle")).toBeNull();
    const runCall = api.calls.find((call) => call.path === "/api/run/MA1");
    expect(runCall.body.said).toBe("book me a seat to Denver on the next flight");
    expect(screen.getByTestId("turn-said").textContent).toBe(runCall.body.said);
    expect(draft().value).toBe(""); // commit, dispatch and clear happened once in the same controlled action
  });

  test.each([
    ["ordinary Mock", { runAnswer: (id) => answer(runBody(id)) }, "MA1", ["mcp"], ["tool-dispatched"], null],
    ["refused Mock", { runAnswer: () => answer(refusedMock) }, "MA3", ["authorize"], ["authorize-decision"], "authorize"],
    ["held Mock", { runAnswer: () => answer(heldMock) }, "MA6", ["hitl", "mcp"], ["step-up", "tool-held"], null],
    ["stubbed Real", { mode: "live", live: "allowed", full: true, signedIn: true, info: { ...INFO, ...FULL_INFO }, runAnswer: (id) => answer(realBody(id)) }, "MA2", ["page", "api"], ["token-exchange", "api-call"], null],
  ])("%s run actors and evidence passports compose with the named diagram", async (_name, state, id, actors, kinds, refused) => {
    const { user, api } = await boot(state);
    await screen.findByLabelText("Request flow");
    await waitFor(() => {
      for (const actor of ["browser", "bff", "idp", "gateway", "authorize", "mcp"]) expect(screen.getByTestId(`tp-node-${actor}`)).toBeTruthy();
    });
    await user.selectOptions(screen.getByTestId("wtt-select"), id);
    await waitFor(() => expect(api.runBodies).toHaveLength(1));
    for (const actor of ["gateway", "authorize", ...actors]) expect(await screen.findByTestId(`tp-node-${actor}`)).toBeTruthy();
    expect(screen.queryByTestId("tp-node-gw")).toBeNull();
    expect(screen.queryByTestId("tp-node-az")).toBeNull();
    const hops = api.runBodies.at(-1).run.hops.filter((hop) => hop.verdict !== "skip");
    for (const hop of hops.filter(({ kind }) => kinds.includes(kind))) {
      for (const actor of [hop.from, hop.to]) {
        fireEvent.click(screen.getByTestId(`tp-node-${actor}`).querySelector("button"));
        const passport = await screen.findByTestId(`dk-passport-${actor}`);
        expect(within(passport).getByText(diagramCaption(hop), { selector: "button" })).toBeInTheDocument();
        fireEvent.click(screen.getByTestId("dk-passport-close"));
      }
    }
    if (refused) expect(screen.getByTestId(`tp-node-${refused}`)).toHaveAttribute("data-state", "deny");
    if (id === "MA1") expect(screen.getByTestId("tp-node-authorize")).toHaveAttribute("data-state", "idle");
  });

  test("repeated calls on one actual route each stay available in the actor passport", async () => {
    const response = realBody("MA2");
    const { user } = await boot({ runAnswer: (id) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(id === "MA2" ? response : runBody(id)) }) });
    await screen.findByText("Identity provider (mock)");
    await user.click(await screen.findByTestId("console-prompt-MA2"));
    await waitFor(() => expect(screen.getByTestId("console-progress-status")).toHaveAttribute("data-state", "complete"));
    fireEvent.click(screen.getByTestId("tp-node-idp").querySelector("button"));
    const passport = await screen.findByTestId("dk-passport-idp");
    expect(within(passport).getByText("Exchange 1: act = agent", { selector: "button" })).toBeInTheDocument();
    expect(within(passport).getByText("Exchange 2: for the gateway", { selector: "button" })).toBeInTheDocument();
  });

  test("Details preserves the existing controls and navigation, and the draft / hop identity on the way back", async () => {
    const { user, view } = await (async () => {
      const api = mockApi(); vi.stubGlobal("fetch", api); const view = render(<App />);
      return { user: userEvent.setup(), view };
    })();
    await user.type(draft(), "keep this draft");
    await user.click(screen.getByRole("button", { name: "Show details" }));
    expect(screen.queryByTestId("console-view")).toBeNull();
    expect(screen.getByTestId("nav-runs")).toBeTruthy();
    expect(screen.getByTestId("qc-open")).toBeEnabled();
    expect(document.querySelector('[aria-label="Setup panel"]')).toBeTruthy();
    expect(draft().value).toBe("keep this draft");
    await user.click(screen.getByRole("button", { name: "Console view" }));
    expect(draft()).toBe(document.querySelector('[data-testid="console-view"] [data-testid="composer-input"]'));
    expect(draft().value).toBe("keep this draft");
    expect(view.container.querySelectorAll('[data-testid="composer-input"]')).toHaveLength(1);
  });

  test("entering the existing Agent Details changes the route before Console returns to Chat", async () => {
    const { user } = await boot();
    expect(window.location.hash).toBe("#chat");
    await user.click(screen.getByRole("button", { name: "Show details" }));
    expect(window.location.hash).toBe("#agent");
    expect(document.querySelector(".chatpage")).toBeNull();
    expect(document.querySelector('[aria-label="Setup panel"]')).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Console view" }));
    expect(window.location.hash).toBe("#chat");
    expect(screen.getByTestId("console-view")).toBeTruthy();
  });

  test("Console navigation enters an existing non-agent page instead of just changing its hash", async () => {
    const { user } = await boot();
    expect(window.location.hash).toBe("#chat");
    await user.click(screen.getByTestId("nav-runs"));
    expect(window.location.hash).toBe("#runs");
    expect(screen.queryByTestId("console-view")).toBeNull();
    expect(screen.getByTestId("nav-runs")).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("agent-column")).toBeNull();
    await user.click(screen.getByTestId("nav-agent"));
    await screen.findByTestId("agent-column");
    expect(window.location.hash).toBe("#agent");
    await user.click(screen.getByTestId("nav-runs"));
    expect(window.location.hash).toBe("#runs");
    expect(screen.getByTestId("nav-runs")).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("agent-column")).toBeNull();
  });

  test("returning from a non-agent page preserves its route until Agent is chosen", async () => {
    const { user } = await boot();
    await user.click(screen.getByRole("button", { name: "Show details" }));
    await user.click(screen.getByTestId("nav-runs"));
    await user.click(screen.getByRole("button", { name: "Console view" }));
    expect(screen.getByTestId("console-view")).toBeTruthy();
    expect(window.location.hash).toBe("#runs");
    await user.click(screen.getByTestId("nav-agent"));
    expect(screen.queryByTestId("console-view")).toBeNull();
    expect(window.location.hash).toBe("#agent");
    expect(screen.getByTestId("agent-column")).toBeTruthy();
  });

  test.each(["runs", "diagram", "console"])("Show details maps Console #chat to Agent after visiting #%s", async (page) => {
    const { user } = await boot();
    await user.click(screen.getByTestId(`nav-${page}`));
    await user.click(screen.getByRole("button", { name: "Console view" }));
    expect(window.location.hash).toBe(`#${page}`);
    await user.click(screen.getByRole("button", { name: "Show details" }));
    expect(window.location.hash).toBe(`#${page}`);
    await user.click(screen.getByTestId("nav-chat"));
    await user.click(screen.getByRole("button", { name: "Console view" }));
    await user.click(screen.getByRole("button", { name: "Show details" }));
    await screen.findByTestId("agent-column");
    expect(window.location.hash).toBe("#agent");
  });

  test("returning to Console from Chat overwrites that Console alias, not another explicit page", async () => {
    const { user } = await boot();
    await user.click(screen.getByRole("button", { name: "Show details" }));
    await user.click(screen.getByTestId("nav-runs"));
    await user.click(screen.getByTestId("nav-chat"));
    expect(window.location.hash).toBe("#chat");
    await user.click(screen.getByRole("button", { name: "Console view" }));
    expect(window.location.hash).toBe("#chat");
    await user.click(screen.getByRole("button", { name: "Show details" }));
    await screen.findByTestId("agent-column");
    expect(window.location.hash).toBe("#agent");
  });

  test.each(["runs", "diagram", "console"])("a fresh direct #%s link opens that Details-only page", async (page) => {
    await boot({}, `/#${page}`);
    await waitFor(() => expect(screen.getByTestId(`nav-${page}`)).toHaveAttribute("aria-current", "page"));
    expect(screen.queryByTestId("console-view")).toBeNull();
  });

  test.each(["runs", "diagram", "console"])("changing location.hash to #%s opens its Details-only page", async (page) => {
    const { user } = await boot();
    await user.click(screen.getByRole("button", { name: "Show details" }));
    await user.click(screen.getByTestId("nav-chat"));
    await user.click(screen.getByRole("button", { name: "Console view" }));
    expect(window.location.hash).toBe("#chat");
    await act(async () => { window.location.hash = `#${page}`; });
    await waitFor(() => expect(screen.queryByTestId("console-view")).toBeNull());
    expect(screen.getByTestId(`nav-${page}`)).toHaveAttribute("aria-current", "page");
  });

  test("a direct #agent hash opens Agent Details", async () => {
    await boot({}, "/#agent");
    expect(document.querySelector('[data-ca-view="details"]')).toBeTruthy();
    expect(screen.getByTestId("agent-column")).toBeTruthy();
    expect(screen.queryByTestId("console-view")).toBeNull();
    expect(screen.getByRole("button", { name: "Console view" })).toBeTruthy();
  });

  test("a direct Details link opens Agent rather than Chat", async () => {
    await boot({}, "/?details");
    expect(screen.getByTestId("nav-agent")).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("console-view")).toBeNull();
  });

  test("remembered Details opens Agent when no hash overrides it", async () => {
    window.sessionStorage.setItem("agentRun.console:/pingair-airline/", JSON.stringify("details"));
    await boot({}, null);
    expect(screen.getByTestId("nav-agent")).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("console-view")).toBeNull();
  });

  test("busy and repeated preset activation cannot double-send a deferred stubbed Real run", async () => {
    let finish;
    const api = mockApi({
      mode: "live", live: "allowed", full: true, signedIn: true,
      info: { ...INFO, ...FULL_INFO },
      runAnswer: () => new Promise((resolve) => {
        finish = () => resolve({ ok: true, status: 200, json: () => Promise.resolve(realBody("MA2")) });
      }),
    });
    vi.stubGlobal("fetch", api); render(<App />);
    const user = userEvent.setup();
    const prompt = await screen.findByTestId("console-prompt-MA2");
    await user.tripleClick(prompt);
    await user.click(prompt);
    await user.keyboard("{Enter}{Enter}");
    await waitFor(() => expect(api.calls.filter((call) => call.path === "/api/run/MA2")).toHaveLength(1));
    expect(screen.getByTestId("console-prompt-MA2").getAttribute("aria-disabled")).toBe("true");
    await act(async () => finish());
    expect(await screen.findByTestId("console-trace-1")).toBeTruthy();
    expect(api.calls.filter((call) => call.path === "/api/run/MA2")).toHaveLength(1);
    await user.click(screen.getByTestId("console-prompt-MA2"));
    await waitFor(() => expect(api.calls.filter((call) => call.path === "/api/run/MA2")).toHaveLength(2));
  });

  test("Reset synchronously clears the draft, pending turns and sign-in replay; a late sign-in dispatches nothing", async () => {
    let finishSignIn;
    const api = mockApi({
      mode: "live", live: "allowed", full: true, password: "stub-only",
      info: { ...INFO, ...FULL_INFO },
      runAnswer: () => Promise.resolve({ ok: false, status: 401, json: () => Promise.resolve({ error: "sign_in_required" }) }),
    });
    const nativeFetch = api;
    vi.stubGlobal("fetch", (url, opts) => String(url).split("?")[0] === "/api/signin" && opts?.method === "POST"
      ? new Promise((resolve) => { finishSignIn = () => resolve({ ok: true, status: 200, json: () => Promise.resolve({ signedIn: true, user: { name: "Stub user" } }) }); })
      : nativeFetch(url, opts));
    render(<App />);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("console-prompt-MA1"));
    await screen.findByTestId("signin-dialog");
    await user.type(screen.getByTestId("signin-password"), "stub-only");
    await user.click(screen.getByTestId("signin-submit"));
    await waitFor(() => expect(finishSignIn).toBeTypeOf("function"));
    await user.click(screen.getByTestId("reset"));
    expect(screen.queryByTestId("signin-dialog")).toBeNull();
    expect(screen.queryByTestId("turns")).toBeNull();
    await act(async () => finishSignIn());
    expect(api.calls.filter((call) => call.path === "/api/run/MA1")).toHaveLength(1);
    expect(screen.queryByTestId("signin-dialog")).toBeNull();
  });

  test("Reset clears a preset draft; a reset completion cannot wipe a newer run", async () => {
    let finishReset;
    const api = mockApi();
    vi.stubGlobal("fetch", (url, opts) => String(url).split("?")[0] === "/api/reset"
      ? new Promise((resolve) => { finishReset = () => resolve({ ok: true, status: 200, json: () => Promise.resolve({ reset: "ok" }) }); })
      : api(url, opts));
    render(<App />);
    const user = userEvent.setup();
    await screen.findByTestId("console-prompt-MA1");
    await user.type(draft(), "unfinished preset");
    await user.click(screen.getByTestId("reset"));
    expect(draft().value).toBe("");
    await waitFor(() => expect(finishReset).toBeTypeOf("function"));
    await user.click(screen.getByTestId("console-prompt-MA2"));
    expect(await screen.findByTestId("console-trace-1")).toBeTruthy();
    const turn = screen.getByTestId("turn-said").textContent;
    await act(async () => finishReset());
    expect(screen.getByTestId("turn-said").textContent).toBe(turn);
    expect(screen.getByTestId("console-trace-1")).toBeTruthy();
    expect(api.calls.filter((call) => call.path === "/api/run/MA2")).toHaveLength(1);
  });

  test("a failed typed send restores its draft without resending it", async () => {
    const { api, user } = await boot({ runAnswer: () => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ detail: "Stub failure" }) }) });
    const said = "book me a seat to Denver on the next flight";
    await user.type(draft(), said);
    await user.click(screen.getByTestId("composer-send"));
    await screen.findByTestId("turn-refused");
    expect(draft().value).toBe(said);
    expect(api.calls.filter((call) => call.path === "/api/run/MA1")).toHaveLength(1);
  });

  test("a deferred stubbed-Real failure releases the composer and retains the failed draft", async () => {
    let finish;
    let fail = true;
    const api = mockApi({ mode: "live", live: "allowed", full: true, signedIn: true,
      info: { ...INFO, ...FULL_INFO },
      runAnswer: (id) => fail ? new Promise((resolve) => { finish = () => { fail = false; resolve({ ok: false, status: 503, json: () => Promise.resolve({ detail: "stub unavailable" }) }); }; }) : Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(realBody(id)) }),
    });
    vi.stubGlobal("fetch", api); render(<App />);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("console-prompt-MA1"));
    expect(screen.getByTestId("console-prompt-MA1").getAttribute("aria-disabled")).toBe("true");
    await act(async () => finish());
    await screen.findByTestId("turn-refused");
    await waitFor(() => expect(draft().value).toBe("book me a seat to Denver on the next flight"));
    expect(screen.getByTestId("composer-send").getAttribute("aria-disabled")).not.toBe("true");
    await user.type(draft(), "edited");
    await waitFor(() => expect(draft().value).toBe("book me a seat to Denver on the next flightedited"));
    await user.click(screen.getByTestId("composer-send"));
    expect(await screen.findByTestId("turn-answer")).toBeTruthy();
    const retries = api.calls.filter((call) => call.path === "/api/run/MA1");
    expect(retries).toHaveLength(2);
    expect(retries[1].body.said).toBe("book me a seat to Denver on the next flightedited");
  });

  test("Back from Agent detail returns to Console and Forward restores Agent detail", async () => {
    const { user } = await boot();
    await user.type(draft(), "history keeps this draft");
    await screen.findByTestId("console-view");
    for (let cycle = 1; cycle <= 2; cycle += 1) {
      await user.click(screen.getByRole("button", { name: "Show details" }));
      await screen.findByTestId("agent-column");
      expect(window.location.hash).toBe("#agent");
      const historyLength = window.history.length;
      await act(async () => { window.history.back(); });
      await waitFor(() => expect(window.location.hash).toBe("#chat"));
      await screen.findByTestId("console-view");
      expect(draft().value).toBe("history keeps this draft");
      await act(async () => { window.history.forward(); });
      await waitFor(() => expect(window.location.hash).toBe("#agent"));
      await screen.findByTestId("agent-column");
      expect(draft().value).toBe("history keeps this draft");
      expect(window.history.length).toBe(historyLength);
      await user.click(screen.getByRole("button", { name: "Console view" }));
      await screen.findByTestId("console-view");
      expect(draft().value).toBe("history keeps this draft");
    }
  });

  test("Back from Console restores the initial Agent detail and Forward returns to Console", async () => {
    const { user } = await boot({}, "/#agent");
    expect(window.location.hash).toBe("#agent");
    await user.click(screen.getByRole("button", { name: "Console view" }));
    await screen.findByTestId("console-view");
    expect(window.location.hash).toBe("#chat");
    await act(async () => { window.history.back(); });
    await waitFor(() => expect(window.location.hash).toBe("#agent"));
    await screen.findByTestId("agent-column");
    await act(async () => { window.history.forward(); });
    await waitFor(() => expect(window.location.hash).toBe("#chat"));
    await screen.findByTestId("console-view");
    expect(document.querySelector('[data-ca-view="console"]')).toBeTruthy();
  });

  test("a failed preset restores its text and an unchanged explicit Send retries it once", async () => {
    let fail = true;
    const { api, user } = await boot({ runAnswer: (id) => fail
      ? Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({ detail: "Stub failure" }) })
      : Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(realBody(id)) }) });
    await user.click(screen.getByTestId("console-prompt-MA1"));
    await screen.findByTestId("turn-refused");
    fail = false;
    await waitFor(() => expect(draft().value).toBe("book me a seat to Denver on the next flight"));
    expect(screen.getByTestId("turn-refused")).toBeTruthy();
    await user.click(screen.getByTestId("composer-send"));
    expect(await screen.findByTestId("turn-answer")).toBeTruthy();
    const retries = api.calls.filter((call) => call.path === "/api/run/MA1");
    expect(retries).toHaveLength(2);
    expect(retries[1].body.said).toBe("book me a seat to Denver on the next flight");
  });

  test.skipIf(import.meta.env.MODE === "test")("normal-motion Step pauses and advances the same reveal without sending", { timeout: 10000 }, async () => {
    // Run this file with --mode production: the pinned hook intentionally reveals immediately in Vitest's default test mode.
    const { api, user } = await boot();
    vi.stubGlobal("matchMedia", (query) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} }));
    await user.click(screen.getByTestId("console-prompt-MA1"));
    await screen.findByTestId("console-trace-1");
    await waitFor(() => expect(screen.getByTestId("composer-step").title).toMatch(/^Pause the automatic reveal/));
    expect(screen.getByTestId("composer-step").getAttribute("aria-disabled")).not.toBe("true");
    const beforeStep = screen.getAllByTestId(/^console-trace-/).length;
    await user.click(screen.getByTestId("composer-step"));
    await waitFor(() => expect(screen.getAllByTestId(/^console-trace-/).length).toBe(beforeStep + 1));
    expect(screen.getByTestId("composer-step").title).not.toMatch(/^Pause the automatic reveal/);
    await waitFor(() => expect(api.calls.filter((call) => call.path === "/api/run/MA1")).toHaveLength(1));
  });

  test("a Privilege Console scene returns to the existing Agent detail and evidence", async () => {
    const { api, user } = await boot();
    await user.click(screen.getByTestId("nav-console"));
    await user.click(await within(await screen.findByTestId("console-agent-access-keys")).findByTestId("console-scene-MA1"));
    await screen.findByTestId("uc-panel");
    expect(window.location.hash).toBe("#agent");
    expect(screen.queryByTestId("console-view")).toBeNull();
    expect(screen.getByTestId("evidence-column")).toBeTruthy();
    await screen.findByTestId("result");
    expect(api.calls.filter((call) => call.path === "/api/run/MA1")).toHaveLength(1);
  });

  test("a deferred preset does not clear newer edits when its brain pick completes", async () => {
    let finish;
    window.localStorage.setItem(`cal.qc.${workspaceId()}`, JSON.stringify({ ...loadConfig(workspaceId()), brain: "llama", routing: "fallback" }));
    const api = mockApi();
    vi.stubGlobal("fetch", (url, opts) => String(url).split("?")[0] === "/api/brain/pick"
      ? new Promise((resolve) => { finish = () => resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, uc: "MA1" }) }); })
      : api(url, opts));
    render(<App />);
    const user = userEvent.setup();
    const prompt = await screen.findByTestId("console-prompt-MA1");
    await user.click(prompt);
    await waitFor(() => expect(finish).toBeTypeOf("function"));
    await user.type(draft(), " newer unsent edit");
    await act(async () => finish());
    await screen.findByTestId("console-trace-1");
    expect(draft().value).toBe("book me a seat to Denver on the next flight newer unsent edit");
    expect(api.calls.filter((call) => call.path === "/api/run/MA1")).toHaveLength(1);
  });

  test("New chat invalidates a deferred run and clears its draft and conversation", async () => {
    let finish;
    const api = mockApi({ runAnswer: () => new Promise((resolve) => { finish = () => resolve({ ok: true, status: 200, json: () => Promise.resolve(realBody("MA1")) }); }) });
    vi.stubGlobal("fetch", api); render(<App />);
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("console-prompt-MA1"));
    await user.click(screen.getByRole("button", { name: "Show details" }));
    await user.click(screen.getByTestId("new-chat"));
    expect(screen.queryByTestId("turns")).toBeNull();
    expect(draft().value).toBe("");
    await act(async () => finish());
    expect(screen.queryByTestId("turns")).toBeNull();
    expect(screen.queryByTestId("console-trace-1")).toBeNull();
    expect(draft().value).toBe("");
  });

  test.each(["query", "remembered"])("%s Story intentionally starts its Details walkthrough and can exit or follow Console navigation", async (kind) => {
    if (kind === "remembered") localStorage.setItem("ma.story.view", "story");
    const { user } = await boot({}, kind === "query" ? "/?story=1" : null);
    await screen.findByTestId("story-bar");
    expect(screen.queryByTestId("console-view")).toBeNull();
    expect(screen.getByTestId("story-toggle-story")).toHaveAttribute("aria-pressed", "true");
    if (kind === "query") {
      await user.click(screen.getByRole("button", { name: "Console view" }));
      await screen.findByTestId("console-view");
      expect(screen.queryByTestId("story-bar")).toBeNull();
    } else {
      await user.click(screen.getByTestId("story-exit"));
      expect(screen.queryByTestId("story-bar")).toBeNull();
      expect(screen.getByTestId("story-toggle-demo")).toHaveAttribute("aria-pressed", "true");
    }
  });

  test("enabling Story from Console selects Details; choosing Console afterward exits it", async () => {
    const { user } = await boot();
    await user.click(screen.getByRole("button", { name: "Show details" }));
    await user.click(await screen.findByTestId("story-toggle-story"));
    await screen.findByTestId("story-bar");
    expect(screen.queryByTestId("console-view")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Console view" }));
    await screen.findByTestId("console-view");
    expect(screen.queryByTestId("story-bar")).toBeNull();
  });

  test("Console/Details is the only agent placement; non-workflow routes do not show the chat", async () => {
    const { user } = await boot();
    const agent = screen.getByTestId("agent-column");
    await user.click(screen.getByRole("button", { name: "Show details" }));
    await user.click(screen.getByTestId("nav-runs"));
    expect(screen.queryByTestId("agent-column")).toBeNull();
    await user.click(screen.getByTestId("nav-agent"));
    expect(screen.getByTestId("agent-column")).toBe(agent);
  });
});
