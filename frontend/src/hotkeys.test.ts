import { expect, test } from "bun:test";
import { keyName, ownsKey, SHORTCUTS } from "./hotkeys";

test("typing keeps every key, and a slider its arrows", () => {
  expect(ownsKey({ tagName: "TEXTAREA" }, "n", true)).toBe(true);
  expect(ownsKey({ tagName: "INPUT", type: "search" }, " ", false)).toBe(true);
  expect(ownsKey({ tagName: "SELECT" }, "j", false)).toBe(true);
  expect(ownsKey({ tagName: "INPUT", type: "range" }, "ArrowLeft", false)).toBe(true);
  expect(ownsKey({ tagName: "INPUT", type: "range" }, " ", false)).toBe(false);
});

test("Space presses a button reached by Tab, and plays after a click on one", () => {
  expect(ownsKey({ tagName: "BUTTON" }, " ", true)).toBe(true);
  expect(ownsKey({ tagName: "BUTTON" }, " ", false)).toBe(false);
  expect(ownsKey({ tagName: "BUTTON" }, "k", true)).toBe(false);
  expect(ownsKey({ tagName: "INPUT", type: "checkbox" }, " ", true)).toBe(true);
  expect(ownsKey({ tagName: "H2" }, " ", true)).toBe(false);
  expect(ownsKey(null, "n", true)).toBe(false);
});

test("a key's name ignores caps lock and tells a shifted arrow", () => {
  expect(keyName({ key: "N", shiftKey: false })).toBe("n");
  expect(keyName({ key: "?", shiftKey: true })).toBe("?");
  expect(keyName({ key: "ArrowUp", shiftKey: true })).toBe("Shift+ArrowUp");
  expect(keyName({ key: "ArrowLeft", shiftKey: false })).toBe("ArrowLeft");
});

test("no key is listed twice", () => {
  const keys = SHORTCUTS.flatMap((group) => group.keys.map(([key]) => key));
  expect(new Set(keys).size).toBe(keys.length);
});
