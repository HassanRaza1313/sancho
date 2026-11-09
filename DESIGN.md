# Design

Luggage labels and blazing colour on a working travel planner. Two zones: **dream** (welcome, the wait, the trip reveal) runs at full colour with big photos; **do** (the plan) stays bright but readable. Controls are standard web.

## Colour

Tokens live on `:root` in `src/styles.css`.

| Token | Value | Job |
| --- | --- | --- |
| `--cobalt` | `#2331d9` | Dream zone ground, chat rail, selected state |
| `--sun` | `#ffc61a` | The one primary action, always. Dark text only |
| `--ground` | `#f3f3ff` | Do zone ground |
| `--surface` | `#ffffff` | Raised controls and panels |
| `--ink` | `#17143a` | Text |
| `--ink-soft` | `#4f4c78` | Secondary text |
| `--stay` | `#d42a12` | Stays |
| `--travel` | `#2331d9` | Transport and transfers |
| `--food` | `#ffc61a` | Meals |
| `--sight` | `#007a74` | Things to do, passing checks |
| `--pop` | `#e0007a` | Moved tag, active tab, countdown, focus ring |
| `--warn` / `--bad` | `#8a5300` / `#b3261e` | Warnings and errors, only where they mean that |

The four label colours mean one thing each, everywhere: on stops, in the budget meter and in its legend.

## Type

Sansita 800 italic for titles and labels, self-hosted. Figtree for everything people read. Tabular numerals throughout.

## Photos

- Displayed with `Picture`, which always declares its real display size, so phones never fetch laptop-sized images.
- Destinations and activities come from Unsplash, then Pexels, looked up on the server. Credit shows beside each photo.
- A hotel shows only its own photo. With none, it gets a coloured poster with its neighbourhood, never a lookalike.
- The repo stores links, not image files.
- Text on photos sits on a dark scrim.

## Signature

- **Label:** an oval with an inset keyline and a slight tilt, coloured by what the stop is.
- **The swap:** the old stop peels away and its replacement lands. Anything pushed later wears a pink "Moved 20 min" tag, and a toast states the full change beside Undo.

## Motion

- Custom ease-out curves, and everything under 300ms.
- Pressable things scale to 0.97 on press. Hover effects apply only to devices with a mouse.
- Entrances move but never fade from nothing: content must stay visible if a browser skips the animation.
- Moods and moments stagger by 45 to 60ms. Reduced-motion settings remove movement.

## Dark mode

The working zone follows the system appearance, like a Mac app: `--ground #100f24`, `--surface #1b1a36`, `--ink #f1f0ff`. The dream zone is cobalt in both.

## Keyboard and feel

- ⌘Z or Ctrl+Z undoes the last change, except while typing.
- Escape closes sheets and dialogs.
- Destructive confirmations focus the safe choice.

## Layout

- Laptop, 900px and up: 360px cobalt chat rail beside the plan, with the swap sheet as a right-hand panel.
- Phone: one view at a time with bottom tabs Chat, Trip and Book, and the swap sheet as a bottom sheet.
- Touch targets are at least 44px.

Prices marked ≈ are estimates; unmarked prices were quoted by a live source.
