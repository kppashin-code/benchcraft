# Planning

## The target (agreed 2026-11-30)

Benchcraft is a free app you download, like Handy: a lab notebook that helps scientists
form their own view first, then test it against AI, the literature and their peers.

- **Find and install.** A github.io page with the reasoning, a download button and the
  source. Mac first, then Windows and Linux. The notebook lives on your computer; no
  account.
- **First launch.** Wet lab, dry lab or both; whether figures live in GitHub; which AI
  (Claude, ChatGPT, Gemini) with your own key. Zotero is found on its own.
- **Every day.** Today (what needs you, maker and manager time), the Notebook (write,
  speak or annotate an observation from one place, your reading before the AI's), papers
  and figures from Zotero and GitHub, the decision graph of runs, and a weekly supervisor
  brief that becomes slides in your lab's template.
- **AI can be switched off.** When on, it challenges and adds; it never does the science.
- **How it feels.** Simple and sleek, everything works, nothing is hard to look at or
  overwhelming, and it is obvious what to do on every screen. Every UI change is shown as
  a mockup and agreed before it is built.

Not a website you sign in to (that is a later option, for sync or sharing), and not a
replacement for every scientific tool.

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
| [desktop-app.md](desktop-app.md) | Benchcraft as a downloadable app like Handy, a public repository, a github.io page, more AI providers |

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
