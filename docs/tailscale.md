# Phone and laptop with Tailscale

How to open the Benchcraft notebook on your laptop from your phone, over your own private
Tailscale network (a "tailnet"). Nothing goes through an app store and nothing is put on the
public internet.

## Read this first

- **Benchcraft listens on 127.0.0.1 only.** The development server (`./run.sh`) uses port
  8000; the desktop app picks a free port each time it starts. Neither listens on any other
  network interface, and this guide does not change that.
- **Use `tailscale serve`, never Funnel.** `tailscale serve` passes requests from devices in
  your tailnet to 127.0.0.1 on the laptop. Tailscale Funnel puts a service on the public
  internet. Do not run `tailscale funnel` for Benchcraft: the notebook has no sign-in, and model
  calls are answered on your own AI plan for whoever reaches the server.
- **Everyone in your tailnet can reach it.** Keep the tailnet to your own devices, or limit
  access with Tailscale's access controls, which apply to `tailscale serve` too.
- **It may not open yet.** The server only accepts requests addressed to `127.0.0.1` or
  `localhost` (`benchcraft/app.py`, a guard against DNS rebinding). If Tailscale passes the
  phone's address for the laptop (`<laptop>.<tailnet>.ts.net`) through to the server, the phone
  sees `Invalid host header`. Accepting that name is a code change that needs the owner's
  agreement; it has not been made. See [Troubleshooting](#troubleshooting).

## What you need

- The laptop running Benchcraft, with a terminal.
- A phone (iPhone or Android).
- One Tailscale account, used on both.

## Steps

1. **Install Tailscale on the laptop.** Download it from https://tailscale.com/download and
   sign in. On a Mac you can also use `brew install --cask tailscale`.
2. **Install Tailscale on the phone** from the same download page, and sign in with the same
   account, so both devices are in the same tailnet.
3. **Check both are connected.** On the laptop run:

   ```bash
   tailscale status
   ```

   Both devices should be listed. Note the laptop's name in the first column.

4. **Start Benchcraft on the laptop** with the development server, which has a fixed port:

   ```bash
   ./run.sh
   ```

   Check it opens at http://localhost:8000 on the laptop.

5. **Share it inside the tailnet:**

   ```bash
   tailscale serve --bg http://127.0.0.1:8000
   ```

   The first time, Tailscale may ask you to turn on HTTPS certificates for your tailnet; follow
   the link it prints. `--bg` keeps the share running after you close the terminal, until you
   turn it off.

6. **Find the address:**

   ```bash
   tailscale serve status
   ```

   It shows an address like `https://<laptop>.<tailnet>.ts.net`.

7. **Open that address on the phone**, in Safari or Chrome, with Tailscale switched on. To keep
   it handy, use the browser's "Add to Home Screen".

## Turning it off

```bash
tailscale serve reset
```

This removes every `tailscale serve` share on the laptop. Check with `tailscale serve status`.

## Troubleshooting

- **`Invalid host header` on the phone.** The server refused the tailnet name (see "Read this
  first"). There is no safe workaround without a code change; do not make the server listen on
  other interfaces.
- **The page does not load at all.** Check that Tailscale is on in the phone, that both devices
  appear in `tailscale status`, and that http://localhost:8000 still opens on the laptop.
- **It worked, then stopped.** The laptop went to sleep, or `./run.sh` was stopped. The share
  itself stays until you reset it.
- **The desktop app instead of `./run.sh`.** The app's port changes on every start, so the share
  would need to be set up again each time. Use `./run.sh` for now. Note that the two keep
  separate notebooks (see the README).

## Checked against

The commands follow Tailscale's documentation as read on 6 December 2026:
https://tailscale.com/kb/1242/tailscale-serve and https://tailscale.com/kb/1312/serve. Those
pages document the target forms (a port, `localhost:<port>` or `http://127.0.0.1:<port>`), the
`--bg` flag, `tailscale serve status`, `tailscale serve reset`, and that Serve needs HTTPS
certificates turned on. They do not say whether the original address (the Host header) is
passed through to Benchcraft, which is why the `Invalid host header` case is listed above. None
of this has been tried on a phone yet.
