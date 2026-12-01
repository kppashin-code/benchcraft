# Setting up Google and GitHub sign-in

Benchcraft signs in to Google and GitHub as an app registered on the maintainer's own accounts. This
is done once. Nothing here is a secret that goes in the repository: the GitHub client ID is public,
and a Google desktop client is treated by Google as public too, but keep both files out of git.

## Google (Calendar and Gmail)

1. Open https://console.cloud.google.com and create a project named `Benchcraft`.
2. APIs & Services, Library: enable **Google Calendar API** and **Gmail API**.
3. Google Auth Platform (OAuth consent screen):
   - Branding: app name `Benchcraft`, a support email.
   - Audience: **External**, publishing status **Testing**. Under Test users, add each Google
     account that will sign in (up to 100).
   - Data access: add the scopes `https://www.googleapis.com/auth/calendar.readonly` and
     `https://www.googleapis.com/auth/gmail.send`.
4. Clients, Create client: application type **Desktop app**, name `Benchcraft desktop`. Create, then
   **Download JSON**.
5. In Benchcraft, Settings, Connections, choose **Set up** next to Google and choose that file. The
   server checks it and keeps it as `~/.benchcraft/google-client.json` (mode 0600). Do not paste
   its contents anywhere.
6. To ship it with the desktop app, so testers only click Sign in, save the same file as
   `desktop/google-client.json` (ignored by git) before `desktop/build-server.sh`; the build bundles
   it when it is there. A client chosen in Settings wins over the shipped one.

While the app is in Testing, Google shows an "unverified app" screen at sign-in (Continue) and a
sign-in lasts 7 days before it has to be renewed. A public release needs Google's verification.

## GitHub

1. github.com, Settings, Developer settings, OAuth Apps, **New OAuth App**.
2. Application name `Benchcraft`; Homepage URL the repository's page; Authorization callback URL
   `http://127.0.0.1` (required by the form, not used).
3. Register, then tick **Enable Device Flow** and Update.
4. Copy the **Client ID** (no client secret is needed) and save it as
   `~/.benchcraft/github-client.json` containing `{"client_id": "<the id>"}`.

## Zotero

Nothing to register. Anyone without the Zotero app on their computer makes a key at
https://www.zotero.org/settings/keys (read access to their library) and pastes it into Settings.
