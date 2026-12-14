# Rounded desktop materials

The previous WindowServer blur covered the rectangular window even where the
webview was transparent. FormulaSnap no longer resolves or calls those private
blur symbols. Tauri's macOS private API feature remains enabled for the
transparent webview.

## Native surface

The desktop calls `set_window_material` on mount, preference changes, system
media changes and window focus. Rust returns the applied mode and logical
radius together. The panel uses that radius as `--window-radius`. Desktop
HTML, body and root remain transparent. Only the browser applies CSS blur.

- **macOS 26 and later** — On the main thread, look up NSGlassEffectView at
  runtime and reuse a direct child below the webview. Use dark Aqua, a 62%
  navy tint, width and height autoresizing, and a 24 pt radius. Regular is
  the default. Clear is available in Settings while glass is active.
- **Older macOS** — Use an active HUD NSVisualEffectView with the same radius.
  Both Mac paths mask the content layer, including the webview, and invalidate
  the shadow after changing the material.
- **Windows** — Request DWM round corners and dark Mica through window-vibrancy.
  DWM controls the actual curve. CSS uses the nominal 8 logical px radius.
  The shadow option is off to avoid an undecorated rectangular frame.
  Windows 10, unsupported effects and failed system checks use solid navy.
  The direct windows-sys dependency supplies the DWM attribute, high contrast
  query and per-user transparency preference unavailable through Tauri.
- **Solid** — The app toggle, system transparency restrictions, increased
  contrast or forced colors remove the native effect. CSS starts solid while
  awaiting the desktop response. Forced colors use native checkboxes and
  system outlines.

Only `clear` opts into Clear under `formulasnap-glass-style`. Missing, invalid
or inaccessible values give Regular. The retired `formulasnap-background-blur`
key is ignored. A solid surface preserves the user's style choice.

## Verification on 14 December 2026

A macOS 27 Apple Silicon debug bundle showed rounded glass with no rectangular
blur or square shadow over white and dark test windows. Switching to solid,
restoring glass, resizing, relaunching with Clear saved, search, expansion
and Escape were exercised. The README captures come from this Mac.

Spot checks used flat background pixels from Retina screenshots and the
specified foreground colors, converted to relative luminance. These samples
do not cover every text state or display profile.

| Material and background | Shell label #c3ccda | Selected equation #f7f9ff |
| --- | ---: | ---: |
| Regular over white | 7.96:1 | 12.48:1 |
| Clear over white | 5.44:1 | 10.78:1 |
| Regular over dark | 10.99:1 | 14.12:1 |

The web library and Settings fit at 320 CSS px in Chromium and WebKit.
The automated checks include 33 frontend tests and seven Rust tests. The
Windows GNU target cross-checked on macOS.

Before release, repeat the corner, resize, accessibility setting and shortcut
checks on macOS 26, older macOS and Windows 10/11. Verify Windows single
instance on relaunch. Check repeated shortcut reveals from another app, all
keyboard controls and VoiceOver announcements on the Mac. The accessibility
tree inspection alone does not verify spoken output.
