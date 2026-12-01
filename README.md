# Benchcraft

Benchcraft is a tool that enables high-friction, productive science.

I had a lot of conversations recently about building with autonomy in mind, specifically regarding the balance between judgement and reckoning, especially how judgement is something that we have to establish for ourselves outside of algorithms (akin to taste). Meanwhile, reckoning can be easily duplicated by AI in rote tasks. The ultimate goal of LLMs is to help augment our human abilities, not replace them and weaken our capacities; thus, Benchcraft is a tool that enables scientists to form their view first, then entertain alternative arguments (from LLMs, alternative literature, peers, etc.)

This repo is for the public and researchers, also myself down the line.

## Running it

Benchcraft is one website: the page in `web/`, served by `benchcraft/app.py`.

```bash
./run.sh
```

Then open http://localhost:8000. Your notebook is kept in `benchcraft-web.db` and
`data/web-assets/`. To try it with sample data, choose the example project on the welcome page.

The AI uses your Claude or ChatGPT plan, signed in under Settings, AI. Benchcraft keeps
these sign-ins in `~/.benchcraft/accounts`, apart from the `claude` and `codex` commands' own,
so signing out in Benchcraft leaves them signed in. To use an API
key instead, paste it under Settings, AI in the app, or start the server with
`ANTHROPIC_API_KEY` set. Optional settings: `BENCHCRAFT_BACKEND` (`claude-code` or `api`),
`BENCHCRAFT_MODEL`, `BENCHCRAFT_CLI_MODEL`, `BENCHCRAFT_CLI_TIMEOUT`.

To open it as a desktop app instead (needs Rust, https://rustup.rs, and Node):

```bash
npm install
npm run server
npx tauri dev
```

`npm run server` packs the Python server into `src-tauri/server/`; the app starts it and keeps
its own notebook in the app's data folder. `npm run app` builds the installers. Plans are in
`planning/`.

```bash
brew install ffmpeg
./.venv/bin/pip install -r requirements-voice.txt
```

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
