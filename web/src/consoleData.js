// ConsoleViews receives the same completed run record that Details uses. Selection is the only work here:
// no hop, token, trace or refusal is derived, embellished or fabricated for the future Console panels.
// API redaction may intentionally drop all tokens on a Real refusal, so a run is not required to carry tokens.
// The run object stays reference-equal. `mode` is the mode that ran, not the workspace toggle:
// a gated Mock fallback in Real mode keeps run.mode === "mock" and its explicit realGate/source evidence.
// Run-only labels stay unset: the unchanged pinned Topology renderer supplies its actor registry.
// Keeping this preparation dependency-light also lets the existing Node server tests import it directly.

const RUN_ACTOR_IDS = { gw: "gateway", az: "authorize" }; // the diagram's abbreviations for the same run actors

export function consoleGraphOf(diagram, hops = []) {
  const graph = diagram?.diagram;
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;
  const actor = (id) => RUN_ACTOR_IDS[id] || id;
  const nodes = graph.nodes.map(({ id, label, sub }) => ({ id: actor(id), label, sub }));
  const edges = graph.edges.map(({ source, target }) => ({ source: actor(source), target: actor(target) }));
  const present = new Set(nodes.map(({ id }) => id));
  // A supplied graph fixes only the pre-run cast. Once a run exists, ITS actors and routes are
  // authoritative too: no hop points at a missing node, and no future hop is invented before then.
  for (const hop of hops) {
    if (!hop || hop.verdict === "skip") continue;
    for (const id of [hop.from, hop.to]) if (id && !present.has(id)) {
      nodes.push({ id });
      present.add(id);
    }
  }
  // One edge per actual hop keeps repeated calls on the same route in the evidence passport.
  const runEdges = hops.filter((hop) => hop && hop.from && hop.to && hop.from !== hop.to && hop.verdict !== "skip")
    .map((hop) => ({ id: `h${hop.n}`, source: hop.from, target: hop.to }));
  // x/y from the full Diagram page would defeat the Console's phone/compact layout; the kit owns placement.
  return { nodes, edges: hops.length ? runEdges : edges };
}

export function prepareConsoleRun(result) {
  const run = result?.ok && result.body?.run && typeof result.body.run === 'object' && !Array.isArray(result.body.run) ? result.body.run : null;
  if (!run || !Array.isArray(run.hops)) return { empty: true, run: null, traceId: null, traceparent: null, mode: null };
  return {
    empty: false,
    run,
    traceId: typeof run.traceId === 'string' ? run.traceId : null,
    traceparent: typeof run.traceparent === 'string' ? run.traceparent : null,
    mode: run.mode === 'mock' ? 'mock' : run.mode === 'live' ? 'real' : null,
  };
}
