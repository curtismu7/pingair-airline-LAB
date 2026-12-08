import { describe, expect, test } from "vitest";
import { prepareConsoleRun } from "./consoleData";
import { liveBody, mockInRealBody, realBody, runBody } from "./testFixtures";

describe("Console run preparation", () => {
  test.each([
    ["nothing selected", null],
    ["a failed run", { ok: false, status: 403, body: { error: "refused" } }],
    ["an empty success response", { ok: true, status: 200, body: {} }],
    ["an incomplete record", { ok: true, status: 200, body: { run: { hops: null } } }],
  ])("%s is explicitly empty and manufactures no evidence", (_name, result) => {
    const prepared = prepareConsoleRun(result);
    expect(prepared.empty).toBe(true);
    expect(prepared.run).toBeNull();
    expect(prepared.traceId).toBeNull();
    expect(prepared.traceparent).toBeNull();
    expect(prepared.mode).toBeNull();
  });

  test("Mock: every Details run object and trace is the same object, not a copy or a new story", () => {
    const result = { ok: true, status: 200, body: runBody("MA1") };
    const prepared = prepareConsoleRun(result);
    const run = result.body.run;
    expect(prepared.empty).toBe(false);
    expect(prepared.run).toBe(run);
    expect(prepared.traceId).toBe(run.traceId);
    expect(prepared.traceparent).toBe(run.traceparent);
    expect(prepared.mode).toBe("mock");
    expect(prepared.run.hops).toBe(run.hops);
    expect(prepared.run.tokens).toBe(run.tokens);
    run.hops.forEach((hop, i) => {
      expect(prepared.run.hops[i]).toBe(hop);
      expect(prepared.run.hops[i].request).toBe(hop.request);
      expect(prepared.run.hops[i].response).toBe(hop.response);
    });
    run.tokens.forEach((token, i) => expect(prepared.run.tokens[i]).toBe(token));
    expect(prepared.run.hops.find((h) => h.kind === "token-exchange").traceparent).toBe(run.hops[2].traceparent);
    const refusal = runBody("MA7");
    refusal.run.hops[3].verdict = "deny";
    refusal.run.hops[3].decision = { outcome: "DENY", by: "policy" };
    expect(prepareConsoleRun({ ok: true, body: refusal }).run.hops[3].decision).toBe(refusal.run.hops[3].decision);
  });

  test("Real mode with a gated Mock run stays labelled Mock, preserving its gate reason and MOCK sources", () => {
    const response = mockInRealBody("MA4");
    const prepared = prepareConsoleRun({ ok: true, status: 200, body: response });
    expect(prepared.run).toBe(response.run);
    expect(prepared.mode).toBe("mock");
    expect(prepared.run.realGate).toBe(response.run.realGate);
    expect(prepared.run.hops.every((hop) => hop.source === "mock" && hop.label.endsWith("[MOCK]"))).toBe(true);
  });

  test("full Real: the adapter preserves its recorded hops, redaction and tokens even when the mode is live", () => {
    const response = realBody("MA2");
    const prepared = prepareConsoleRun({ ok: true, status: 200, body: response });
    expect(prepared.empty).toBe(false);
    expect(prepared.run).toBe(response.run);
    expect(prepared.mode).toBe("real");
    expect(prepared.traceId).toBe(response.run.traceId);
    expect(prepared.traceparent).toBe(response.run.traceparent);
    expect(prepared.run.hops.every((h) => h.source === "real" || h.source === "not-run")).toBe(true);
    expect(prepared.run.tokens.every((t) => t.real === true)).toBe(true);
    expect(prepared.run.hops).toBe(response.run.hops);
    expect(prepared.run.tokens).toBe(response.run.tokens);
  });

  test("identity-provider-only Real also preserves its masked token and stops at what ran", () => {
    const response = liveBody("MA1");
    const prepared = prepareConsoleRun({ ok: true, status: 200, body: response });
    expect(prepared.run).toBe(response.run);
    expect(prepared.mode).toBe("real");
    expect(prepared.run.tokens[0].raw).toContain("...");
    expect(prepared.run.notRun).toBe(response.run.notRun);
  });
});
