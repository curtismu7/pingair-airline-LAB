// ConsoleViews receives the same completed run record that Details uses. Selection is the only work here:
// no hop, token, trace or refusal is derived, embellished or fabricated for the future Console panels.
// API redaction may intentionally drop all tokens on a Real refusal, so a run is not required to carry tokens.
// The run object stays reference-equal. `mode` is the mode that ran, not the workspace toggle:
// a gated Mock fallback in Real mode keeps run.mode === "mock" and its explicit realGate/source evidence.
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
