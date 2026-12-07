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
   main action is large and centred; everything else is quieter. Boxes are empty: no example
   or description as hint text. A box with no visible label gets a one- or two-word name as its
   hint (Name, Who, Notes); search boxes keep "Search…" or "Find a …".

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
  logo and name, search, pages (Today, To-do,
  Capture), tools, the research log, and at the bottom Settings, the Agentic assistance switch and
  storage state. Bench and Freezer hide when turned off under Settings, Lab features.
- **Research log.** The one place for entries; there is no separate Notebook page. The sidebar
  lists All entries, each folder and Unfiled, each with a count (Unfiled's in amber). A row opens
  its page: one bordered list of entries with state and a plain date ("Dec 5"), and (on a folder
  page) Rename and Remove as small outline (`.ghost.sm`) buttons, then New entry, beside the
  heading. Unfiled offers each entry a suggested folder in one click (by shared words, so neutral;
  only a model's suggestion would be cobalt), Other, and File all. Drag a row onto a sidebar folder
  to file it. An open entry's folder is the top bar's first crumb. `G N` opens All entries.
- **Workspace (centre).** A 44px top bar with the breadcrumb (project / folder / entry), the
  cycle stages and compact actions. Below it the content, at most 760px wide for reading. On a
  tool page the crumb is the page's own name, or its tool and its name for a page inside a tool
  (Bench / Gelatin, type A; Settings / Terms); the tool crumb goes back. It never names the page
  you came from. Closing a page (Esc or ×) goes back to the page you came from: the tool or
  Settings you left for this one, or else the main page underneath. Going to a main page or an
  entry forgets that trail. Settings and its Terms page sit at the width of the other tool pages,
  left-aligned in a 760px column.
- **Entry page.** The title, the question under it, and one quiet line (state, start date and the
  entry's context, such as Cell line KC-2 · Passage P6); each item keeps to one line, so the line
  wraps only between items (`.eh-i`). Two buttons: History and the main action,
  Add note (a ghost button on the Reading tab, where Save reading is the main action). Below it tabs: Overview, Notes, Advice, Figures, Reading and
  Claims. Overview shows the latest note, the latest advice and the reading as bordered tiles (no
  next-step tile). Each tab's form stays folded until it is needed. Notes has the sections Notes,
  Reagents used and Cell lines; beside the note box, Log reagent picks a reagent used. Advice has
  no heading of its own, only its list and the Add advice fold; each item is weighed Agree,
  Disagree or Undecided (stored as moves, not, unsure), with a reason. In the right panel the
  glossary's form is folded under Add term. Figures has one
  + Add, a dialog with a From file and From GitHub switch; a microscope file (ND2, CZI, LIF) is
  stored whole and shown by its name, type and size. With agentic assistance on, Suggest a layout
  sits beside it and its advice can be saved to notes. The Reading tab follows the scientific
  method: one form, with no heading of its own, of Hypothesis, Results, Conclusion, Unexpected results,
  Deviations from protocol and Next experiment (Results and Conclusion are required), and a
  Confidence switch. Once a reading is saved, the form for another sits folded under New reading.
  A saved reading shows a plain label "Conclusion · Sep 28", the conclusion, confidence as a thin
  grey bar ("Confidence 75%"), the other parts under the same names, and a foot line with "Saved
  Sep 28, 8:00 PM" (local time) and a Make claim button (`.ghost.sm`).
  An outcome is a locked block labelled Outcome, reading "Partly held · confidence 75%".
  A second opinion is headed "Second opinion · Sep 29". Each possibility is labelled "Possibility 1
  · Technical" in plain case and sits as a section with a cobalt divider (`.hypo.poss`), not a card;
  the model's filler line "Nothing in the record speaks to this." is not shown. Each is weighed
  Likely, Unlikely or Can't tell, with a reason; Likely offers Make claim.
- **New entry** is a small quiet `+ New` beside the Research log heading, with New folder beside
  it. `C` and the palette reach it too; from a folder's page it starts in that folder.
- **Settings.** Tabs: Connections (Connections, AI, Transcription: the on-device model with its
  download size, then Unlink all, then Terms in its own section: glossary, reagents and entry
  titles with the count and View), Lab features (a switch each for
  Bench, Freezer, Bookings and Ordering; one that is off leaves the sidebar, palette and Today)
  and Theme. A new notebook starts with GitHub and Zotero not connected, even when this computer
  has them; Link connects them.
- **Supervisor brief** (`ui.js`, `.brief`). What the model wrote is one `.ai-block` headed
  Agentic assistance · Brief, in the third person; the runs and claims after it come from the
  record and are plain. Its Markdown is read for headings, bullets and bold, every line escaped
  first.
- **To-do board.** Cards move by dragging: the card lifts and follows the pointer, a gap opens
  where it will land, the other cards slide aside and it settles into place (180ms). On touch,
  press and hold to pick a card up. Alt and an arrow moves the focused card a column. Columns
  are neutral (`--surface-2`, the same for General, In progress and Completed); the column name
  carries the state, not a tint. A card's due date ("Due Dec 13") never wraps onto two lines. The
  Notes box has the plain hint "Type a note".
- **Panel (right, 320px, toggled with `]`).** Reference, papers and data for the last
  entry that was open. It shows beside the notebook only; Today, To-do, Capture and every tool
  page take the full width.
- **Today** (`today.js`). One title, the date ("Sunday, December 6"), and the question it is for
  under it; there is no second Today heading. Needs you lists at most six
  rows, each one thing to do with a plain grey 16px icon (no coloured tile) and a plain date;
  times read "9:00 AM", as everywhere; reagents low or out (counted as Bench
  counts them), cell lines short of vials, to-dos due this week and lab tasks each fold into one row. Under it two columns: Schedule (today's blocks and events, then
  this week's bookings, with Set my week and Calendars folded) and In progress.
- **Decisions** (`map.js`, `.dc-*`, `G M`). Every run as a tree in one bordered box: right-angled
  branches on the left (at most 14px a level, the titles close after the deepest branch), every
  branch open, and the titles in one lined-up column with the date on the right ("Dec 5") and the
  outcome under it. Overturned runs have muted titles; the run you are on is ringed and keeps its
  date. Each run's claims sit under it, each behind a neutral tag (Own result, who it relies on,
  or AI). Under the box, the claim count lists every claim and Open questions lists the
  open and pursuing questions in place, as many as its count. Opening a run shows From and Next
  tiles (no dot before the title unless the tree shows who drove each run), Open entry, and its Claims: each
  row has a state tag and its evidence chips and opens to be worked on; Add claim is beside the
  heading. There is no separate Claims page. With no branches yet the runs are a plain list, no
  dots. Under three runs, See example beside the heading opens the example project's tree in place
  (loaded the first time), titled Example, with Back and no Open entry.

- **Week** (`week.js`, `.wk-*`). The dates with the previous and next week, then Copy and
  Download .docx, at the page width of Bench. Entries, Readings, Results, Advice, Used, Done and
  Next are bulleted white boxes in one column; every item opens its source. Amounts are in the
  body font, not mono. With a calendar connected, Calendar comes first, one line per event ("Mon,
  Dec 1, 9:00 AM" and its title). Bench and Freezer names link only when those features are on.
- **Slides** (`slides.js`, `.sl-*`, page width like Bench). Make slides beside the heading, or,
  when assistance is off, a quiet Turn on assistance (`.quiet`), since the page works without it.
  Then From, Template as a plain list of radio rows (Plain, Lab meeting; no drawn previews) and
  Your decks. A deck shows a Slides crumb
  back to setup, its slides with the cover first and a Draft label, the Suggested list beside them when agentic assistance is on, and
  Download .pptx as the main action, with Save to Drive beside it.
- **Bench** (`bench.js`, `.bn-*`). One list in a bordered box, out and low first. Each row is the
  name (with Low or Out under it), a thin bar and the amount left, and where it is kept. Bars are
  grey (`--fg-3`); only a low one is amber (`--warn`) and an out one red. Units show as people
  write them, µL and µg, whatever was typed (`lib/units.js`, display only). Copy
  reorder list and Add sit beside the heading. A row opens the reagent's own page, with Reorder
  beside its name (Reorder and Copy reorder list only when Ordering is on): Add filled in from that lot, with lot, dates and amount left blank. Name in
  Add suggests reagents from history. On that page Add component and Log use are quiet buttons
  that unfold their fields.
- **Freezer** (`freezer.js`, `.fz-*`). Add storage beside the heading, the Freezer and Cell lines
  switch, and Find a vial. Each storage is a heading line (name, then its room) with Add box on
  the right, and Remove (`.fz-rm`) only when it holds no boxes, shown on hover or keyboard focus
  of that line and always on touch and below 640px. Its boxes are cards in three columns: name,
  shelf, a thin fill bar and "3 of 81"; a search match outlines the card. A card opens the box's
  grid, where a vial is picked, moved or taken out and the box can be removed; each vial shows
  in two short lines, the full name on hover. Cell lines has Add line beside the heading; each
  line reads like a storage heading: the name, a muted line (Mouse · Mycoplasma tested Nov 11),
  Low when short and the vial count. The add forms stay folded until asked for.
- **Lab** (`lab.js`, `.lab-*` on the Bench list). One switch for Training, Bookings, Rota, Checks,
  Approvals, Contacts, Labels and Protocols (Bookings only with Bookings on, Approvals only with
  Ordering on), and the tab's Add button beside the heading. Each
  record is a row in one bordered list: its name with a muted line under it, its state (to do and
  pending in amber) and a date. A row opens its form above the list, with Remove inside it; Rota
  rows carry a Done box and Checks rows a Check off that opens the list for today. A row with no
  control of its own is one button. Bookings are in date order, the date and times together
  ("Dec 5, 2:00 PM–4:00 PM"). A contact row
  opens the person's page: role, email and Edit. Protocols is one list of the lab's protocols and
  the built-in ones, with Find a protocol and All, Lab, Built-in; each opens to its steps (or
  context), Edit for the lab's own, New entry, and, for a protocol with steps, the entries that used it.
- **Calculator** (`calc-page.js`, `.calc-*` on `.bn`). The page width, like Bench and Lab. One
  switch across the top for Dilution, Molarity, Percent, Serial, Seeding, Speed, More and Custom. One
  column, at most 600px: the fields, each a row (the label, the number and its unit, µL and µM
  shown with µ), and under them the answer, which updates as you type, in a bordered box: the answer, the formula in mono, a Steps fold, and Save to
  entry when an entry is open. There is no box until there is an answer. Speed works either way: rpm
  or × g, whichever was typed last; formulas use × and ². Seeding takes a density and an
  amount in cm², wells or mL. More holds the field toolkits (`lib/toolkits.js`) for the field in
  the profile, picked from one Calculation list; with no field set it lists them all. An empty field
  shows nothing, not an error. Custom holds your own calculations (`lib/formula.js`, kept in the
  app's storage, not the notebook): a Calculation list with New beside it, a field per name in the
  formula, and Edit and Remove (Remove asks once more) under the fields. New and Edit open Name,
  Formula and Answer unit across the page, the fields the formula will ask for, and Save; with
  none saved yet the tab opens on that form. Formulas take numbers, names, + - * / ^, brackets,
  sqrt, ln, log, exp, abs and pi, and are read by a parser, never run as code.
- **Capture.** Recording starts from anywhere (the top-bar mic, `R`, ⌘⇧R). The Capture page has
  its heading centred over the record button, an outline circle (`.v-btn`: a 1px border and a
  navy mic, no fill), which turns to a red outline and red stop while recording. It also
  has a one-line box for typed requests, with the plain hint "Type a request" (no example). It lists what was said or typed and what it did, each with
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
- **Tabs**: `.set-tabs`, one underline style on every page that has tabs (Entry, Settings,
  To-do, Calculator, Lab, Freezer, Add figure): plain text, the open tab in `--fg` with a 2px
  underline, scrolling sideways when the row is too wide. No boxed, pill or segmented tabs.
- **Dates**: `lib/dates.js`, one style everywhere: "Dec 5" in local time, the year only when it is
  not this year ("Sep 28, 2025"), and "Sep 28, 8:00 PM" when the time matters. Never ISO dates or
  a mono font for a date.
- **Handwriting**: there is no pen. Handwritten notes saved before it was removed still show on
  the Notes tab under Handwritten notes, each with Remove.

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
