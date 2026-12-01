"""Sign in with GitHub (device flow) and the token-or-gh choice in helper._gh. No network: HTTP is faked.

Run: .venv/bin/python -m unittest discover -s tests
"""
import json
import os
import stat
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from fastapi import HTTPException

from benchcraft import github_auth as ga, helper, llm


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        root = Path(self.tmp.name)
        self.p_acc = mock.patch.object(llm, "ACCOUNTS", root / "accounts")
        self.p_acc.start()
        self.p_gh = mock.patch.object(ga, "_gh_login", return_value=None)
        self.gh_login = self.p_gh.start()
        self.p_browser = mock.patch.object(ga.webbrowser, "open")
        self.browser = self.p_browser.start()
        ga._PENDING.clear()
        ga._LOGIN.clear()
        helper._OWNER.clear()

    def tearDown(self):
        with ga._LOCK:
            if ga._PENDING:
                ga._PENDING["stop"].set()
            ga._PENDING.clear()
        mock.patch.stopall()
        self.tmp.cleanup()

    def configure(self):
        ga.client_file().parent.mkdir(parents=True, exist_ok=True)
        ga.client_file().write_text(json.dumps({"client_id": "Iv1.fakeclient"}))


class StatusTest(Base):
    def test_not_configured_not_connected(self):
        s = ga.status()
        self.assertEqual(s, {"configured": False, "connected": False, "login": None, "via": None, "pending": None})

    def test_via_gh(self):
        self.configure()
        self.gh_login.return_value = "octo"
        s = ga.status()
        self.assertEqual((s["configured"], s["connected"], s["via"], s["login"]), (True, True, "gh", "octo"))

    def test_via_app_wins_over_gh(self):
        self.configure()
        self.gh_login.return_value = "octo-gh"
        ga._save_token("tok123", "repo")
        with mock.patch.object(ga, "api", return_value={"login": "octo-app"}) as api:
            s = ga.status()
        api.assert_called_once_with("user")
        self.assertEqual((s["via"], s["login"], s["connected"]), ("app", "octo-app", True))

    def test_bad_token_falls_back_to_gh(self):
        ga._save_token("revoked", "repo")
        self.gh_login.return_value = "octo"
        with mock.patch.object(ga, "api", side_effect=RuntimeError("GitHub answered 401")):
            s = ga.status()
        self.assertEqual(s["via"], "gh")


class LoginTest(Base):
    DEVICE = {"device_code": "dev-1", "user_code": "ABCD-1234", "verification_uri": "https://github.com/login/device",
              "expires_in": 900, "interval": 5}

    def test_not_configured_409(self):
        with self.assertRaises(HTTPException) as e:
            ga.login()
        self.assertEqual(e.exception.status_code, 409)
        self.assertEqual(e.exception.detail["code"], "not_configured")

    def test_login_shape_and_pending(self):
        self.configure()
        calls = []

        def post(url, data):
            calls.append((url, data))
            if url == ga.DEVICE_URL:
                return dict(self.DEVICE)
            return {"error": "authorization_pending"}

        with mock.patch.object(ga, "_post_form", side_effect=post), \
             mock.patch.object(ga.threading, "Thread") as thread:
            r = ga.login()
        self.assertEqual(r, {"user_code": "ABCD-1234", "verification_uri": "https://github.com/login/device",
                             "expires_in": 900})
        self.assertEqual(calls[0], (ga.DEVICE_URL, {"client_id": "Iv1.fakeclient", "scope": "repo"}))
        thread.return_value.start.assert_called_once()
        self.browser.assert_called_once_with("https://github.com/login/device")
        pend = ga.status()["pending"]
        self.assertEqual(set(pend), {"user_code", "verification_uri", "expires_at"})
        self.assertEqual(pend["user_code"], "ABCD-1234")
        self.assertNotIn("device_code", json.dumps(ga.status()))
        # A second click while the code is still good gives the same code, no new request.
        with mock.patch.object(ga, "_post_form", side_effect=AssertionError("no new request")):
            self.assertEqual(ga.login()["user_code"], "ABCD-1234")


class PollTest(Base):
    def run_poll(self, answers, expires_in=900):
        sleeps = []
        answers = iter(answers)
        with mock.patch.object(ga, "_post_form", side_effect=lambda url, data: next(answers)):
            out = ga.poll("dev-1", "Iv1.fakeclient", 5, time.time() + expires_in, threading.Event(),
                          sleep=sleeps.append)
        return out, sleeps

    def test_pending_then_success_saves_token_0600(self):
        out, sleeps = self.run_poll([{"error": "authorization_pending"}, {"error": "authorization_pending"},
                                     {"access_token": "gho_secret", "scope": "repo", "token_type": "bearer"}])
        self.assertEqual(out, "ok")
        self.assertEqual(sleeps, [5, 5, 5])
        self.assertEqual(ga.token(), "gho_secret")
        self.assertEqual(stat.S_IMODE(os.stat(ga.token_file()).st_mode), 0o600)

    def test_slow_down_raises_interval(self):
        out, sleeps = self.run_poll([{"error": "slow_down", "interval": 10}, {"error": "slow_down"},
                                     {"access_token": "t", "scope": "repo"}])
        self.assertEqual(out, "ok")
        self.assertEqual(sleeps, [5, 10, 15])

    def test_expired_token(self):
        out, _ = self.run_poll([{"error": "authorization_pending"}, {"error": "expired_token"}])
        self.assertEqual(out, "expired")
        self.assertIsNone(ga.token())

    def test_access_denied(self):
        out, _ = self.run_poll([{"error": "access_denied"}])
        self.assertEqual(out, "denied")

    def test_stops_at_expiry(self):
        out, sleeps = self.run_poll([], expires_in=-1)
        self.assertEqual((out, sleeps), ("expired", []))


class LogoutTest(Base):
    def test_logout_deletes_token(self):
        ga._save_token("gho_secret", "repo")
        helper._OWNER.append("octo")
        self.assertTrue(ga.token_file().exists())
        self.assertEqual(ga.logout(), {"signed_out": True})
        self.assertFalse(ga.token_file().exists())
        self.assertIsNone(ga.token())
        self.assertEqual(helper._OWNER, [])
        self.assertEqual(ga.logout(), {"signed_out": True})  # twice is fine


class HelperGhTest(Base):
    def test_token_used_first(self):
        ga._save_token("gho_secret", "repo")
        with mock.patch.object(ga, "api", return_value={"login": "octo"}) as api, \
             mock.patch.object(helper.subprocess, "run", side_effect=AssertionError("gh must not run")):
            self.assertEqual(helper._gh("user"), {"login": "octo"})
        api.assert_called_once_with("user", "gho_secret")

    def test_gh_without_token(self):
        done = mock.Mock(returncode=0, stdout='{"login": "octo"}', stderr="")
        with mock.patch.object(ga, "api", side_effect=AssertionError("no token, no REST")), \
             mock.patch.object(helper.subprocess, "run", return_value=done) as run:
            self.assertEqual(helper._gh("user"), {"login": "octo"})
        self.assertEqual(run.call_args.args[0][1:], ["api", "user"])

    def test_api_sends_bearer_to_api_github_com(self):
        seen = {}

        class Resp:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return b'[{"name": "r", "full_name": "octo/r", "private": true, "updated_at": "2026-11-01T00:00:00Z", "description": null, "default_branch": "main"}]'

        def urlopen(req, timeout):
            seen["url"], seen["auth"] = req.full_url, req.get_header("Authorization")
            return Resp()

        ga._save_token("gho_secret", "repo")
        with mock.patch.object(ga.urllib.request, "urlopen", side_effect=urlopen):
            out = helper.github_repos()
        self.assertEqual(seen["url"], "https://api.github.com/user/repos?per_page=100&sort=updated&affiliation=owner")
        self.assertEqual(seen["auth"], "Bearer gho_secret")
        self.assertEqual(out, {"repos": [{"name": "r", "full_name": "octo/r", "private": True, "updated": "2026-11-01",
                                          "description": "", "branch": "main"}]})


if __name__ == "__main__":
    unittest.main()
