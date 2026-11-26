# Model calls

## Now

`POST /api/web/sample` in `benchcraft/web.py` answers every model call. It uses, in order:

1. the person's own Anthropic API key, if they pasted one in Settings (kept in their
   browser, sent with each call, never stored on the server);
2. otherwise the server's backend from `benchcraft/llm.py`: the `claude` CLI signed in on
   this computer (your Pro plan), or `ANTHROPIC_API_KEY` if that is set.

## The constraint

A Pro or Max plan covers its owner's own use. It cannot pay for other people's calls on a
website (see [sign-in.md](sign-in.md)). So the moment anyone else can reach the server,
step 2 must stop answering for them.

## Options for other people

| Option | Who pays | Notes |
|---|---|---|
| Bring your own key | each person | what Settings already does. Free to run; some researchers will not have a key. |
| Your key, with limits | you | per-person monthly cap, needs accounts first. Simple for users, open-ended cost for you. |
| Plans | them, through you | a paid tier that covers the calls. Needs billing (Stripe) and accounts. |

**Recommendation:** bring-your-own-key at launch, since it needs nothing new. Revisit
"your key, with limits" once there are accounts and you know the cost per active person.

With Supabase and bring-your-own-key, the browser can call Anthropic directly (the key
never leaves the person's browser), so the server would not be needed for model calls at
all. That also removes the risk of the server answering on your plan for someone else.

## TODO

- [TODO] Before sharing the site with anyone: make the server refuse model calls that have
  no key, unless they come from you (signed in as the owner, or from this computer).
- [TODO] Decide bring-your-own-key only, or add a capped shared key later.
- [TODO] Onboarding: explain what the AI does and ask for a key there, with a link to the
  Anthropic console. Everything else works without one.
- [TODO] Pick the default model for API calls (`BENCHCRAFT_MODEL`), and say in Settings
  which model is used.
