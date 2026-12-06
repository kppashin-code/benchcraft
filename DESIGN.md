# Benchcraft design

The standard for every screen in Benchcraft. There is one app, the website in `web/`, served by
the FastAPI server. Two files hold the whole system:

- `web/benchcraft.css`: tokens and every component style.
- `web/shell.js`: sidebar, right panel, theme, command palette and keyboard shortcuts.

The palette is the original Benchcraft one: navy ink on warm cream, with cobalt for anything the
model wrote. People will be able to change it in onboarding; until then these are the defaults.

## What it should feel like

A calm, precise lab notebook. It borrows editorial restraint from Craft, modular, progressively
disclosed structure from Notion, and keyboard-first precision from Linear, without looking like
any of them. Content comes first. Chrome is quiet. Every colour that is not a neutral means
something.

## Principles

1. **The researcher's words are the content.** Entry text gets the most space and the calmest
   type. Controls stay small, grey and out of the way until they are needed.
2. **Colour is meaning, not decoration.** Neutrals carry the interface. Colour is kept for four
   things only:
   - `--ai`: anything the model wrote. A researcher must always be able to tell at a glance
     what came from Claude and what came from them.
   - `--accent`: focus, selection and the current place.
   - `--ok`, `--warn`, `--danger`: outcomes and states.
   - `--third`: a second opinion from a person.
3. **Locked means locked.** A committed interpretation looks fixed: an inset surface, a left
   rule and a lock. It never looks editable.
4. **Progressive disclosure.** Destructive and secondary actions appear on hover or focus, in
   context menus, or in the command palette. They are never permanent clutter.
5. **Keyboard first, never keyboard only.** Every action can be reached from the command palette
   (⌘K). Everything still works with a mouse or on a touch screen.
6. **Fast feedback.** Hover, pressed, focus, loading, empty and error states are designed, not
   left to defaults. Loading uses a small inline spinner next to the thing that is waiting.
7. **Labels, not instructions.** The people using this are researchers. Name a control and
   stop: no helper lines that explain what a button does or reassure about it. A screen's one
   main action is large and centred; everything else is quieter.

## Tokens

All colours are semantic tokens on `:root`, redefined for dark mode. Never write a raw hex value
in a component; add a token if one is missing.

| Token | Light | Use |
|---|---|---|
| `--bg` | `#f1efe9` | app background, warm cream |
| `--surface` | `#ffffff` | workspace, cards, inputs |
| `--surface-2` | `#e9e6de` | sidebar, inset and locked blocks, table heads |
| `--surface-hover` | `#e8e5dd` | hover on rows and quiet buttons |
| `--border` | `#e2e0da` | default separator |
| `--border-strong` | `#cfcbc1` | inputs, emphasised separators |
| `--fg` | `#021c45` | primary text, navy |
| `--fg-2` | `#3f526f` | secondary text |
| `--fg-3` | `#4b5f7d` | tertiary text, labels, placeholders |
| `--accent` | `#021c45` | primary buttons, focus ring, selection, current place |
| `--ai` | `#1a56b8` | model-written content, cobalt |
| `--third` | `#2f86c8` | a second opinion from a person, sky |
| `--ok` / `--warn` / `--danger` | `#2f6b3f` / `#9a5b00` / `#a23b2c` | states only |

Dark mode keeps the same roles on a deep navy ground (`--bg #0b1626`).

Each state colour has a `-soft` background and a `-line` border variant.

Older names (`--ink`, `--paper`, `--rule`, `--cobalt`, `--text` as a font and so on) are kept
as aliases at the end of `:root` because page scripts use them in inline styles. Use the names
above in new code.

**Type.** IBM Plex Sans for everything (chosen 2026-11-30), Geist Mono for data, lot numbers
and code. Sizes run 11, 12, 13,
14, 15, 17, 20 and 24px. Body text is 14px in the UI and 15px/1.6 for entry content. Headings
are no larger than 24px and weigh 600. Labels are 12px, weight 500, in sentence case.
Uppercase tracking is kept for tiny state tags only.

**Space.** A 4px grid: 4, 8, 12, 16, 20, 24, 32, 40.

**Radius.** 4px for small controls and tags, 6px for buttons and inputs, 8px for cards, menus
and dialogs. Nothing is pill-shaped except toggles.

**Borders.** 1px, low contrast. Use a border or a background change to separate things, not both
plus a shadow.

**Shadow.** Only floating layers (menus, popovers, the palette, dialogs) get `--shadow-pop`.

**Motion.** 120ms for hover and press, 180ms for panels and overlays, `cubic-bezier(.2,0,0,1)`.
No bounce. Respect `prefers-reduced-motion`.

**Icons.** Lucide, 16px, 1.75 stroke, `currentColor`. Use them in navigation and on icon-only
buttons. Do not decorate headings with them.

## Layout

- **Sidebar (left, 248px, resizable 200 to 360, collapsible with `[` or ⌘\\).** Holds the
  project, search, pages (Today, Notebook, To-do, Capture), tools, the research log with its folders, and
  at the bottom the Agentic assistance switch and storage state.
- **Workspace (centre).** A 44px top bar with the breadcrumb (project / folder / entry), the
  cycle stages and compact actions. Below it the content, at most 760px wide for reading.
- **Entry page.** The title, the question under it, and one quiet line (state, start date and the
  entry's context, such as Cell line KC-2 · Passage P6). Two buttons: History and the main action,
  Add note. Below it tabs: Overview, Notes, Advice, Figures, Reading and
  Claims. Overview shows the latest note, the next step and the latest advice and
  reading as bordered tiles. Each tab's form stays folded until it is needed.
- **New entry** is a small quiet `+ New` beside the Research log heading, with New folder beside
  it. `C` and the palette reach it too.
- **To-do board.** Cards move by dragging: the card lifts and follows the pointer, a gap opens
  where it will land, the other cards slide aside and it settles into place (180ms). On touch,
  press and hold to pick a card up. Alt and an arrow moves the focused card a column.
- **Panel (right, 320px, toggled with `]`).** Reference, papers and data for the last
  entry that was open. It shows beside the notebook only; Today, To-do, Capture and every tool
  page take the full width.
- **Today** (`today.js`). The date, Today and the question it is for. Needs you lists at most six
  rows, each one thing to do with a plain date; stock running low, to-dos due this week and lab
  tasks each fold into one row. Under it two columns: Schedule (today's blocks and events, then
  this week's bookings, with Set my week and Calendars folded) and In progress.
- **Decision map** (`map.js`, `.dm-*`, `G M`). One column from the first run to now, on a thin
  line: each row is a dot, the date, the run's title and one line with its outcome and the run that
  came next. The filled dot is now. Runs that branched off fold to "N branches not taken" under the
  run they left; other first runs fold to "N other lines". Following either makes it the column.
  Clicking a row opens the entry. Under the column, two counts: Claims opens the Claims page, Open
  questions lists them in place. No zoom, no tabs.
- **Bench** (`bench.js`, `.bn-*`). One list in a bordered box, out and low first. Each row is the
  name (with Low or Out under it), a thin bar and the amount left, and where it is kept. Copy
  reorder list and Add sit beside the heading. A row opens the reagent's own page.
- **Freezer** (`freezer.js`, `.fz-*`). Add storage beside the heading, the Freezer and Cell lines
  switch, and Find a vial. Each storage is a heading line (name, then its room) with Add box on
  the right, and Remove only when it holds no boxes. Its boxes are cards in three columns: name,
  shelf, a thin fill bar and "3 of 81"; a search match outlines the card. A card opens the box's
  grid, where a vial is picked, moved or taken out and the box can be removed. The add forms
  stay folded until asked for.
- **Lab** (`lab.js`, `.lab-*` on the Bench list). One switch for Training, Bookings, Rota, Checks,
  Approvals, Contacts, Labels and Templates, and the tab's Add button beside the heading. Each
  record is a row in one bordered list: its name with a muted line under it, its state (to do and
  pending in amber) and a date. A row opens its form above the list, with Remove inside it; Rota
  rows carry a Done box and Checks rows a Check off that opens the list for today.
- **Calculator** (`calc-page.js`, `.calc-*`). One 520px column. One switch for Dilution,
  Molarity, Percent, Serial, Seeding and Speed. Each field is a row: the label, the number and its
  unit. The answer updates as you type, in a bordered box: the answer, the formula in mono, a Steps
  fold, and Save to entry when an entry is open. Speed works either way: rpm or x g, whichever was
  typed last. An empty field shows nothing, not an error.
- **Capture.** Recording starts from anywhere (the top-bar mic, `R`, ⌘⇧R); the Capture page also
  has a one-line box for typed requests. It lists what was said or typed and what it did, each with
  Undo where the change can be undone. It can add, edit, move and delete to-dos, start, open and
  file entries, set an entry's question, make folders, run any palette command, and add or change
  records in Bench, Freezer, Cell lines and Lab. Every change waits in the Save these? dialog
  (`.cap-confirm`): the summary rows, Cancel and Save, and a listening indicator so a spoken yes, no
  or correction answers it hands free; a correction re-plans, up to three times. Anything that
  leaves the app, such as an email, waits for Send. An entry's memos sit under its bench notes.
- **Below 1080px** the sidebar becomes an overlay drawer and the panel a sheet. Below 640px there
  is one column with a 16px gutter and no horizontal scroll.

## Components

All live in `benchcraft.css`. Reuse them; do not restyle a screen locally.

- **Button**: `button` (primary, ink), `.ghost` (bordered), `.quiet` (text only), `.ai` (model
  action), `.sm`, `.icon` (square, icon only). Height 32px, or 28px for `.sm`.
- **Input**: `input`, `textarea`, `select`, 32px tall, 6px radius, focus ring in `--accent`.
- **Card**: `.card`, a surface with a border at 8px. Never put a card inside a card; use a
  divider or an inset block instead.
- **Blocks**: `.locked` (the researcher's committed view), `.ai-block` and `.hypo` (model
  output), `.banner` (a state message).
- **Tags**: `.pill` and `.chip`. These are small, 4px radius, neutral unless they carry
  a state.
- **Lists**: `.log-item`, `.sr` and `.def` are rows with a hover background and no borders
  between them unless the list is dense data.
- **Overlays**: `dialog`, `.td-menu`, `.palette`, all with `--shadow-pop`.

## Avoid

Gradients, glass, oversized rounded cards, pills everywhere, cards inside cards, decorative
icons or illustrations, heavy shadows, large dashboard headings, more than one accent colour,
and any colour that does not mean something.

## Before you ship a UI change

0. Show a quick mockup of the change and get a yes before building it.
1. Check it in light and dark, at 1440, 1024 and 390px wide.
2. Check every state: hover, focus (keyboard), active, selected, loading, empty, error.
3. Make sure the action is in the command palette if it is something people do more than once.
4. Make sure model-written text is still visibly marked as the model's.
