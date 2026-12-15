# Design system

What "modern" means for Pen and Paper, and the rules every screen follows. The tokens live at the top of
`src/renderer/styles.css`; this file explains them.

## Principles

1. **The writing is the hero.** Chrome recedes: soft surfaces instead of hard boxes, borders only where they
   separate things, one accent colour used sparingly for what is active or primary. Nothing competes with the
   page.
2. **Calm and literary, not corporate.** A warm paper palette, a crisp sans for the interface (Inter) and an
   editorial serif (Newsreader) for titles, so the app feels like a writing desk, not a dashboard.
3. **One system everywhere.** Every control has the same height, radius, focus ring and hover. Spacing comes
   from a 4 px scale, radii from four steps, shadows from four elevations. A new screen should need no new
   numbers.
4. **Clear wayfinding.** You always know where you are (active rail item with an indicator bar, page headers
   with a title and one line of context) and how to get anywhere (Ctrl+K command palette, Ctrl+1…7 for the
   sections).
5. **Fast to act.** Primary actions sit where the eye lands, empty states explain what goes there and offer
   the first step, and keyboard shortcuts are shown next to the actions they trigger.
6. **Gentle motion.** Short (120 to 200 ms) fades and lifts for menus, dialogs and hover states, never on
   text. Everything turns off with the system's "reduce motion" setting.
7. **Accessible by default.** Visible focus rings on keyboard focus, real buttons and labels, text contrast
   of at least 4.5:1 for body text in all three themes.
8. **Three first-class themes.** Light, sepia and dark use the same tokens, so a screen that looks right in one
   looks right in all.

## Tokens

| Group | Tokens | Notes |
| --- | --- | --- |
| Surfaces | `--bg`, `--panel`, `--page`, `--sunken` | Canvas, side panels, cards/pages, wells |
| Text | `--text`, `--muted`, `--subtle` | Body, secondary, hints and placeholders |
| Lines | `--border`, `--border-strong` | Dividers, control outlines (hover) |
| Accent | `--accent`, `--accent-hover`, `--accent-soft`, `--on-accent` | Primary actions, active items |
| States | `--hover`, `--pressed`, `--focus-ring` | Translucent, so they work on any surface |
| Meaning | `--success`, `--warning`, `--info`, `--danger` (+ `-soft`) | Status, AI, errors |
| Chapter status | `--st-idea`, `--st-draft`, `--st-revised`, `--st-final` | Dots, pills, beat stripes |
| Type | `--font-ui`, `--font-display`, `--fs-xs` … `--fs-2xl` | Inter for UI, Newsreader for titles |
| Space | `--sp-1` (4 px) … `--sp-10` (48 px) | Paddings and gaps |
| Shape | `--r-sm` 6, `--r-md` 8, `--r-lg` 12, `--r-xl` 16 | Controls, rows, cards, dialogs |
| Depth | `--shadow-xs` … `--shadow-lg` | Rows, cards, popovers, dialogs |
| Motion | `--ease`, `--dur-fast` 120 ms, `--dur` 180 ms | Transitions and entrances |
| Size | `--control-h` 32 px | Buttons, inputs, selects |

The old names (`--panel`, `--muted`, `--shadow`, …) are kept, so nothing that used them breaks.

## Building blocks

- **Buttons:** default (outlined surface), `.primary` (accent), `.ghost`, `.icon`, `.link`, `.danger`.
  Add `.sm` for a compact one. Icon buttons always have a `title`.
- **Inputs and selects** share one look: `--control-h` tall, `--r-md` corners, a stronger border on hover and
  an accent ring on focus. Selects get a custom chevron.
- **Page header** (`.overview-head`): a display-font title, one muted line of context, and
  the page's main action on the right.
- **Side panel** (`.sidebar`): title, count, search, then a list of rows. The active row is tinted with the
  accent.
- **Cards** (`.chapter-card`, `.sheet`, `.ai-card`, `.plan-column`): `--page` surface, `--r-lg`, a hairline
  border and `--shadow-sm`; interactive cards lift on hover.
- **Empty states** (`.empty-state`): an icon in a soft circle, one sentence, and the first action.
- **Dialogs** (`Modal`): blurred backdrop, `--r-xl`, sticky header, scrolling body. Settings has a section
  index on the left.
- **Command palette** (`CommandPalette`, Ctrl+K): search everything (sections, chapters, characters, lore,
  places, actions) and jump there.

## Checking a change

Run the smoke test with `SHOTS_DIR` set (see [workflows.md](workflows.md)) and look at the screenshots in all
three themes. Compare against these rules before opening a pull request.
