# Hosting

## What has to run

- **The page** (`web/`): static files, no build step.
- **Records, files, sign-in**: Supabase, once [database.md](database.md) is done.
- **Model calls**: either the browser calls Anthropic directly with the person's key, or a
  small server or edge function forwards them ([ai.md](ai.md)).

## Two shapes

| Shape | Runs | Good | Costs |
|---|---|---|---|
| Static site + Supabase | `web/` on a static host (Cloudflare Pages, Netlify, Vercel, GitHub Pages); Supabase for data | free tiers, nothing to keep running, scales by itself | the FastAPI server is retired; anything it still does must move to the browser or a Supabase Edge Function |
| FastAPI server + Supabase | `benchcraft/app.py` on Fly.io, Render or Railway; Supabase for data | keeps the Python pieces (PDF and data-file parsing, the `claude` CLI for your own use) | a server to pay for and keep up |

**Recommendation:** static site + Supabase. The app's logic already runs in the browser, so
the server only exists today to hold records and forward model calls.

## TODO

- [TODO] Pick the static host, and a domain.
- [TODO] Keep a local mode for yourself: `./run.sh` with the `claude` CLI on your plan,
  pointed at the same Supabase project or at the local SQLite file.
- [TODO] Content Security Policy for the page: allow only the pinned CDNs it loads
  (Google Fonts, cdnjs, jsDelivr, unpkg) plus Supabase and the Anthropic API.
- [TODO] Error reporting, so a failure someone hits reaches you.
