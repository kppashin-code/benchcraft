# Sign-in

## The wish

People sign in with their Claude account, and Benchcraft uses that account: their plan for
model calls, and what they already have in Claude.

## What is possible

As far as we know (check again before building, see the TODO below):

- **Anthropic offers no "Sign in with Claude" for other websites.** There is no public OAuth
  that lets a third-party site identify a Claude user, call the model on their Pro or Max
  plan, or read their claude.ai projects, chats or connectors.
- Anthropic's terms do not allow a third-party product to take a person's claude.ai
  credentials, or route requests through their Free, Pro or Max plan. Products built on
  Claude are expected to use API keys.
- The claude.ai artifact was the one route where each person's own plan paid for their
  calls, because it ran inside claude.ai. Choosing website-only gives that up.

So a Claude account cannot be the website's sign-in. Sign-in has to come from somewhere
else, and "use my Claude" means "paste my API key" (see [ai.md](ai.md)).

## Options

| Option | Good | Costs |
|---|---|---|
| Supabase Auth, Google sign-in | one click for most researchers; the same Google grant can later cover Drive and Calendar ([connectors.md](connectors.md)) | a Google Cloud OAuth client and consent screen |
| Supabase Auth, email magic link | no passwords, works for any university address | emails can land in spam; Supabase's built-in mailer is rate-limited, so a sending service is needed past a handful of users |
| Both | people pick | slightly more setup |

**Recommendation:** Supabase Auth with Google and email magic link. It comes with the
database ([database.md](database.md)), so a person's identity and their rows are tied
together by row-level security instead of by our own code.

## What changes in the app

- A signed-out visitor sees a short landing page with "Continue with Google" and "Email me
  a link". Signed in, they get the app as it is now.
- `web/lib/store.js` gets a `supabaseStore` next to `serverStore`, with the same four calls
  (`all`, `put`, `patch`, `remove`). Nothing above it changes.
- The sidebar footer shows who is signed in, and Settings gets "Sign out".

## TODO

- [TODO] Re-check Anthropic's current policy on third-party sign-in and consumer plans
  before ruling it out for good. Link the page you checked here.
- [TODO] Create the Supabase project (you, on your own account) and add its URL and anon
  key to a local `.env` (never committed).
- [TODO] Google Cloud: OAuth client, consent screen, redirect URL from Supabase.
- [TODO] Decide whether email sign-in is in from day one; if so, pick a sender.
- [TODO] Landing page design, following DESIGN.md.
- [TODO] Move the existing notebook into the first account (one-off import of
  `benchcraft-web.db`).
