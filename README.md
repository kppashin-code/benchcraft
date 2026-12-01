# Benchcraft

Benchcraft is a tool that enables high-friction, productive science.

A lab notebook that runs on your own computer. You write your notes and your reading of the
results first; then, if you want, the AI you already pay for (Claude or ChatGPT) argues with you.

- **Notebook entries** with bench notes, protocols, figures, data, reading and claims.
- **Voice**: talk to it with gloves on. It transcribes on your Mac and can add notes, to-dos and
  entries, or move to-dos along the board, for you.
- **To-do board, Today and Week** for the lab work around the experiments.
- **Literature and Zotero** linked to the entry they belong to.
- **Your data stays on your computer.** Nothing goes to a model unless you ask.

## Platforms

| | Now | Later |
|---|---|---|
| macOS 11 or newer (Apple silicon and Intel) | Yes, built from this repository | A signed download |
| Windows | No | Planned: we want Benchcraft to work there too |
| Linux | No | Planned |

## Open it on a Mac

These steps work on any Mac, and are written so a person or a Claude agent can follow them
from a fresh machine. Run them in Terminal from the repository folder. Each one is safe to run
again.

1. **Tools.** Apple's command line tools, Homebrew, Python 3.11 or newer, Node and Rust:

   ```bash
   xcode-select --install
   ```

   ```bash
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```

   ```bash
   brew install python@3.13 node
   ```

   ```bash
   curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
   ```

2. **Get the code** (skip if you already have the folder):

   ```bash
   git clone https://github.com/<owner>/benchcraft.git && cd benchcraft
   ```

   Use the URL from the green Code button on the repository page.

3. **Python packages** for the server the app carries inside it:

   ```bash
   python3.13 -m venv .venv && ./.venv/bin/pip install -r requirements.txt -r requirements-desktop.txt
   ```

4. **Build the app** (about five minutes the first time):

   ```bash
   npm install && npm run server
   ```

   ```bash
   PATH="$HOME/.cargo/bin:$PATH" npx tauri build --debug --bundles app
   ```

5. **Open it:**

   ```bash
   open src-tauri/target/debug/bundle/macos/Benchcraft.app
   ```

   To keep it, drag `Benchcraft.app` into Applications. To rebuild after pulling changes, quit
   the app and run steps 4 and 5 again.

**It worked if** a Benchcraft window opens on the welcome page. Your notebook is kept in
`~/Library/Application Support/io.github.kppashincode.benchcraft`, apart from the repository,
so rebuilding never touches it.

**For Claude agents.** Run the steps in order and stop at the first one that fails; report its
last lines of output rather than working around it. Do not sign in to anything, paste keys or
change macOS security settings for the person: the AI sign-in happens inside the app, under
Settings, AI, and is theirs to do. `npm run server` prints a warning, not an error, when voice
or Google sign-in pieces are missing; the app still opens.

**If something goes wrong**

- `xcrun: error` or no `git`: step 1's command line tools are not installed yet.
- `cargo: command not found`: open a new Terminal window after installing Rust, or keep the
  `PATH=...` part of step 4.
- `npm run server` stops at `pywhispercpp`: step 3 did not finish; run it again.
- The window opens blank: quit it and open it again.

## Working on it

The app is one website, the page in `web/`, served by `benchcraft/app.py`. While working on it
you can skip the desktop build and use a browser:

```bash
./run.sh
```

Then open http://localhost:8000. This notebook is kept in `benchcraft-web.db` and
`data/web-assets/` in the repository folder. To try it with sample data, choose the example
project on the welcome page. `npm run app` builds the installers; a tag builds them for every
platform we support. Plans are in `planning/`, the design standard in `DESIGN.md`.

The AI uses your Claude or ChatGPT plan, signed in under Settings, AI. Benchcraft keeps
these sign-ins in `~/.benchcraft/accounts`, apart from the `claude` and `codex` commands' own,
so signing out in Benchcraft leaves them signed in. To use an API
key instead, paste it under Settings, AI in the app, or start the server with
`ANTHROPIC_API_KEY` set. Optional settings: `BENCHCRAFT_BACKEND` (`claude-code` or `api`),
`BENCHCRAFT_MODEL`, `BENCHCRAFT_CLI_MODEL`, `BENCHCRAFT_CLI_TIMEOUT`.

## Why

I had a lot of conversations recently about building with autonomy in mind, specifically regarding the balance between judgement and reckoning, especially how judgement is something that we have to establish for ourselves outside of algorithms (akin to taste). Meanwhile, reckoning can be easily duplicated by AI in rote tasks. The ultimate goal of LLMs is to help augment our human abilities, not replace them and weaken our capacities; thus, Benchcraft is a tool that enables scientists to form their view first, then entertain alternative arguments (from LLMs, alternative literature, peers, etc.)

This repo is for the public and researchers, also myself down the line.

## The first five minutes

I am hoping that within the The first 5 minutes of someone using this tool: they're able to write notes on some of the scientific experiments they're running, come up with some judgments about their initial results, and then ultimately, hopefully, be able to connect them to Zotero-type-organized readings or articles that they've done for previous research. I'm hoping that ultimately someone will be able to first make their own interpretation, but then further augment it with other resources and tools available to them.

## What I want to be told I'm wrong about

I'm hoping people can tell me about aspects of BenchCraft that frankly don't work. I don't want to be building something that other people don't use, so I want to make sure that every tool or feature is necessary. I just want it to be something that makes people better scientists and hopefully makes me a better one too.

## What this isn't

This will go through many iterations, but this is not an end-all replacement for every single scientific tool you're going to use. Rather, I'm hoping that this is kind of a good hub or home for scientists as they develop their own skills.

## Voice memos and connectors

I personally do a lot of work in voice memos. I think it's easier to sometimes voice-to-text transcribe. Speaking with a lot of fellow scientist friends, they mention a lot of times they're wearing gloves, so typing is not really fun. That was my goal for including voice memos and making sure that we have secure storage of transcripts, especially that Benchcraft itself will never summarize a voice note.

I think that's potentially a future consideration I can do. This matters to me because privacy and security are utmost. I think the IP is especially very important to science. If you want to further augment it with other agents, then you can bring in connectors and different things like that, but it is never folded directly into the thing I'm going to be building.

## Where your data goes

- Your notebook, files and data stay on your computer. Nothing is sent to a model unless you
  ask for it.
- Literature search sends only your search terms to Europe PMC.
- Papers linked to an entry and answers from your own connectors are shown to you, never
  passed to the challenge.
- Calendar links stay on your Mac.
- Asking someone to check a claim makes a Gmail draft. You read it and send it yourself.

## Good to know

- Drag entries into a folder in the sidebar to group them.
- Logging a reagent while an entry is open records the use against that entry and
  subtracts it from stock.
- Calibration uses the Brier score: 0 is perfect, 0.25 is a coin flip.
- University Outlook that won't connect directly: in Outlook on the web go to Settings,
  Calendar, Shared calendars, Publish a calendar, and paste the ICS link under Calendars.
- Reusing a solvent bottle for waste: cross out the original label before applying the
  waste label.
- Outside services reach Benchcraft through the connectors on your Claude account. Add the
  lab's connector there, and it will show up here.

Templates for a new experiment:

| Template | For |
|---|---|
| Blank | Nothing preset |
| Cell or organoid culture | Differentiations, passaging, encapsulation: anything with a line and a timepoint |
| Bench assay | Westerns, qPCR, ELISA, staining: anything with plates, replicates and a standard |
| Materials and rheology | Hydrogels, scaffolds, mechanical characterisation |
| Sequencing analysis | scRNA-seq, bulk RNA-seq: anything where the run must be reproducible |
| Model or method run | Training, benchmarking, parameter sweeps |

## Licence

MIT.
