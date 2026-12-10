import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AgentPresetContext } from "./agent-run/AgentSlot";
import AgentColumn from "./components/AgentColumn";

const before = window.matchMedia;
beforeEach(() => { vi.useFakeTimers(); window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); });
afterEach(() => { vi.useRealTimers(); window.matchMedia = before; });

function Host({ request, onPreset }) {
  const [text, setText] = useState("");
  return <AgentPresetContext.Provider value={request}><AgentColumn agent="agent" prompts={[]} turns={[]} onSay={() => {}} text={text} setText={setText} onPreset={onPreset} /></AgentPresetContext.Provider>;
}
const request = () => ({ id: 1, text: "book me a seat", done: vi.fn(), cancel: vi.fn() });

test("a Console preset is typed into this lab's composer, held, then sent once", () => {
  const asked = vi.fn(), r = request();
  render(<Host request={r} onPreset={asked} />);
  const input = screen.getByTestId("composer-input");
  act(() => { vi.advanceTimersByTime(25); });
  expect(input).toHaveValue("b");
  act(() => { vi.advanceTimersByTime(25 * 13); });
  expect(input).toHaveValue("book me a seat");
  expect(asked).not.toHaveBeenCalled();
  act(() => { vi.advanceTimersByTime(600); });
  expect(asked).toHaveBeenCalledExactlyOnceWith("book me a seat");
  expect(r.done).toHaveBeenCalledTimes(1);
});

test("a key while it types calls the send off", () => {
  const asked = vi.fn(), r = request();
  render(<Host request={r} onPreset={asked} />);
  act(() => { vi.advanceTimersByTime(50); });
  act(() => { document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true })); });
  act(() => { vi.advanceTimersByTime(5000); });
  expect(asked).not.toHaveBeenCalled();
  expect(r.cancel).toHaveBeenCalledTimes(1);
});
