import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { typePrompt } from "./typing.js";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("types the prompt progressively, then calls done once after a pause", () => {
  const seen = [], done = vi.fn();
  typePrompt("book me a seat", (t) => seen.push(t), done, { tickMs: 10, settleMs: 100 });
  vi.advanceTimersByTime(10);
  expect(seen).toEqual(["b"]);
  vi.advanceTimersByTime(130);
  expect(seen.at(-1)).toBe("book me a seat");
  expect(seen.every((t, i) => i === 0 || t.startsWith(seen[i - 1]))).toBe(true);
  expect(done).not.toHaveBeenCalled();
  vi.advanceTimersByTime(100);
  expect(done).toHaveBeenCalledTimes(1);
});

test("cancel stops the typing and nothing is sent", () => {
  const seen = [], done = vi.fn();
  const cancel = typePrompt("summarize the weather advisory for DEN", (t) => seen.push(t), done, { tickMs: 10 });
  vi.advanceTimersByTime(30);
  cancel();
  const length = seen.length;
  vi.advanceTimersByTime(5000);
  expect(seen).toHaveLength(length);
  expect(done).not.toHaveBeenCalled();
});

test("a long prompt still types in about the same time", () => {
  const seen = [];
  typePrompt("x".repeat(400), (t) => seen.push(t), () => {});
  vi.advanceTimersByTime(1300);
  expect(seen.at(-1)).toHaveLength(400);
});
