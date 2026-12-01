# Desktop app and public release

Goal: Benchcraft as a downloadable app, shipped the way Handy
(https://github.com/cjpais/handy) is: a public repository, a README in the same shape, and a
github.io page with download links and the source. More context to come; open items are
`[TODO]`.

## The three deliverables

1. **Website on github.io.** Download links, a link to the source, and the reasoning behind
   Benchcraft reframed for people who have never seen it. The repository already has a
   `gh-pages` branch to start from.
2. **Benchcraft itself.** The desktop app, with a choice of AI: Claude, ChatGPT, Gemini and
   others, plus figure generation.
3. **The GitHub repository.** Public, with a README laid out like Handy's.

## How the app would be built

Handy is a Tauri app: a Rust shell around a web page. Benchcraft fits that shape well,
because its page (`web/`) already holds the app's logic and only needs four things from
underneath it: records, files, model calls and the page itself (`benchcraft/web.py`).

| Today (Python server) | In the desktop app (Rust, Tauri) |
|---|---|
| records in `benchcraft-web.db` | the same SQLite file, through Rust commands |
| files in `data/web-assets/` | the app's data folder |
| model calls through the `claude` CLI or a key | each provider called with the person's own key; the `claude` CLI still usable on a Mac that has it |
| Zotero read from `~/Zotero/zotero.sqlite` | the same, read-only, from Rust |
| voice transcription (mlx-whisper, not installed) | whisper in Rust, as Handy does it, so recording works offline |
| PDF and data-file parsing in Python | the parts still needed move to the page or to Rust |

`web/lib/platform.js` is the only file in the page that knows what is underneath, so the
page itself barely changes.

This changes the earlier plans: a desktop app keeps each person's notebook on their own
computer, so sign-in and Supabase ([sign-in.md](sign-in.md), [database.md](database.md))
are only needed later, for sync or sharing.

## AI providers

- [TODO] A provider setting (Claude, ChatGPT, Gemini, and a local model later), each with
  the person's own key, stored in the system keychain.
- [TODO] One request shape in `platform.js`; each provider translates it. Prompts that
  depend on Claude's behaviour are tested on each provider before it is offered.
- [TODO] Figure generation: decide what it means (code that plots your data, which works
  with any provider, or image models). See feedback items S11 and S12 from the
  30 November 2026 tester round (kept off the repository).

## What Handy does (v0.10.2, MIT)

- **README:** title, one badge, a bold one-line tagline, a short paragraph. Then: Why
  Handy? (four bullets), How It Works (four steps), Quick Start (Installation, with brew,
  winget and apt; Development Setup links to `BUILD.md`), Known Issues, Verify Release
  Signatures, Troubleshooting, Contribute, Related Projects, License. No screenshots.
  The name and logo are excluded from the MIT licence.
- **Release:** `release.yml` is started by hand. It reads the version from
  `tauri.conf.json`, makes a draft release, and `tauri-apps/tauri-action@v0` builds,
  signs, notarises and uploads to it: dmg and app.tar.gz (macOS arm64 and x86_64), msi and
  setup.exe (Windows), deb, rpm and AppImage (Linux).
- **Signing:** macOS uses a Developer ID certificate held in secrets (`APPLE_CERTIFICATE`,
  `APPLE_ID`, `APPLE_TEAM_ID`, ...) with hardened runtime; Windows uses Azure Trusted
  Signing. Needs an Apple Developer account ($99 a year) before a Mac download opens
  without a warning.
- **Auto-update:** `tauri-plugin-updater` with a minisign key, reading
  `releases/latest/download/latest.json` from GitHub.
- **Voice:** whisper through the `transcribe-cpp` crate (Metal on Apple Silicon). Models
  are downloaded on first use, not bundled; only a 1.2 MB voice-detection model ships.
  Microphone permission: `NSMicrophoneUsageDescription` in `Info.plist` plus the
  microphone entitlements, asked for during onboarding.
- **Plugins:** opener, store, dialog, fs, single-instance, updater, autostart,
  macos-permissions.

## Steps

- [x] Install Rust and the Tauri prerequisites on this Mac (2026-11-30, Rust 1.100).
- [x] Tauri 2 app in `src-tauri/`, from the `desktop` branch (merged 2026-11-30): it starts
  the Python server, frozen with PyInstaller (`npm run server`), on a free port on
  127.0.0.1 and shows it in its own window. The notebook lives in the app's data folder
  (`~/Library/Application Support/io.github.kppashincode.benchcraft/`), separate from the
  one `./run.sh` uses. Opening it twice brings the open window forward.
- [x] Release workflow (`.github/workflows/release.yml`): a version tag builds macOS (Apple
  Silicon and Intel), Windows and Linux installers into a draft release. Not yet run.
- [x] Microphone permission text in `src-tauri/Info.plist`.
- [TODO] Links that open outside the app (papers, GitHub) go through the opener plugin.
- [TODO] Fonts bundled in `web/` instead of loaded from Google Fonts, so the app works offline.
- [x] Read Handy's repository (2026-11-30). What we take from it is under "What Handy
  does" below.
- [TODO] Later, if the frozen server proves too heavy: records and files served from Rust
  instead of `benchcraft/web.py`.
- [TODO] Auto-update (`tauri-plugin-updater`, as Handy does).
- [TODO] Provider choice and keys.
- [TODO] Voice recording and transcription in Rust.
- [TODO] Builds for macOS first (signed and notarised), then Windows and Linux, through a
  GitHub Actions release workflow.
- [TODO] README in Handy's shape.
- [TODO] github.io page with downloads and the reasoning.
- [TODO] **Before making the repository public:** check the whole git history for keys,
  personal data and anything private, and choose the licence (the README says MIT).
