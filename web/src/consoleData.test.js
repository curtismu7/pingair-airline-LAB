import { describe, expect, test } from "vitest";
import { consoleGraphOf, prepareConsoleRun } from "./consoleData";
import DELEGATION from "../../server/diagrams/delegation-chain.json";
import { boxPassport } from "./diagram-kit/diagramKit.js";
import { graphWithRunHops } from "./agent-run/TopologyView.jsx";
import { DIAGRAM, denyBody, liveBody, mockInRealBody, realBody, runBody } from "./testFixtures";

describe("Console named graph preparation", () => {
  test("the existing named diagram supplies neutral actors and paths, not fixed desktop coordinates", () => {
    const diagram = structuredClone(DIAGRAM);
    diagram.diagram.nodes[0].sub = "Passenger-side browser";
    diagram.diagram.edges = [{ source: "browser", target: "idp", label: "Only actual runs reveal this path" }];
    expect(consoleGraphOf(diagram)).toEqual({
      nodes: diagram.diagram.nodes.map(({ id, label }, index) => ({ id: { gw: "gateway", az: "authorize" }[id] || id, label, sub: index === 0 ? "Passenger-side browser" : undefined })),
      edges: [{ source: "browser", target: "idp" }],
    });
  });

  test("the actual diagram aliases gateway and approval, then every run route and actor has a valid endpoint", () => {
    const permit = runBody("MA1", {
      hops: [
        { n: 1, from: "browser", to: "bff", kind: "prompt", verdict: "ok", title: "Prompt" },
        { n: 2, from: "bff", to: "agent", kind: "agent-receive", verdict: "ok", title: "Receive" },
        { n: 3, from: "agent", to: "gateway", kind: "tools-list", verdict: "ok", title: "Discover" },
        { n: 4, from: "agent", to: "llm", kind: "llm-plan", verdict: "ok", title: "Plan" },
        { n: 5, from: "bff", to: "authorize", kind: "authorize-decision", verdict: "ok", title: "Authorize" },
        { n: 6, from: "gateway", to: "mcp", kind: "tool-dispatched", verdict: "ok", title: "Tool" },
        { n: 7, from: "mcp", to: "api", kind: "api-call", verdict: "ok", title: "API" },
        { n: 8, from: "agent", to: "browser", kind: "agent-reply", verdict: "ok", title: "Reply" },
      ],
    });
    const held = runBody("MA6", {
      hops: [
        { n: 1, from: "bff", to: "authorize", kind: "authorize-decision", verdict: "obligation", title: "Approval required" },
        { n: 2, from: "authorize", to: "hitl", kind: "step-up", verdict: "held", title: "Wait for approval" },
        { n: 3, from: "gateway", to: "mcp", kind: "tool-held", verdict: "held", title: "Held" },
      ],
    });
    for (const result of [permit, denyBody("MA3"), held, realBody("MA2")]) {
      const hops = result.run.hops;
      const graph = consoleGraphOf({ diagram: DELEGATION }, hops);
      const ids = new Set(graph.nodes.map(({ id }) => id));
      expect(ids.has("gw") || ids.has("az")).toBe(false);
      expect(ids).toContain("gateway");
      expect(ids).toContain("authorize");
      for (const edge of graph.edges) expect(ids.has(edge.source) && ids.has(edge.target)).toBe(true);
      for (const hop of hops.filter(({ verdict }) => verdict !== "skip")) {
        if (hop.from === hop.to) continue;
        expect(ids.has(hop.from) && ids.has(hop.to), `${result.run.mode} ${hop.kind}: ${hop.from}>${hop.to}`).toBe(true);
        expect(graph.edges.filter(({ source, target }) => source === hop.from && target === hop.to).length).toBe(hops.filter((h) => h.from === hop.from && h.to === hop.to && h.verdict !== "skip").length);
        const joined = graphWithRunHops(graph, [hop]);
        const touched = boxPassport(joined, hop.to);
        expect(touched.calls.map(({ hop: call }) => call.n), `${hop.kind} evidence can be opened at ${hop.to}`).toContain(hop.n);
      }
      const skipped = hops.filter(({ verdict }) => verdict === "skip");
      const defaultGraph = consoleGraphOf({ diagram: DELEGATION }, hops.filter(({ verdict }) => verdict !== "skip"));
      for (const hop of skipped.filter(({ from }) => !["gateway", "mcp"].includes(from))) expect(defaultGraph.edges.some(({ source, target }) => source === hop.from && target === hop.to)).toBe(false);
    }
    const repeated = realBody("MA2").run;
    const repeatedJoined = graphWithRunHops(consoleGraphOf({ diagram: DELEGATION }, repeated.hops), repeated.hops);
    expect(boxPassport(repeatedJoined, "idp").calls.filter(({ from }) => from === "bff").map(({ hop }) => hop.n)).toEqual([3, 4]);
    const deniedAt = denyBody("MA3").run.hops.filter(({ verdict }) => verdict !== "skip").find(({ verdict }) => verdict === "deny");
    expect(deniedAt.to).toBe("authorize");
    const heldHop = held.run.hops.find(({ verdict }) => ["held", "obligation"].includes(verdict) && verdict !== "skip");
    expect(["authorize", "hitl", "mcp"]).toContain(heldHop.to);
  });

  test.each([null, {}, { diagram: { nodes: null, edges: [] } }, { diagram: { nodes: [], edges: null } }])("an unavailable or malformed document supplies no graph", (diagram) => {
    expect(consoleGraphOf(diagram)).toBeNull();
  });
});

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
