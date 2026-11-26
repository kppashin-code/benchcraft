# Database

## Now

`benchcraft/web.py` keeps every record in one SQLite table, `records(kind, id, data)`, with
`data` as JSON, plus uploaded files in `data/web-assets/`. Records of the locked kinds
(`commitment`, `challenge`, `response`, `resolution`, `claim_event`) can be written once and
never changed or removed; the server enforces it as well as the page.

That shape was chosen so it moves to a hosted database without touching the app: the page
only ever asks for "all my records", "put this record" and "remove this record".

## Proposed: Supabase

Postgres, sign-in and file storage in one place, with a free tier. Check the current limits
before relying on them; when last looked at they were about 500 MB of database and 1 GB of
files per project, and a free project pauses after a week without use.

### Tables

```sql
create table records (
  user_id uuid not null references auth.users on delete cascade,
  kind    text not null,
  id      text not null,
  data    jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);
alter table records enable row level security;

create policy "own records, read"   on records for select using (auth.uid() = user_id);
create policy "own records, add"    on records for insert with check (auth.uid() = user_id);
-- Locked kinds are written once: no update or delete policy matches them.
create policy "own records, change" on records for update
  using (auth.uid() = user_id and kind not in ('commitment','challenge','response','resolution','claim_event'));
create policy "own records, remove" on records for delete
  using (auth.uid() = user_id and kind not in ('commitment','challenge','response','resolution','claim_event'));
```

Files go in a private Storage bucket, `assets`, under `<user_id>/<asset id>`, with a policy
that each person reads and writes only their own folder. `/_blob/<id>` becomes a short-lived
signed URL.

### In the app

- `web/lib/store.js`: add `supabaseStore(onChange)` with `all`, `put`, `patch`, `remove`,
  using `@supabase/supabase-js` from a pinned CDN URL.
- `web/lib/platform.js`: `assets.upload` and `assets.delete` go to Storage.
- Realtime (optional, later): subscribe to `records` so two open tabs stay in step.

## TODO

- [TODO] Create the Supabase project and run the SQL above.
- [TODO] Write `supabaseStore` and the Storage-backed `assets`, behind the same interface.
- [TODO] A one-off import from `benchcraft-web.db` and `data/web-assets/` into the first
  account.
- [TODO] Decide whether the FastAPI server stays (see [hosting.md](hosting.md)); with
  Supabase it only has to answer model calls.
- [TODO] Backups: Supabase's free tier keeps none you can restore yourself, so add a nightly
  export or the notebook's own "export everything" before real data goes in.
- [TODO] The old SQLite schema in `benchcraft/db.py` and the `/api/...` routes in
  `benchcraft/app.py` serve nothing now. Remove them once `local_mcp.py` is moved off them.
