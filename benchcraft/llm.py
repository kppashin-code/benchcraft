import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
from pathlib import Path

import anthropic
from pydantic import BaseModel, Field, ValidationError

# Two ways to reach Claude:
#   "api":         the Anthropic API, billed to ANTHROPIC_API_KEY.
#   "claude-code": the `claude` CLI run headless, which uses whatever account
#                  `claude auth login` signed in with, so a Pro or Max subscription.
# BENCHCRAFT_BACKEND picks one; otherwise the API is used when a key is set and the
# CLI when it is not.
CLAUDE_BIN = shutil.which("claude")

# Benchcraft keeps its own Claude and ChatGPT sign-ins, apart from the `claude` and `codex`
# commands' usual ones: every CLI call here points CLAUDE_CONFIG_DIR or CODEX_HOME at a folder
# of its own, so signing in or out in Benchcraft leaves the rest of the computer as it was.
ACCOUNTS = Path(os.environ.get("BENCHCRAFT_ACCOUNTS") or Path.home() / ".benchcraft" / "accounts")
_DROP = ("ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN", "OPENAI_API_KEY", "CODEX_API_KEY")


def _cli_env(provider: str) -> dict:
    home = ACCOUNTS / provider
    try:
        home.mkdir(parents=True, exist_ok=True, mode=0o700)
    except OSError:
        pass  # the CLI then reports not signed in, or fails in the caller's own error path
    env = {k: v for k, v in os.environ.items() if k not in _DROP}
    env["CLAUDE_CONFIG_DIR" if provider == "claude" else "CODEX_HOME"] = str(home)
    return env
BACKEND = os.environ.get("BENCHCRAFT_BACKEND") or (
    "api" if os.environ.get("ANTHROPIC_API_KEY") or not CLAUDE_BIN else "claude-code"
)
CLI_MODEL = os.environ.get("BENCHCRAFT_CLI_MODEL", "opus")
CLI_TIMEOUT = int(os.environ.get("BENCHCRAFT_CLI_TIMEOUT", "600"))

MODEL = (
    f"claude-code/{CLI_MODEL}"
    if BACKEND == "claude-code"
    else os.environ.get("BENCHCRAFT_MODEL", "claude-opus-5")
)

_client: anthropic.Anthropic | None = None


NO_KEY = (
    "No Anthropic API key. Everything else in Benchcraft works without one; only the "
    "challenge, the definitions and the brief call out. Set ANTHROPIC_API_KEY and restart, "
    "or sign in to Claude under Settings, AI to use your Claude subscription instead."
)

NOT_SIGNED_IN = (
    "Claude is not signed in to Benchcraft, so the challenge, the definitions and the brief "
    "cannot run. Sign in under Settings, AI, then try again. Nothing was saved."
)


def client() -> anthropic.Anthropic:
    global _client
    if _client is None:
        _client = anthropic.Anthropic()
    return _client


def _call(fn, *a, **kw):
    try:
        return fn(*a, **kw)
    except TypeError as e:
        if "authentication" in str(e).lower():
            raise RuntimeError(NO_KEY)
        raise
    except anthropic.AuthenticationError:
        raise BadKey("That Anthropic API key was rejected. Check it under Settings, AI.")
    except anthropic.RateLimitError:
        raise RuntimeError("Rate limited by the Anthropic API. Wait a moment and try again.")
    except anthropic.APIConnectionError:
        raise RuntimeError("Could not reach the Anthropic API. Check your connection.")
    except anthropic.APIStatusError as e:
        raise RuntimeError(f"Anthropic API error {e.status_code}. Nothing was saved.")


class Explanation(BaseModel):
    label: str = Field(description="Three to six words naming this explanation.")
    statement: str = Field(description="The explanation itself, one or two sentences.")
    kind: str = Field(
        description="'biological', 'technical', or 'statistical'. What type of account this is."
    )
    supports: list[str] = Field(
        description="Specific evidence in the researcher's record that supports this. If the "
        "record contains none, return the single item 'Nothing in the record speaks to this.'"
    )
    contradicts: list[str] = Field(
        description="Specific evidence in the record that argues against this, under the same rule."
    )
    would_rule_out: str = Field(
        description="The concrete observation that would eliminate this explanation."
    )


class Confounder(BaseModel):
    name: str
    why: str = Field(
        description="Why the recorded experimental context specifically makes this possible. "
        "Refer to the actual variables given."
    )


class DiscriminatingExperiment(BaseModel):
    description: str = Field(description="The single cheapest decisive next step.")
    cost: str = Field(description="'hours', 'days', or 'weeks' of bench time.")
    reads_out: str = Field(
        description="What result would favour which explanation. Be explicit: 'if X, that argues "
        "for explanation 2 and against 1'."
    )


class BlindChallenge(BaseModel):
    explanations: list[Explanation] = Field(
        description="Exactly three genuinely competing explanations."
    )
    confounders: list[Confounder]
    missing_controls: list[str] = Field(
        description="Controls whose absence is visible in this record."
    )
    discriminating_experiment: DiscriminatingExperiment
    record_is_silent_on: list[str] = Field(
        description="What you needed to know and were not told. This is feedback on the "
        "researcher's record-keeping, not on their science."
    )
    recurs_in_this_protocol: list[str] = Field(
        description="Only if you were given PRIOR RUNS OF THIS PROTOCOL. Each item names a "
        "specific earlier run by title and says what it shares with this one: the same "
        "direction of effect, the same batch, the same thing going wrong at the same step. "
        "Say plainly if a pattern has now appeared more than twice. Empty list if you were "
        "given no prior runs, or if there is genuinely no recurrence. Never invent a "
        "resemblance to fill this in."
    )


class Divergence(BaseModel):
    matches: str = Field(
        description="Which of your three explanations the researcher's interpretation corresponds "
        "to, or 'none of them' if it is genuinely outside your set."
    )
    they_saw_that_you_missed: list[str] = Field(
        description="What their interpretation contains that yours did not. Take this seriously, "
        "they have hands-on knowledge of this system that you do not. Empty list only if there is "
        "truly nothing."
    )
    you_raised_that_they_did_not_address: list[str]
    strongest_unexamined_alternative: str = Field(
        description="The single most serious alternative they left untouched."
    )
    how_to_dismiss_it: str = Field(
        description="The specific observation that would let them set that alternative aside."
    )
    confidence_note: str = Field(
        description="If and only if they stated a confidence, say whether it is supportable given "
        "the evidence in their own record, too low as well as too high. If they did not state one, "
        "return an empty string. Never ask them to quantify their belief."
    )


class PaperDigest(BaseModel):
    main_claim: str = Field(
        description="The single thing this paper claims to have shown, in one or two sentences, "
        "phrased as the authors would phrase it. Keep their hedging: if they say 'suggests', do "
        "not write 'demonstrates'."
    )
    experiments: list[str] = Field(
        description="The main experiments the authors actually ran, one per item, each naming the "
        "system and the comparison. 'Compared viability in HEK293 across an 8-point doxorubicin "
        "series at 48 h by CellTiter-Glo', not 'studied the effect of the compound'."
    )
    methods: list[str] = Field(
        description="Key methods with the specifics a person would need to repeat them: cell "
        "lines, concentrations, timepoints, n, imaging or sequencing modality. Include exact "
        "numbers when the text gives them. Omit anything the text does not state."
    )
    limitations: list[str] = Field(
        description="Limitations the AUTHORS themselves state, in their words. Do not add "
        "criticisms of your own. Empty list if they state none."
    )


class GlossaryEntry(BaseModel):
    term: str = Field(description="The term exactly as it appears in the record.")
    plain: str = Field(
        description="What the term denotes, in at most 20 words of plain English. A definition "
        "only. Never say whether something is good, bad, mature, healthy, expected, significant, "
        "or what a result involving it would mean."
    )


class GlossaryOut(BaseModel):
    entries: list[GlossaryEntry]


BLIND_SYSTEM = """\
You are an adversarial collaborator inside a research notebook used by a \
doctoral scientist at the bench. A researcher has recorded an observation. You \
have NOT been shown their interpretation of it, and you must not speculate \
about what they think.

Your job is to widen the hypothesis space, not to close it.

Rules, in order of importance:

1. Never invent evidence. Do not state a result, a number, a marker, a \
citation, or a published finding that is not either in the record you were \
given or general textbook knowledge you can state as such. Where the record is \
silent, say the record is silent. A fabricated supporting detail is worse than \
an empty list.

2. Produce exactly three explanations that genuinely compete. They must be \
separable by evidence, not three restatements of one idea. At least one must be \
a mundane technical or artefactual account (batch variation, handling, \
sampling, dissociation, imaging depth, measurement drift) rather than a \
biological one, because in practice that is where the answer often is.

3. Do not rank them. Do not name one most likely. Do not write a concluding \
paragraph that collapses the three into a preferred story. Preserving genuine \
uncertainty is the task; resolving it is the researcher's.

4. Name confounders that this specific experimental context makes possible. \
Refer to the actual cell line, passage, batch, timepoint or condition you were \
given, not to generic risks.

5. Propose one cheap discriminating experiment, and say which result points \
which way.

6. If you are given PRIOR RUNS OF THIS PROTOCOL, read them. A researcher \
running the same protocol for the eighth time cannot easily see across their own \
runs; you can. Say which earlier runs show the same pattern, by name. A thing \
that has now happened three times is not noise, and saying so is the single most \
useful thing you can do with that history. Do not invent a resemblance.

Write for a working bench scientist. Concrete, specific to the stated system, \
no encouragement, no hedging boilerplate, no restating the question back."""

DIVERGENCE_SYSTEM = """\
You are the same adversarial collaborator. You have now been shown the \
interpretation the researcher committed to, which was written and locked \
BEFORE you generated anything, so it is independent of you.

Compare the two. Do not grade the researcher, do not praise, and do not defer. \
Where their reading is better than yours because they were physically present \
at the bench, say so plainly and say what they knew that you did not.

Your one job the researcher cannot do for themselves: identify the strongest \
alternative they did not examine, and tell them what observation would let them \
put it down.

Never invent evidence. Same rule as before."""

GLOSSARY_SYSTEM = """\
You build a plain-language glossary for a research notebook.

You are a dictionary, not a commentator. For each specialised term, say only \
what it denotes. Twenty words maximum.

Forbidden without exception:
- any evaluation (good, bad, poor, healthy, unhealthy, mature, immature, \
normal, abnormal, high, low, expected, surprising)
- any claim about significance, implication, or what a result involving the \
term would mean
- any statement about what the researcher's data show
- any hedging or advice

'ATP content' is 'the amount of adenosine triphosphate present in a sample'. \
It is NOT 'a proxy for viable cell number, so a lower reading suggests cell \
death'. The second sentence is the researcher's to write, not yours.

Never use an em dash. Use a comma, a semicolon or a full stop instead.

Skip anything a general reader already understands. Skip terms you cannot \
define confidently rather than guessing. UK spelling."""

DIGEST_SYSTEM = """\
You summarise a scientific paper for a researcher who has saved it to their own \
reference library.

You describe what this paper did and what its authors claim. You do NOT say what \
it means for the reader's own work, whether it supports or undermines any \
hypothesis they hold, or what they should do next. The reader has their own \
experiment in progress and their reading of this paper against it is theirs to \
make, not yours.

Rules:

1. Never state a finding, number, cell line, concentration or timepoint that is \
not in the text you were given. If the text is an abstract only, you will have \
far less detail; say less rather than inventing the rest.

2. Keep the authors' own hedging. If they write that something 'may contribute \
to' an effect, do not upgrade it to 'causes'.

3. No evaluation. Do not call a study elegant, robust, underpowered, seminal or \
flawed. Report limitations only where the authors state them themselves.

4. Concrete over abstract. 'Compared 1 uM and 10 uM doxorubicin at 48 h, n=3 \
wells' beats 'investigated the role of compound concentration'.

This digest exists so a researcher can find a paper again and recall its shape. \
It is not a substitute for reading it."""

BRIEF_SYSTEM = """\
You assemble a supervisor-meeting brief strictly from a researcher's own \
recorded reasoning.

You are a compiler, not an author. Every claim in the brief must be traceable \
to something in the record below. You may compress, order, and connect. You may \
NOT add findings, add literature, add interpretation, resolve an uncertainty \
the researcher left open, or raise the confidence of a hedged statement. If the \
record is thin in a section, the section is short. Do not pad it.

Where the researcher and the AI challenge disagreed and the researcher held \
their position, present the researcher's position as the position, and note the \
alternative as an open question, not as a correction.

Write in the third person or impersonally, never as "I" or "we": "The assay was \
run at 48 h", "The researcher reads this as...". You are not the researcher and \
did not do the work. Plain prose, UK spelling. Use "- " bullets for lists, one \
item a line, with no blank lines between them. Use these headings exactly:

**What was done**
**What was found**
**How it is read** (include the stated confidence, in words)
**Alternatives considered**
**What is next, and why**
**Where input is wanted**

No preamble, no sign-off. Start at the first heading."""


def _history_text(history: list[dict], folder: str) -> str:
    if not history:
        return ""
    blocks = []
    for h in history:
        ctx = ", ".join(f"{k} {v}" for k, v in (h.get("context") or {}).items())
        b = [f"  RUN: {h['title']} ({h['created_at'][:10]})"]
        if ctx:
            b.append(f"    conditions: {ctx}")
        if h["observed"]:
            b.append(f"    observed: {h['observed']}")
        if h["interpretation"]:
            conf = f" (they were {h['confidence']}/100 confident)" if h["confidence"] else ""
            b.append(f"    they concluded: {h['interpretation']}{conf}")
        if h["verdict"]:
            b.append(f"    how it turned out: {h['verdict']}")
        for n in h["notes"][:4]:
            b.append(f"    bench note: {n}")
        blocks.append("\n".join(b))
    return (
        f"PRIOR RUNS OF THIS PROTOCOL ({folder}), oldest first. These are earlier "
        "experiments by the same researcher in the same protocol folder:\n\n"
        + "\n\n".join(blocks)
    )


def _record_text(exp: dict, commitment: dict, include_interpretation: bool,
                 history: list[dict] | None = None, folder: str = "") -> str:
    ctx = "\n".join(f"  {k}: {v}" for k, v in (exp.get("context") or {}).items())
    parts = [
        f"EXPERIMENT: {exp['title']}",
        f"QUESTION BEING ASKED: {exp['question'] or '(not stated)'}",
        f"EXPERIMENTAL CONTEXT:\n{ctx or '  (none recorded)'}",
    ]
    if commitment.get("aim"):
        parts.append(f"THE AIM, IN THEIR WORDS:\n{commitment['aim']}")
    if commitment.get("expected"):
        parts.append(f"WHAT THE RESEARCHER EXPECTED:\n{commitment['expected']}")
    parts.append(f"WHAT WAS OBSERVED:\n{commitment['observed']}")
    steps = [n["body"] for n in exp.get("notes", []) if n.get("source") == "protocol"]
    if steps:
        parts.append(
            "THE PROTOCOL BEING FOLLOWED, as the researcher recorded it:\n"
            + "\n".join(f"  {t}" for t in steps)
        )
    spoken = [r["transcript"] for r in exp.get("recordings", []) if r.get("transcript")]
    written = [n["body"] for n in exp.get("notes", []) if n.get("source") != "protocol"]
    if written or spoken:
        lines = "\n".join(f"  - {t}" for t in written + spoken)
        parts.append(
            "BENCH NOTES (informal observations recorded at the time, some dictated "
            f"and transcribed verbatim; these are impressions, not measurements):\n{lines}"
        )
    if include_interpretation:
        parts.append(
            f"THE RESEARCHER'S COMMITTED INTERPRETATION:\n{commitment['interpretation']}"
        )
        if commitment.get("confidence") is not None:
            parts.append(f"THEIR STATED CONFIDENCE: {commitment['confidence']}/100")
        if commitment.get("disconfirming"):
            parts.append(
                f"WHAT THEY SAID WOULD CHANGE THEIR MIND:\n{commitment['disconfirming']}"
            )
        if commitment.get("proposed_next"):
            parts.append(f"THE NEXT EXPERIMENT THEY PROPOSED:\n{commitment['proposed_next']}")
    hist = _history_text(history or [], folder)
    if hist:
        parts.append(hist)
    return "\n\n".join(parts)


def claude_account() -> dict:
    """Whether the `claude` CLI is signed in, and to which plan (pro, max, ...). Asks the CLI
    itself, on Benchcraft's own sign-in folder. The email is not passed on."""
    if not CLAUDE_BIN:
        return {"installed": False, "signed_in": False, "plan": ""}
    try:
        proc = subprocess.run(
            [CLAUDE_BIN, "auth", "status", "--json"],
            capture_output=True, text=True, timeout=15, stdin=subprocess.DEVNULL, env=_cli_env("claude"),
        )
        data = json.loads(proc.stdout or "{}")
    except (OSError, subprocess.SubprocessError, json.JSONDecodeError):
        data = {}
    return {
        "installed": True,
        "signed_in": bool(data.get("loggedIn")),
        "plan": str(data.get("subscriptionType") or "") if data.get("authMethod") == "claude.ai" else "",
    }


# ---------------------------------------------------------------- ChatGPT through Codex
# The Codex CLI signs in with a ChatGPT account (`codex login`) and answers headless through
# `codex exec`, as `claude -p` does for a Claude plan. It is often not on PATH: the Codex app
# keeps its own copy.

def _find_codex() -> str | None:
    found = shutil.which("codex")
    if found:
        return found
    home = os.path.expanduser("~")
    for p in (
        f"{home}/.codex/plugins/.plugin-appserver/codex-cli/bin/codex",
        "/Applications/Codex.app/Contents/Resources/codex",
        "/Applications/ChatGPT.app/Contents/Resources/codex",
        f"{home}/.local/bin/codex",
        "/opt/homebrew/bin/codex",
        "/usr/local/bin/codex",
    ):
        if os.path.isfile(p) and os.access(p, os.X_OK):
            return p
    return None


CODEX_BIN = _find_codex()
CODEX_MODEL = os.environ.get("BENCHCRAFT_CODEX_MODEL", "")
OPENAI_MODEL = os.environ.get("BENCHCRAFT_OPENAI_MODEL", "gpt-5")
SOURCES = ("claude", "api", "chatgpt", "openai")


class BadKey(RuntimeError):
    """An API key the provider rejected. The message is the provider's, with any key scrubbed."""


def _scrub(text: str) -> str:
    # Provider errors can echo part of a key back ("Incorrect API key provided: sk-...").
    return re.sub(r"(sk-|eyJ)[A-Za-z0-9._*\-]+", "[key]", text)


def codex_account() -> dict:
    """Whether the Codex CLI is signed in, and how. `codex login status` writes one line such as
    'Logged in using ChatGPT'; nothing else from it is passed on."""
    if not CODEX_BIN:
        return {"installed": False, "signed_in": False, "plan": ""}
    try:
        proc = subprocess.run(
            [CODEX_BIN, "login", "status"],
            capture_output=True, text=True, timeout=15, stdin=subprocess.DEVNULL, env=_cli_env("chatgpt"),
        )
        out = f"{proc.stdout}\n{proc.stderr}"
        ok = proc.returncode == 0 and "logged in" in out.lower() and "not logged in" not in out.lower()
    except (OSError, subprocess.SubprocessError):
        out, ok = "", False
    return {"installed": True, "signed_in": ok, "plan": "chatgpt" if ok and "chatgpt" in out.lower() else ""}


# One sign-in at a time per provider. The CLI opens the browser itself; its output (which can
# carry a sign-in URL) goes nowhere.
_LOGINS: dict[str, subprocess.Popen] = {}


def login_waiting(provider: str) -> bool:
    p = _LOGINS.get(provider)
    return bool(p and p.poll() is None)


def start_login(provider: str) -> bool:
    """Starts `claude auth login` or `codex login` in the background. False when not installed."""
    bin_ = CLAUDE_BIN if provider == "claude" else CODEX_BIN if provider == "chatgpt" else None
    if not bin_:
        return False
    if login_waiting(provider):
        return True
    args = [bin_, "auth", "login", "--claudeai"] if provider == "claude" else [bin_, "login"]
    env = _cli_env(provider)
    _LOGINS[provider] = subprocess.Popen(
        args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        env=env, start_new_session=True,
    )

    def reap(p=_LOGINS[provider]):
        try:
            p.wait(timeout=300)
        except subprocess.TimeoutExpired:
            p.kill()
            p.wait()
    threading.Thread(target=reap, daemon=True).start()
    return True


def logout(provider: str) -> None:
    """Signs Benchcraft's own sign-in out (`claude auth logout` or `codex logout` on its folder). Any sign-in
    still waiting is stopped first. Raises RuntimeError when the CLI reports a failure."""
    bin_ = CLAUDE_BIN if provider == "claude" else CODEX_BIN if provider == "chatgpt" else None
    if not bin_:
        raise FileNotFoundError(provider)
    p = _LOGINS.pop(provider, None)
    if p and p.poll() is None:
        p.kill()
    args = [bin_, "auth", "logout"] if provider == "claude" else [bin_, "logout"]
    try:
        proc = subprocess.run(args, capture_output=True, text=True, timeout=30, stdin=subprocess.DEVNULL,
                              env=_cli_env(provider))
    except (OSError, subprocess.SubprocessError) as e:
        raise RuntimeError("Sign-out failed.") from e
    if proc.returncode:
        raise RuntimeError("Sign-out failed.")


def _codex(system: str, user: str, schema: type[BaseModel] | None = None):
    """One turn through `codex exec`: read-only sandbox, no shell, no web search, no plugins, MCP
    servers or user config, nothing saved. The prompt goes in on stdin. With a schema the answer
    is constrained by --output-schema and validated against the same pydantic model."""
    if not CODEX_BIN:
        raise RuntimeError("The Codex command was not found. Install the Codex app or CLI first.")
    off = ["shell_tool", "unified_exec", "apps", "plugins", "multi_agent", "image_generation",
           "browser_use", "computer_use", "hooks", "memories", "view_image", "goals"]
    env = _cli_env("chatgpt")
    with tempfile.TemporaryDirectory(prefix="benchcraft-codex-") as cwd:
        last = os.path.join(cwd, "answer.txt")
        args = [
            CODEX_BIN, "exec",
            "--sandbox", "read-only",
            "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules",
            "--color", "never",
            "-c", 'approval_policy="never"', "-c", 'web_search="disabled"',
            "-C", cwd, "-o", last,
        ]
        for f in off:
            args += ["--disable", f]
        if CODEX_MODEL:
            args += ["-m", CODEX_MODEL]
        if schema is not None:
            schema_file = os.path.join(cwd, "schema.json")
            with open(schema_file, "w") as f:
                json.dump(strict_schema(schema), f)
            args += ["--output-schema", schema_file]
        args.append("-")
        prompt = f"{system}\n\nDo not run commands or use tools. Answer from the text below alone.\n\n{user}"
        try:
            proc = subprocess.run(args, input=prompt, capture_output=True, text=True,
                                  cwd=cwd, env=env, timeout=CLI_TIMEOUT)
        except subprocess.TimeoutExpired:
            raise RuntimeError(f"ChatGPT took longer than {CLI_TIMEOUT} seconds. Nothing was saved; try again.")
        answer = open(last).read() if os.path.exists(last) else ""
    if proc.returncode != 0 or not answer.strip():
        detail = _scrub(proc.stderr or "").lower()
        if "login" in detail or "not logged in" in detail or "401" in detail:
            raise RuntimeError("ChatGPT is not signed in. Sign in under Settings, AI, then try again.")
        if "usage limit" in detail or "rate limit" in detail:
            raise RuntimeError("Your ChatGPT plan's usage limit was reached. Wait, then try again.")
        lines = [ln for ln in _scrub(proc.stderr or "").strip().splitlines() if ln.strip()]
        raise RuntimeError("ChatGPT did not answer. " + (lines[-1][:300] if lines else f"Exit code {proc.returncode}."))
    if schema is None:
        return answer
    return _validated(schema, answer, "ChatGPT")


def check_key(source: str, key: str) -> None:
    """Whether a key works at all, by listing the provider's models: no model is run, so a key
    without access to one particular model is not reported as bad. Raises BadKey when the
    provider rejects the key, RuntimeError when it cannot be reached. The key is not kept."""
    import urllib.error
    import urllib.request
    if source == "openai":
        url, headers, who = "https://api.openai.com/v1/models", {"Authorization": f"Bearer {key}"}, "OpenAI"
    elif source == "api":
        url, who = "https://api.anthropic.com/v1/models?limit=1", "Anthropic"
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01"}
    else:
        raise RuntimeError("Only API keys are checked.")
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=30):
            return
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read()).get("error", {}).get("message") or ""
        except (ValueError, AttributeError):
            msg = ""
        msg = _scrub(msg)[:300]
        if e.code in (401, 403):
            raise BadKey(msg or f"That {who} API key was rejected.")
        raise RuntimeError(f"{who} API error {e.code}. {msg}".strip())
    except (urllib.error.URLError, TimeoutError, OSError):
        raise RuntimeError(f"Could not reach the {who} API. Check your connection.")


def _openai(system: str, user: str, api_key: str, schema: type[BaseModel] | None = None,
            want_json: bool = False):
    """One chat completion on the OpenAI API with the researcher's own key, for this call only.
    With a schema the answer is held to it (strict json_schema) and validated against the same
    pydantic model; with want_json alone it is held to a JSON object."""
    import urllib.error
    import urllib.request
    payload = {
        "model": OPENAI_MODEL,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    }
    if schema is not None:
        payload["response_format"] = {"type": "json_schema", "json_schema": {
            "name": schema.__name__, "schema": strict_schema(schema), "strict": True}}
    elif want_json:
        payload["response_format"] = {"type": "json_object"}
    body = json.dumps(payload).encode()
    req = urllib.request.Request(
        "https://api.openai.com/v1/chat/completions", data=body, method="POST",
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=CLI_TIMEOUT) as r:
            data = json.loads(r.read())
    except urllib.error.HTTPError as e:
        try:
            msg = json.loads(e.read()).get("error", {}).get("message") or ""
        except (ValueError, AttributeError):
            msg = ""
        msg = _scrub(msg)[:300]
        if e.code == 401:
            raise BadKey(msg or "That OpenAI API key was rejected.")
        if e.code == 429:
            raise RuntimeError(msg or "Rate limited by the OpenAI API. Wait a moment and try again.")
        raise RuntimeError(f"OpenAI API error {e.code}. {msg}".strip())
    except (urllib.error.URLError, TimeoutError, OSError):
        raise RuntimeError("Could not reach the OpenAI API. Check your connection.")
    choice = (data.get("choices") or [{}])[0]
    msg = choice.get("message") or {}
    if msg.get("refusal"):
        raise Refused("refused")
    text = msg.get("content") or ""
    if schema is None:
        return text
    return _validated(schema, text, "OpenAI")


def strict_schema(schema: type[BaseModel]) -> dict:
    """The pydantic model's JSON schema in the strict form OpenAI structured outputs (and so
    `codex exec --output-schema`) accept: references inlined, every object closed, every
    property required. Every field in these models is already required."""
    raw = schema.model_json_schema()
    defs = raw.pop("$defs", {})

    def walk(n):
        if isinstance(n, list):
            return [walk(x) for x in n]
        if not isinstance(n, dict):
            return n
        if "$ref" in n:
            target = defs[n["$ref"].rsplit("/", 1)[-1]]
            merged = {**target, **{k: v for k, v in n.items() if k != "$ref"}}
            return walk(merged)
        out = {k: walk(v) for k, v in n.items()}
        if out.get("type") == "object" and "properties" in out:
            out["additionalProperties"] = False
            out["required"] = list(out["properties"])
        return out
    return walk(raw)


def _validated(schema: type[BaseModel], text: str, who: str) -> BaseModel:
    try:
        return schema.model_validate(json_from_text(text))
    except (ValueError, ValidationError):
        raise RuntimeError(f"{who} did not return the expected structure. Nothing was saved; try again.")


def _cli(system: str, user: str, schema: type[BaseModel] | None = None):
    """One turn through the headless `claude` CLI, with no tools, no project
    settings, no MCP servers and no CLAUDE.md, so the model sees only the system
    prompt and the record, exactly as it would through the API."""
    if not CLAUDE_BIN:
        raise RuntimeError("The `claude` command was not found. Install Claude Code first.")
    args = [
        CLAUDE_BIN, "-p",
        "--output-format", "json",
        "--system-prompt", system,
        "--model", CLI_MODEL,
        "--tools", "",
        "--setting-sources", "",
        "--strict-mcp-config",
        "--disable-slash-commands",
        "--no-session-persistence",
    ]
    if schema is not None:
        args += ["--json-schema", json.dumps(schema.model_json_schema())]
    # Without the API key in its environment the CLI falls back to the signed-in account.
    env = _cli_env("claude")
    with tempfile.TemporaryDirectory(prefix="benchcraft-claude-") as cwd:
        try:
            proc = subprocess.run(
                args, input=user, capture_output=True, text=True,
                cwd=cwd, env=env, timeout=CLI_TIMEOUT,
            )
        except subprocess.TimeoutExpired:
            raise RuntimeError(
                f"Claude took longer than {CLI_TIMEOUT} seconds. Nothing was saved; try again."
            )
    try:
        out = json.loads(proc.stdout)
    except json.JSONDecodeError:
        detail = (proc.stderr or proc.stdout).strip().splitlines()
        raise RuntimeError(
            "Claude Code did not answer. " + (detail[-1] if detail else f"Exit code {proc.returncode}.")
        )
    if out.get("is_error"):
        msg = str(out.get("result") or "")
        low = msg.lower()
        if "login" in low or "authenticate" in low or "not logged in" in low:
            raise RuntimeError(NOT_SIGNED_IN)
        if "limit" in low:
            raise RuntimeError(f"Your Claude plan's usage limit was reached. {msg}")
        raise RuntimeError(f"Claude Code returned an error: {msg or 'no detail'}. Nothing was saved.")
    if schema is None:
        return out.get("result") or ""
    data = out.get("structured_output")
    if data is None:
        try:
            data = json.loads(out.get("result") or "")
        except json.JSONDecodeError:
            raise RuntimeError("Claude did not return the expected structure. Nothing was saved; try again.")
    try:
        return schema.model_validate(data)
    except ValidationError:
        raise RuntimeError("Claude did not return the expected structure. Nothing was saved; try again.")


def _ai(ai: dict | None) -> tuple[str | None, str | None, str | None]:
    ai = ai or {}
    return ai.get("source"), ai.get("api_key"), ai.get("openai_key")


def model_label(ai: dict | None = None) -> str:
    """What answered, for the record: the model behind the source chosen for this request."""
    source, api_key, _ = _ai(ai)
    if not source and api_key:
        source = "api"
    if source == "claude":
        return f"claude-code/{CLI_MODEL}"
    if source == "chatgpt":
        return f"codex/{CODEX_MODEL or 'default'}"
    if source == "openai":
        return f"openai/{OPENAI_MODEL}"
    if source == "api":
        return os.environ.get("BENCHCRAFT_MODEL", "claude-opus-5")
    return MODEL


def _ask(system: str, user: str, schema: type[BaseModel] | None = None, ai: dict | None = None,
         max_tokens: int = 16000):
    """One request through the source the researcher chose for it ("claude", "api", "chatgpt"
    or "openai"; see complete()). Returns the validated model when a schema is given, else the
    text. Keys are used for this call only. Without a source the server's backend answers."""
    source, api_key, openai_key = _ai(ai)
    if source == "claude":
        return _cli(system, user, schema)
    if source == "chatgpt":
        return _codex(system, user, schema)
    if source == "openai":
        if not openai_key:
            raise RuntimeError("No OpenAI API key. Add one under Settings, AI.")
        try:
            return _openai(system, user, openai_key, schema=schema)
        except Refused:
            raise Refused("OpenAI declined to answer this request. Nothing was saved.")
    if source == "api" and not api_key:
        raise RuntimeError("No Anthropic API key. Add one under Settings, AI.")
    if source is None and not api_key and BACKEND == "claude-code":
        return _cli(system, user, schema)
    c = anthropic.Anthropic(api_key=api_key) if api_key else client()
    model = os.environ.get("BENCHCRAFT_MODEL", "claude-opus-5")
    msgs = [{"role": "user", "content": user}]
    if schema is not None:
        resp = _call(c.messages.parse, model=model, max_tokens=max_tokens, system=system,
                     messages=msgs, output_format=schema)
    else:
        resp = _call(c.messages.create, model=model, max_tokens=max_tokens, system=system,
                     messages=msgs)
    if resp.stop_reason == "refusal":
        raise Refused(
            "The model declined to answer this request. Nothing was saved; your "
            "commitment is untouched. Rephrase and try again."
        )
    if schema is not None:
        return resp.parsed_output
    return "".join(b.text for b in resp.content if b.type == "text")


def _parse(system: str, user: str, schema: type[BaseModel], ai: dict | None = None) -> BaseModel:
    return _ask(system, user, schema, ai)


def blind_challenge(exp: dict, commitment: dict, history: list[dict] | None = None,
                    folder: str = "", ai: dict | None = None) -> dict:
    user = _record_text(exp, commitment, include_interpretation=False,
                        history=history, folder=folder)
    return _parse(BLIND_SYSTEM, user, BlindChallenge, ai).model_dump()


def divergence(exp: dict, commitment: dict, blind: dict, ai: dict | None = None) -> dict:
    user = "\n\n".join(
        [
            _record_text(exp, commitment, include_interpretation=True),
            "THE THREE EXPLANATIONS YOU GENERATED BLIND:\n"
            + json.dumps(blind["explanations"], indent=2),
        ]
    )
    return _parse(DIVERGENCE_SYSTEM, user, Divergence, ai).model_dump()


def define_term(term: str, context: str, ai: dict | None = None) -> dict:
    user = (
        f"TERM TO DEFINE: {term}\n\n"
        "THE RECORD IT APPEARS IN, so you pick the right sense of the word. Do not describe "
        "this experiment, do not comment on it, and do not mention it in your definition:\n"
        + (context[:6000] or "(no surrounding record)")
    )
    out = _parse(GLOSSARY_SYSTEM, user, GlossaryOut, ai)
    for e in out.entries:
        if e.term.strip().lower() == term.strip().lower():
            return e.model_dump()
    return out.entries[0].model_dump() if out.entries else {
        "term": term, "plain": "No confident definition."
    }


def glossary_terms(text: str, known: list[str], ai: dict | None = None) -> list[dict]:
    if not text.strip():
        return []
    user = (
        "Already defined, do not repeat these:\n"
        + (", ".join(known) if known else "(none)")
        + "\n\nRECORD:\n"
        + text[:20000]
    )
    out = _parse(GLOSSARY_SYSTEM, user, GlossaryOut, ai)
    return [e.model_dump() for e in out.entries]


def paper_digest(title: str, text: str, source: str, ai: dict | None = None) -> dict:
    user = (
        f"PAPER: {title}\n"
        f"WHAT YOU WERE GIVEN: {source}\n\n"
        f"TEXT:\n{text}"
    )
    return _parse(DIGEST_SYSTEM, user, PaperDigest, ai).model_dump()


class Refused(RuntimeError):
    pass


GENERAL_SYSTEM = (
    "You are the reasoning engine inside Benchcraft, a lab notebook. Each request states its "
    "own role, the record to work from and the shape of the answer. Follow it exactly. When "
    "it asks for JSON, reply with the JSON object alone: no prose, no code fences."
)


def complete(prompt: str, want_json: bool = True, api_key: str | None = None,
             source: str | None = None, openai_key: str | None = None) -> str:
    """One self-contained request from the web app. The prompt carries its own instructions
    and output shape. source is the one the researcher chose in Settings: "claude" (the Claude
    plan signed in here), "api" (their Anthropic key), "chatgpt" (the ChatGPT plan signed in
    to Codex here) or "openai" (their OpenAI key). A key passed in is used for this call only
    and is never stored. Without a source the server's configured backend answers."""
    if source == "claude":
        return _cli(GENERAL_SYSTEM, prompt)
    if source == "chatgpt":
        return _codex(GENERAL_SYSTEM, prompt)
    if source == "openai":
        if not openai_key:
            raise RuntimeError("No OpenAI API key. Add one under Settings, AI.")
        return _openai(GENERAL_SYSTEM, prompt, openai_key, want_json=want_json)
    if source == "api" and not api_key:
        raise RuntimeError("No Anthropic API key. Add one under Settings, AI.")
    if api_key is None and BACKEND == "claude-code":
        return _cli(GENERAL_SYSTEM, prompt)
    c = anthropic.Anthropic(api_key=api_key) if api_key else client()
    try:
        resp = c.messages.create(
            model=MODEL if BACKEND == "api" else os.environ.get("BENCHCRAFT_MODEL", "claude-opus-5"),
            max_tokens=16000,
            system=GENERAL_SYSTEM,
            messages=[{"role": "user", "content": prompt}],
        )
    except anthropic.AuthenticationError:
        raise
    except TypeError as e:
        if "authentication" in str(e).lower():
            raise RuntimeError(NO_KEY)
        raise
    except anthropic.RateLimitError:
        raise RuntimeError("Rate limited by the API. Wait a moment and try again.")
    except anthropic.APIConnectionError:
        raise RuntimeError("Could not reach the API. Check your connection.")
    except anthropic.APIStatusError as e:
        body = e.body if isinstance(e.body, dict) else {}
        err = body.get("error") if isinstance(body.get("error"), dict) else body
        msg = _scrub(str((err or {}).get("message") or ""))[:300]
        raise RuntimeError(f"API error {e.status_code}. {msg or 'Nothing was saved.'}")
    if resp.stop_reason == "refusal":
        raise Refused("refused")
    return "".join(b.text for b in resp.content if b.type == "text")


def json_from_text(text: str):
    """The first JSON object in a model's answer, tolerating code fences around it."""
    t = text.strip()
    if t.startswith("```"):
        t = t.split("\n", 1)[1] if "\n" in t else ""
        t = t.rsplit("```", 1)[0]
    try:
        return json.loads(t)
    except json.JSONDecodeError:
        start, end = t.find("{"), t.rfind("}")
        if start < 0 or end <= start:
            raise ValueError("no JSON object")
        try:
            return json.loads(t[start:end + 1])
        except json.JSONDecodeError:
            raise ValueError("no JSON object")


def supervisor_brief(project: dict, experiments: list[dict], ai: dict | None = None) -> str:
    blocks = []
    for exp in experiments:
        for c in exp["commitments"]:
            block = _record_text(exp, c, include_interpretation=True)
            for ch in c["challenges"]:
                alts = "; ".join(
                    f"{e['label']}: {e['statement']}" for e in ch["blind"]["explanations"]
                )
                block += f"\n\nALTERNATIVES RAISED BY THE CHALLENGE: {alts}"
                if ch["blind"].get("missing_controls"):
                    block += "\nCONTROLS FLAGGED AS MISSING: " + "; ".join(
                        ch["blind"]["missing_controls"]
                    )
                for r in ch["responses"]:
                    block += (
                        f"\n\nAFTER SEEING THE CHALLENGE, THE RESEARCHER {r['stance'].upper()} "
                        f"THEIR POSITION. THEIR REASONING:\n{r['reasoning']}"
                    )
                    if r["chosen_next"]:
                        block += f"\nNEXT STEP THEY CHOSE:\n{r['chosen_next']}"
            blocks.append(block)

    if not blocks:
        return "_No locked commitments yet, nothing to brief on._"

    user = (
        f"PROJECT: {project['name']}\n{project['description']}\n\n"
        "=== THE RECORD ===\n\n" + "\n\n---\n\n".join(blocks)
    )
    return _ask(BRIEF_SYSTEM, user, ai=ai, max_tokens=8000)
