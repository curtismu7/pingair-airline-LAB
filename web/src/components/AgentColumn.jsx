import { useContext, useEffect, useRef } from "react";
import { AgentPresetContext } from "../agent-run/AgentSlot";
import { typePrompt } from "../typing";
import { outcomeState } from "../lib";
import { routeOf } from "../handoff";
import { Tag } from "./Bits";
import Turn from "./Turn";

const STATUS = { idle: ["Ready", "info"], running: ["Running", "info"], waiting: ["Waiting for you", "warn"], handoff: ["Ready to hand off", "info"], done: ["Done", "ok"], refused: ["Refused", "bad"] };

// "Banking · Fabrikam Bank": the vertical's name, then its brand when that says something more.
export const verticalHeading = (id, label) => {
  const name = String(id || "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
  return label && label.toLowerCase() !== name.toLowerCase() ? `${name} · ${label}` : name || label || "";
};
const opensApp = (p) => p.route === "Hand off";

// One prompt picker: a single collapsed select (owner 2026-11-23, replaces the always-open chip wall).
// "Runs here" prompts first, then "Opens its own app" ones in their own optgroup.
function PromptPicker({ prompts, onSay, disabled }) {
  const here = prompts.filter((p) => !opensApp(p));
  const away = prompts.filter(opensApp);
  const opt = (p) => <option key={p.uc} value={p.uc} data-testid={`wtt-opt-${p.uc}`}>{p.uc} · {p.text}</option>;
  return (
    <select
      value=""
      aria-label="Pick a prompt to run"
      data-testid="wtt-select"
      disabled={disabled}
      onChange={(e) => {
        const uc = e.target.value;
        const p = prompts.find((x) => x.uc === uc);
        if (p) onSay(p.text, "chip");
        e.target.value = "";
      }}
    >
      <option value="" disabled>Pick a prompt…</option>
      {here.length > 0 && <optgroup label="Runs here">{here.map(opt)}</optgroup>}
      {away.length > 0 && <optgroup label="Opens its own app">{away.map(opt)}</optgroup>}
    </select>
  );
}

// What to type, per vertical: always visible above the input (owner rule), as one dropdown (owner 2026-11-23).
// A stub vertical says it has no demo pack yet.
export function WhatToType({ prompts, vertical, verticalLabel, stub, onSay, disabled }) {
  const heading = verticalHeading(vertical, verticalLabel);
  return (
    <section className="wtt" aria-label={`What to type, ${heading}`} data-testid="what-to-type">
      <p className="kicker" data-testid="wtt-heading">What to type · {heading}</p>
      {stub ? <p className="muted" data-testid="wtt-stub">{heading}: no demo pack yet. Pick Banking, Healthcare or Retail to chat.</p> : prompts.length === 0 ? <p className="muted">Loading the prompts...</p> : (
        <div className="wtt__groups">
          <PromptPicker prompts={prompts} onSay={onSay} disabled={disabled} />
        </div>
      )}
    </section>
  );
}

// First open: the agent's name and four starter cards from the vertical's prompts.
function Starters({ agent, brand, prompts, onSay, stub }) {
  return (
    <div className="starters" data-testid="starters">
      <span className="avatar avatar--agent avatar--big" aria-hidden="true">AI</span>
      <h2 className="starters__title"><span className="step-num" aria-hidden="true">1</span>{agent || "The agent"} at {brand || "the demo company"}</h2>
      <p className="muted">Enter prompt and push send. Each prompt runs one use case and the evidence column draws every hop.</p>
      {!stub && (
        <ul className="starters__grid">
          {prompts.filter((p) => !opensApp(p)).slice(0, 4).map((p) => (
            <li key={p.uc}>
              <button type="button" className="starter" onClick={() => onSay(p.text, "starter")} data-testid={`starter-${p.uc}`}>
                <Tag state={outcomeState(p.expectedOutcome)}>{p.uc} · {p.expectedOutcome}</Tag>
                <b>{p.text}</b>
                <span className="muted" data-catalog="">{p.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="muted">Several-agent and in-depth use cases open their own app (marked "Opens" in the list).</p>
    </div>
  );
}

export default function AgentColumn({ agent, brand, userId, vertical, verticalLabel, stub, prompts, turns, status, onSay, onHop, onPreview, running, text, setText, step, onPreset }) {
  const endRef = useRef(null);
  // Keep the newest reply in view inside the column's own scroller (never scrollIntoView, which would also scroll the page).
  useEffect(() => {
    const box = endRef.current?.parentElement;
    const last = box?.querySelector(".turn:last-child");
    if (!box || !last || box.scrollHeight <= box.clientHeight) return;
    let top = last.offsetTop - box.offsetTop - 8;
    // A hand-off reply taller than the column: keep its card whole in view.
    const card = last.querySelector('[data-testid="handoff-card"]');
    if (card) { const b = box.getBoundingClientRect(); const bottom = card.getBoundingClientRect().bottom - b.top + box.scrollTop + 8; top = Math.max(top, bottom - box.clientHeight); }
    box.scrollTop = Math.max(0, top);
  }, [turns.length, turns[turns.length - 1]?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const [word, state] = STATUS[status] || STATUS.idle;
  // This lab draws its own composer, so it resolves the shared Console's preset request itself: the prompt is typed into the box, held, then
  // sent once (owner 2026-12-10). A click or a key while it types calls it off. Reduced motion (or no matchMedia) sends at once.
  const preset = useContext(AgentPresetContext);
  const latest = useRef({});
  latest.current = { preset, onPreset, setText };
  const sentAtOnce = useRef(null);
  useEffect(() => {
    const request = latest.current.preset;
    if (!request) return undefined;
    const send = () => { request.done(); latest.current.onPreset(request.text); };
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches !== false) {
      if (sentAtOnce.current !== request.id) { sentAtOnce.current = request.id; latest.current.setText(request.text); send(); }
      return undefined;
    }
    let cancel;
    const unlisten = () => { document.removeEventListener("pointerdown", stop, true); document.removeEventListener("keydown", stop, true); };
    const stop = () => { cancel(); unlisten(); request.cancel(); };
    cancel = typePrompt(String(request.text), (value) => latest.current.setText(value), () => { unlisten(); send(); });
    document.addEventListener("pointerdown", stop, true);
    document.addEventListener("keydown", stop, true);
    return () => { cancel(); unlisten(); };
  }, [preset?.id]);
  const send = (e) => { e.preventDefault(); if (!text.trim() || running) return; onSay(text, "typed"); setText(""); };
  return (
    <section className="agentcol" aria-label="Agent" data-testid="agent-column" data-talking={turns.length ? "true" : undefined}>
      <header className="agentcol__head">
        <span className="avatar avatar--agent" aria-hidden="true">AI</span>
        <p className="agentcol__who"><b>{agent || "agent"}</b> acting for {userId || "the customer"} · {brand || verticalLabel}</p>
        <Tag state={state} testId="agent-status">{word}</Tag>
      </header>
      <div className="agentcol__scroll">
        {turns.length === 0 ? <Starters agent={agent} brand={brand} prompts={prompts} onSay={onSay} stub={stub} /> : (
          <ol className="turns" aria-label="Conversation" data-testid="turns">
            {turns.map((t) => <Turn key={t.id} turn={t} onHop={onHop} onPreview={onPreview} userId={userId} running={running} />)}
          </ol>
        )}
        <div ref={endRef} />
      </div>
      <div className="agentcol__foot">
        <WhatToType prompts={prompts} vertical={vertical} verticalLabel={verticalLabel} stub={stub} onSay={onSay} disabled={running} />
        <form className="composer" onSubmit={send}>
          <label className="sr-only" htmlFor="composer-input">Message the agent</label>
          <input id="composer-input" type="text" value={text} maxLength={400} onChange={(e) => setText(e.target.value)} placeholder={stub ? "No demo pack for this vertical yet" : "Enter prompt and push send"} autoComplete="off" data-testid="composer-input" />
          {step && <button type="button" className="secondary" aria-disabled={step.disabled ? "true" : undefined} title={step.title} onClick={() => { if (!step.disabled) step.onStep(); }} data-testid="composer-step">Step</button>}
          <button type="submit" className="primary" aria-disabled={running || !text.trim() ? "true" : undefined} data-testid="composer-send">Send</button>
        </form>
      </div>
    </section>
  );
}

export const statusOf = (turn) => {
  if (!turn) return "idle";
  if (turn.status === "running") return "running";
  if (turn.status === "nomatch") return "idle";
  const res = turn.result;
  if (res && !res.ok) return "refused";
  if (!res && turn.uc && routeOf(turn.uc).route === "Hand off") return "handoff";
  const o = res?.body?.run?.outcome;
  if (o === "STEP_UP" || o === "HITL_REQUIRED" || o === "CIBA") return "waiting";
  return res ? "done" : "idle";
};
