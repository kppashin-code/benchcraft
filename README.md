<div align="center">

# Benchcraft

**A lab notebook on your own computer: your reading of the results first, then the AI argues with you.**

[kppashin-code.github.io/benchcraft](https://kppashin-code.github.io/benchcraft/)

[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)
[![Platforms: macOS, Windows, Linux](https://img.shields.io/badge/platforms-macOS%20%C2%B7%20Windows%20%C2%B7%20Linux-lightgrey.svg)](#platforms)
[![Download: v0.1.0](https://img.shields.io/badge/download-v0.1.0-blue.svg)](https://github.com/kppashin-code/benchcraft/releases/latest)

</div>

Benchcraft is a tool that enables productive science at no cost. You write your notes and your
reading of the results first; then, if you want, the AI you already pay for (Claude or ChatGPT)
argues with you.

## Why Benchcraft?

- **Judgement first.** You form your own view, then test it against AI, the literature and your
  peers. The AI challenges and adds; it never does the science.
- **Your data stays on your computer.** Nothing goes to a model unless you ask.
- **Gloves on.** Talk to it at the bench; it transcribes on your Mac.
- **A home, not a replacement.** A hub for scientists as they develop their own skills, not a
  substitute for every scientific tool.

The full reasoning, including what this isn't and what we want to be told we are wrong about, is
in [docs/why.md](docs/why.md). Tell us what doesn't work: every feature should earn its place.

## How it works

1. **Write** a notebook entry: bench notes, protocols, figures, data, reading and claims.
2. **Read** your results and write down your interpretation before anything else.
3. **Challenge** it, if you want, with your own Claude or ChatGPT plan, the literature and your
   peers.
4. **Keep track** of the lab work around the experiments on the to-do board, Today and Week.

Also in the app:

- **Voice.** It transcribes on your Mac and can add notes, to-dos and entries, or move to-dos
  along the board, for you. Benchcraft never summarises a voice note.
- **Literature and Zotero**, linked to the entry they belong to.
- **Templates** for a new experiment:

  | Template | For |
  |---|---|
  | Blank | Nothing preset |
  | Cell or organoid culture | Differentiations, passaging, encapsulation: anything with a line and a timepoint |
  | Bench assay | Westerns, qPCR, ELISA, staining: anything with plates, replicates and a standard |
  | Materials and rheology | Hydrogels, scaffolds, mechanical characterisation |
  | Sequencing analysis | scRNA-seq, bulk RNA-seq: anything where the run must be reproducible |
  | Model or method run | Training, benchmarking, parameter sweeps |

### Where your data goes

- Your notebook, files and data stay on your computer. Nothing is sent to a model unless you
  ask for it.
- Literature search sends only your search terms to Europe PMC.
- Papers linked to an entry are shown to you, never passed to the challenge.
- Calendar links stay on your Mac.
- Asking someone to check a claim makes a Gmail draft. You read it and send it yourself.

### Good to know

- Drag entries into a folder in the sidebar to group them.
- Logging a reagent while an entry is open records the use against that entry and subtracts it
  from stock.
- Calibration uses the Brier score: 0 is perfect, 0.25 is a coin flip.
- Reusing a solvent bottle for waste: cross out the original label before applying the waste
  label.

## Quick start

### Platforms

| | Now | Later |
|---|---|---|
| macOS 11 or newer (Apple silicon and Intel) | Installer below | A signed, notarised download |
| Windows 10 and 11 (64-bit) | Installer below | A signed download |
| Linux (x86-64) | AppImage, .deb and .rpm below | ARM builds |

### Download

Pick your computer. These are the v0.1.0 installers, built from this repository by
[the release workflow](.github/workflows/release.yml); every file is also on the
[releases page](https://github.com/kppashin-code/benchcraft/releases/latest).

| Platform | Download |
|---|---|
| macOS, Apple silicon | [Benchcraft_0.1.0_aarch64.dmg](https://github.com/kppashin-code/benchcraft/releases/download/v0.1.0/Benchcraft_0.1.0_aarch64.dmg) |
| macOS, Intel | [Benchcraft_0.1.0_x64.dmg](https://github.com/kppashin-code/benchcraft/releases/download/v0.1.0/Benchcraft_0.1.0_x64.dmg) |
| Windows, installer | [Benchcraft_0.1.0_x64-setup.exe](https://github.com/kppashin-code/benchcraft/releases/download/v0.1.0/Benchcraft_0.1.0_x64-setup.exe) |
| Windows, MSI | [Benchcraft_0.1.0_x64_en-US.msi](https://github.com/kppashin-code/benchcraft/releases/download/v0.1.0/Benchcraft_0.1.0_x64_en-US.msi) |
| Linux, most distributions | [Benchcraft_0.1.0_amd64.AppImage](https://github.com/kppashin-code/benchcraft/releases/download/v0.1.0/Benchcraft_0.1.0_amd64.AppImage) |
| Linux, Debian and Ubuntu | [Benchcraft_0.1.0_amd64.deb](https://github.com/kppashin-code/benchcraft/releases/download/v0.1.0/Benchcraft_0.1.0_amd64.deb) |
| Linux, Fedora and RHEL | [Benchcraft-0.1.0-1.x86_64.rpm](https://github.com/kppashin-code/benchcraft/releases/download/v0.1.0/Benchcraft-0.1.0-1.x86_64.rpm) |

There is no App Store version. The builds are not code-signed yet, so the operating system asks
the first time you open Benchcraft:

- **macOS:** drag Benchcraft to Applications. The first time, open Terminal and run
  `xattr -dr com.apple.quarantine /Applications/Benchcraft.app`, then open it normally.
  Until the builds are notarised macOS calls the download "damaged and can't be opened",
  and right-click then **Open** does not clear that; removing the quarantine flag does.
- **Windows:** SmartScreen shows a blue panel; choose **More info**, then **Run anyway**.

### Build it yourself

You do not need this if you downloaded an installer above. These steps work on any Mac, from a
fresh machine. Run them in Terminal from the repository folder. Each one is safe to run again.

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
   git clone https://github.com/kppashin-code/benchcraft.git && cd benchcraft
   ```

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

**With agentic assistance** (Claude Code or similar running these steps): run the steps in order
and stop at the first one that fails; report its last lines of output rather than working around
it. Do not sign in to anything, paste keys or change macOS security settings for the person: the
AI sign-in happens inside the app, under Settings, AI, and is theirs to do. `npm run server`
prints a warning, not an error, when voice or Google sign-in pieces are missing; the app still
opens.

### Development setup

The app is one website, the page in `web/`, served by `benchcraft/app.py`. While working on it
you can skip the desktop build and use a browser:

```bash
./run.sh
```

Then open http://localhost:8000. This notebook is kept in `benchcraft-web.db` and
`data/web-assets/` in the repository folder, separate from the desktop app's. To try it with
sample data, choose the example project on the welcome page.

`npm run app` builds the installers; a version tag builds them for every platform we support
into a draft release. Plans are in `planning/`, the design standard in `DESIGN.md`.

## Integrations

| Service | What it does | How to connect |
|---|---|---|
| Claude | Challenges your reading and answers the app's model calls | Sign in with your Claude plan under Settings, AI, or paste an Anthropic API key there |
| ChatGPT | The same, on your ChatGPT plan | Sign in under Settings, AI, or paste an OpenAI API key there |
| Google | Calendar on Today; Gmail drafts when you ask someone to check a claim | Settings, Connections. One-time setup: [planning/connections-setup.md](planning/connections-setup.md) |
| Zotero | Papers from your library, linked to entries | Found on its own when the Zotero app is on your computer; otherwise paste a Zotero web API key in Settings |
| GitHub | Figures from a repository | Settings, Connections |

- Benchcraft keeps AI sign-ins in `~/.benchcraft/accounts`, apart from the `claude` and `codex`
  commands' own, so signing out in Benchcraft leaves them signed in.
- You can also start the server with `ANTHROPIC_API_KEY` set. Optional settings:
  `BENCHCRAFT_BACKEND` (`claude-code` or `api`), `BENCHCRAFT_MODEL`, `BENCHCRAFT_CLI_MODEL`,
  `BENCHCRAFT_CLI_TIMEOUT`.
- Outside services reach Benchcraft through the connectors on your Claude account. Add the lab's
  connector there, and it will show up here.
- University Outlook that won't connect directly: in Outlook on the web go to Settings,
  Calendar, Shared calendars, Publish a calendar, and paste the ICS link under Calendars.

## Phone and laptop with Tailscale

To open the notebook on your laptop from your phone, over your own private Tailscale network
and with no App Store, follow [docs/tailscale.md](docs/tailscale.md). It uses `tailscale serve`,
which stays inside your tailnet. Never use Tailscale Funnel with Benchcraft: it would put the
notebook on the public internet.

## Known issues and current limitations

- **No download yet.** The v0.1.0 release is a draft; build from source on a Mac.
- **macOS only for now.** Windows and Linux are planned. A signed and notarised Mac download is
  planned too.
- **Two notebooks.** `./run.sh` and the desktop app keep separate notebooks.
- **Google sign-in in testing.** While the Google app is in testing, Google shows an "unverified
  app" screen at sign-in (choose Continue), and a sign-in lasts 7 days before it has to be
  renewed.
- **Fonts need the internet.** The page loads its fonts from Google Fonts; bundling them is
  planned.
- **Phone access is unconfirmed.** The server only answers requests addressed to `127.0.0.1` or
  `localhost`, so opening it through a tailnet name may be refused. See
  [docs/tailscale.md](docs/tailscale.md).

## Troubleshooting

- `xcrun: error` or no `git`: step 1's command line tools are not installed yet.
- `cargo: command not found`: open a new Terminal window after installing Rust, or keep the
  `PATH=...` part of step 4.
- `npm run server` stops at `pywhispercpp`: step 3 did not finish; run it again.
- The window opens blank: quit it and open it again.

## Licence

MIT. Copyright (c) 2026 The Pashin Collective. See [LICENSE](LICENSE).
