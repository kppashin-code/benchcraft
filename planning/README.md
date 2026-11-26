# Planning

How Benchcraft goes from an app on one computer to a website other people sign in to. Each
file is one decision. Open items are marked `[TODO]`; when one is done, tick it and note
what was decided.

| File | Decides |
|---|---|
| [sign-in.md](sign-in.md) | how people sign in, and what "sign in with Claude" can and cannot do |
| [database.md](database.md) | where records and files live once there is more than one person (Supabase) |
| [ai.md](ai.md) | whose Claude account pays for each model call |
| [hosting.md](hosting.md) | where the website runs |
| [connectors.md](connectors.md) | Google Drive, Gmail, Calendar and Zotero, which the claude.ai version had |

## Where things stand (2026-11-26)

- There is one app: the website in `web/`, served by `benchcraft/app.py` at
  http://localhost:8000. Its logic runs in the browser.
- The server gives it four things (`benchcraft/web.py`): records, files, model calls and
  the page. Records and files are in `benchcraft-web.db` and `data/web-assets/` on this
  computer. Nobody signs in; there is one notebook.
- Model calls use the Claude plan signed in on this computer (`claude auth login`), or an
  Anthropic API key a person pastes in Settings.
- The claude.ai artifact and its install plugin were removed; git history has them.

## Order

1. [TODO] Sign-in and the database together, since accounts decide whose records are whose
   ([sign-in.md](sign-in.md), [database.md](database.md)).
2. [TODO] Model calls for people who are not you ([ai.md](ai.md)). Must be settled before
   anyone else gets a link: today the server answers on your Claude plan for whoever
   reaches it.
3. [TODO] Hosting ([hosting.md](hosting.md)).
4. [TODO] Onboarding: the welcome page becomes the first-run flow, including the palette
   and theme choices (the colours are tokens in `web/benchcraft.css`, so a person's choice
   is a set of token overrides).
5. [TODO] Connectors, one at a time ([connectors.md](connectors.md)).
