# Connectors

The claude.ai version reached outside tools through each person's claude.ai connectors. The
website has none of those, so these features currently say they are not connected yet:

| Feature | Used for | Website route |
|---|---|---|
| Google Calendar | the day strip on Today, holding maker time | Google OAuth (same client as sign-in), Calendar API. Until then: add a .ics file. |
| Google Drive | "Share to Drive", data files from Drive, saving slides | Google OAuth, Drive API with the `drive.file` scope (only files Benchcraft made or was given) |
| Gmail | drafting a note to the lab manager when vials run low, claim challenges by email | Google OAuth with `gmail.compose`, or simply a `mailto:` link with the draft filled in |
| GitHub | figures from a repository | GitHub OAuth app, read-only |
| Zotero | papers from your library | Zotero web API key in Settings |

## TODO

- [TODO] Hide or relabel the buttons for features that are not connected, so nothing
  offers an action that can only fail ("Share to Drive" is still shown on entries).
- [TODO] Gmail first as a `mailto:` link: no OAuth, works today.
- [TODO] Google Calendar and Drive together, after Google sign-in exists.
- [TODO] Zotero web API key in Settings.
- [TODO] GitHub last.
