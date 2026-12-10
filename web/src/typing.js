// Owner 2026-12-10: a picked preset is typed into the prompt box the way a person would type it, then sent; Mock answers after a short
// pause so a run looks like one. Both are presentation only: Real timing is whatever Real takes, and reduced motion skips the typing.
export const MOCK_THINK_MS = 900;

// Types `text` through onText a few characters at a time (about 1.2s at most), pauses, then calls onDone. Returns a cancel function.
export function typePrompt(text, onText, onDone, { tickMs = 25, settleMs = 350, ticks = 48 } = {}) {
  const step = Math.max(1, Math.ceil(text.length / ticks));
  let typed = 0;
  let timer;
  const tick = () => {
    typed = Math.min(text.length, typed + step);
    onText(text.slice(0, typed));
    timer = setTimeout(typed < text.length ? tick : onDone, typed < text.length ? tickMs : settleMs);
  };
  timer = setTimeout(tick, tickMs);
  return () => clearTimeout(timer);
}
