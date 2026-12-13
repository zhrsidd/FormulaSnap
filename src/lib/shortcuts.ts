// Windows reserves most Windows-key shortcuts, so its default uses Ctrl. Keep in step with shortcuts.rs.
export const isWindows = typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent);
export const DEFAULT_SHORTCUT = isWindows ? "Control+Shift+KeyY" : "Super+Shift+KeyY";
export const MODIFIER_HINT = isWindows
  ? "Use Ctrl, Alt or the Windows key plus a letter, number or another supported key."
  : "Use Command, Control or Option plus a letter, number or another supported key.";

export function shortcutFromEvent(event: Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey" | "altKey" | "shiftKey">): string | null {
  if (!(event.metaKey || event.ctrlKey || event.altKey)) return null;
  if (!/^(Key[A-Z]|Digit[0-9]|F([1-9]|1[0-9]|2[0-4])|Space|Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown|Backspace|Delete|Comma|Period|Slash|Backslash|Semicolon|Quote|Backquote|Minus|Equal|BracketLeft|BracketRight)$/.test(event.code)) return null;
  return [event.metaKey && "Super", event.ctrlKey && "Control", event.altKey && "Alt", event.shiftKey && "Shift", event.code].filter(Boolean).join("+");
}

const MAC_KEYS: Record<string, string> = { super: "⌘", command: "⌘", shift: "⇧", control: "⌃", ctrl: "⌃", alt: "⌥", option: "⌥" };
const WINDOWS_KEYS: Record<string, string> = { super: "Win", command: "Win", shift: "Shift", control: "Ctrl", ctrl: "Ctrl", alt: "Alt", option: "Alt" };

export function formatShortcut(value: string, windows = isWindows): string {
  const modifier = windows ? WINDOWS_KEYS : MAC_KEYS;
  return value.split("+").map(part =>
    modifier[part.toLowerCase()] ?? part.replace(/^Key|^Digit/, "").replace(/^Arrow/, "")
  ).join(windows ? " + " : " ");
}
