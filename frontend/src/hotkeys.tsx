// Keyboard shortcuts of the inbox and the 3D review, and the list of them (`?`). The keys are plain
// letters, digits and arrows that a German and an English keyboard both reach without AltGr.
import { useEffect, useRef, type RefObject } from "react";

/** What each key does; returning `false` leaves the key to the page. */
export type Bindings = Record<string, () => void | false>;

type Focused = { tagName: string; type?: string };

/** Whether the focused control uses `key` itself: typing, a slider's arrows, a button reached by Tab. */
export function ownsKey(focused: Focused | null, key: string, byKeyboard: boolean): boolean {
  switch (focused?.tagName) {
    case "TEXTAREA": case "SELECT": return true;
    case "INPUT":
      if (focused.type === "range") { return /Arrow/.test(key); }
      return focused.type === "checkbox" || focused.type === "radio" ? byKeyboard && key === " " : true;
    // A button clicked with the mouse keeps the focus, but Space then still means play.
    case "BUTTON": case "A": case "SUMMARY": return byKeyboard && (key === " " || key === "Enter");
    default: return false;
  }
}

/** The name a binding has: a letter whatever its case, an arrow with or without Shift. */
export function keyName(event: Pick<KeyboardEvent, "key" | "shiftKey">): string {
  if (event.key.startsWith("Arrow")) { return event.shiftKey ? `Shift+${event.key}` : event.key; }
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

// Whether the focus was last moved with Tab rather than the pointer.
let byKeyboard = true;
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("pointerdown", () => { byKeyboard = false; }, true);
  window.addEventListener("keydown", (event) => { if (event.key === "Tab") { byKeyboard = true; } }, true);
  // A choice made with the pointer is done: the list gives the keys back.
  window.addEventListener("change", (event) => { if (!byKeyboard && event.target instanceof HTMLSelectElement) { event.target.blur(); } }, true);
}

/** Listens while mounted; `bindings.current` may change on every render. */
export function useHotkeys(bindings: RefObject<Bindings>) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || document.querySelector("dialog[open]")) { return; }
      const name = keyName(event);
      const action = Object.hasOwn(bindings.current, name) ? bindings.current[name] : undefined;
      const focused = event.target instanceof HTMLElement ? event.target : null;
      if (!action || ownsKey(focused as Focused | null, event.key, byKeyboard) || action() === false) { return; }
      event.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [bindings]);
}

export const SHORTCUTS: { title: string; keys: [string, string][] }[] = [
  { title: "Queue", keys: [["n", "next task"], ["p", "previous task"], ["/", "search the queue"], ["b", "hide or show the queue"]] },
  { title: "Animation", keys: [["Space", "play or pause"], [", .", "one frame back or forward"], ["j k", "previous or next animation"], ["s d", "slower or faster"]] },
  { title: "Camera", keys: [["← →", "turn"], ["Shift ↑ ↓", "tilt"], ["+ −", "nearer or farther"], ["f", "show the whole object"], ["v", "front, side, back"], ["g", "the game's camera"]] },
  { title: "Compare", keys: [["0 – 9", "hold that level of detail"], ["a", "automatic level of detail"], ["r", "previous revision or source on the left"], ["w", "wireframe"], ["c", "comment on this view"]] },
];

/** The button that opens the list, and the list; `?` and `h` open it too. */
export function Shortcuts() {
  const dialog = useRef<HTMLDialogElement>(null);
  const open = () => { dialog.current?.showModal(); };
  const keys = useRef<Bindings>({});
  keys.current = { "?": open, h: open };
  useHotkeys(keys);
  return (
    <>
      <button type="button" className="quiet shortcuts-button" onClick={open}>Shortcuts <kbd>?</kbd></button>
      <dialog ref={dialog} className="shortcuts" aria-labelledby="shortcuts-heading" onClick={(event) => { if (event.target === dialog.current) { dialog.current?.close(); } }}>
        <form method="dialog">
          <h2 id="shortcuts-heading">Keyboard shortcuts</h2>
          <div className="shortcut-groups">
            {SHORTCUTS.map((group) => (
              <section key={group.title}>
                <h3>{group.title}</h3>
                <dl>
                  {group.keys.map(([key, does]) => (
                    <div key={key}><dt>{key.split(" ").map((part) => part === "–" ? " – " : <kbd key={part}>{part}</kbd>)}</dt><dd>{does}</dd></div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
          <button className="primary">Close</button>
        </form>
      </dialog>
    </>
  );
}
