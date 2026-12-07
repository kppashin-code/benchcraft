/* Benchcraft shell: sidebar, right panel, theme, command palette and keyboard shortcuts.
   The Benchcraft web app's layout, palette and shortcuts; read DESIGN.md before changing it.
   Classic script: it defines window.BenchShell, and each page registers its own commands. */
(function () {
  "use strict";

  const PREFS = "benchcraft.shell";
  const NARROW = window.matchMedia("(max-width: 1080px)");
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const MOD = MAC ? "\u2318" : "Ctrl";

  const load = () => { try { return JSON.parse(localStorage.getItem(PREFS) || "{}"); } catch { return {}; } };
  const prefs = load();
  const save = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* storage blocked */ } };

  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const app = () => document.querySelector(".app");

  // Lucide icons, by kebab-case name. Empty string if the library did not load.
  function icon(name) {
    const L = window.lucide;
    if (!L || !L.icons || !name) return "";
    const key = name.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase());
    const node = L.icons[key];
    if (!node) return "";
    try {
      const el = L.createElement(node);
      el.setAttribute("aria-hidden", "true");
      return el.outerHTML;
    } catch { return ""; }
  }
  function paintIcons(root) {
    if (window.lucide && window.lucide.createIcons) {
      try { window.lucide.createIcons({ icons: window.lucide.icons, attrs: { "stroke-width": 1.75, "aria-hidden": "true" }, root: root || document }); } catch { /* ignore */ }
    }
  }

  /* ---------------------------------------------------------------- theme */
  function applyTheme() {
    const t = prefs.theme;
    if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
    else document.documentElement.removeAttribute("data-theme");
  }
  function setTheme(t) { prefs.theme = t; save(); applyTheme(); }
  applyTheme();

  /* ------------------------------------------------------- colour schemes */
  // Templates live in benchcraft.css under :root[data-scheme]. "custom" is drawn here from three
  // picks (background, text, accent), with text kept at WCAG AA contrast or better.
  const SCHEMES = [["", "Benchcraft"], ["graphite", "Graphite"], ["sage", "Sage"], ["plum", "Plum"], ["custom", "Custom"]];
  const CUSTOM = { bg: "#f4d9e0", fg: "#3d3d3d", accent: "#8a6d00" };
  const rgbOf = (h) => { h = String(h).replace("#", ""); if (h.length === 3) h = h.replace(/./g, c => c + c); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) || 0); };
  const hexOf = (c) => "#" + c.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("");
  const mix = (a, b, t) => { const x = rgbOf(a), y = rgbOf(b); return hexOf(x.map((v, i) => v + (y[i] - v) * t)); };
  const lum = (h) => rgbOf(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; })
    .reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  // Moves c toward `to` until it reaches `min` contrast on every ground.
  function ensure(c, grounds, min, to) {
    for (let t = 0; t <= 1.0001; t += .02) { const v = mix(c, to, t); if (grounds.every(g => contrast(v, g) >= min)) return v; }
    return to;
  }
  function hsl(h) {
    const [r, g, b] = rgbOf(h).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l];
    const hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(hh * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
  }
  function relight(h, l, smax) {
    const [hh, s0] = hsl(h), s = Math.min(s0, smax);
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((hh / 60) % 2 - 1)), m = l - c / 2;
    const p = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
    return hexOf(p.map(v => (v + m) * 255));
  }
  function schemeTokens(B, F, A, dark) {
    const t = dark
      ? { bg: B, page: mix(B, F, .04), surface: mix(B, F, .08), "surface-2": mix(B, F, .02),
          "surface-hover": mix(B, F, .11), "surface-sel": mix(B, F, .15), border: mix(B, F, .13), "border-strong": mix(B, F, .22) }
      : { bg: B, page: mix(B, "#ffffff", .6), surface: "#ffffff", "surface-2": mix(B, "#ffffff", .2),
          "surface-hover": mix(B, F, .035), "surface-sel": mix(B, F, .07), border: mix(B, F, .035), "border-strong": mix(B, F, .13) };
    const all = [t.bg, t.page, t.surface, t["surface-2"], t["surface-hover"], t["surface-sel"]];
    const far = dark ? "#ffffff" : "#000000";
    t.fg = ensure(F, all, 7, far);
    t["fg-2"] = ensure(mix(t.fg, B, .3), all, 5.5, t.fg);
    t["fg-3"] = ensure(mix(t.fg, B, .45), all, 4.5, t.fg);
    t["fg-inv"] = dark ? B : t.page;
    const k = dark ? .16 : .1;
    t.accent = far;
    for (let i = 0; i <= 50; i++) {
      const v = mix(A, far, i / 50), soft = mix(t.surface, v, k);
      if ([t.surface, t.bg, soft].every(g => contrast(v, g) >= 4.5)) { t.accent = v; break; }
    }
    t["accent-soft"] = mix(t.surface, t.accent, k);
    t["accent-line"] = mix(t.surface, t.accent, dark ? .35 : .28);
    const [r, g, b] = rgbOf(t.fg);
    t.scrim = dark ? "rgba(0, 0, 0, .55)" : `rgba(${r}, ${g}, ${b}, .28)`;
    return t;
  }
  // The picks set the mode they look like; the other mode is drawn from their hues.
  function deriveScheme(p) {
    const darkPick = lum(p.bg) < lum(p.fg);
    return {
      light: darkPick ? schemeTokens(relight(p.bg, .9, .3), relight(p.fg, .14, .6), p.accent, false) : schemeTokens(p.bg, p.fg, p.accent, false),
      dark: darkPick ? schemeTokens(p.bg, p.fg, p.accent, true) : schemeTokens(relight(p.bg, .075, .4), relight(p.fg, .92, .25), p.accent, true),
    };
  }
  function customCss(p) {
    const { light, dark } = deriveScheme(p);
    const decl = (t) => Object.entries(t).map(([k, v]) => `--${k}: ${v};`).join(" ");
    const s = ':root[data-scheme="custom"]';
    return `${s} { ${decl(light)} }\n@media (prefers-color-scheme: dark) { ${s}:not([data-theme="light"]) { ${decl(dark)} } }\n${s}[data-theme="dark"] { ${decl(dark)} }`;
  }
  const customPicks = () => Object.assign({}, CUSTOM, prefs.custom || {});
  function applyScheme() {
    const s = SCHEMES.some(([id]) => id && id === prefs.scheme) ? prefs.scheme : "";
    let tag = document.getElementById("bc-scheme");
    if (s === "custom") {
      if (!tag) { tag = document.createElement("style"); tag.id = "bc-scheme"; document.head.appendChild(tag); }
      tag.textContent = customCss(customPicks());
    } else if (tag) tag.remove();
    if (s) document.documentElement.setAttribute("data-scheme", s);
    else document.documentElement.removeAttribute("data-scheme");
  }
  function setScheme(s) { prefs.scheme = s; save(); applyScheme(); }
  function setCustom(picks) { prefs.custom = Object.assign(customPicks(), picks); prefs.scheme = "custom"; save(); applyScheme(); }
  applyScheme();

  /* --------------------------------------------------------- lab features */
  // Settings > Lab features. A feature that is off is hidden from the sidebar ([data-feature]),
  // the palette (a command's `feature`) and Today. Kept in this browser with the other preferences.
  const FEATURES = [["bench", "Bench", "Reagents and stock"], ["freezer", "Freezer", "Boxes, vials and cell lines"],
    ["bookings", "Bookings", "Hoods and equipment"], ["ordering", "Ordering", "Reorder list and approvals"]];
  const feature = (id) => !(prefs.features && prefs.features[id] === false);
  function applyFeatures() {
    document.querySelectorAll("[data-feature]").forEach(el => { el.hidden = !feature(el.dataset.feature); });
  }
  function setFeature(id, on) {
    prefs.features = Object.assign({}, prefs.features, { [id]: !!on });
    save(); applyFeatures();
    document.dispatchEvent(new CustomEvent("bc:features", { detail: { id, on: !!on } }));
  }

  /* -------------------------------------------------------------- layout */
  function isTyping(e) {
    const t = e.target;
    return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  }
  // A dialog shown over the page (a confirmation, a short question). Tool pages are dialogs
  // too, but they open in place in the workspace and do not count.
  function modalOpen() {
    return [...document.querySelectorAll("dialog[open]")].some(d => !d.classList.contains("tool-page") || d.dataset.overlay === "1");
  }
  function anyDialogOpen() {
    return modalOpen() || !!document.querySelector(".palette-scrim");
  }
  function toggleSidebar(force) {
    const a = app();
    if (!a) return;
    if (NARROW.matches) {
      a.classList.toggle("sb-open", force);
      return;
    }
    const collapsed = force === undefined ? !a.classList.contains("sb-collapsed") : !force;
    a.classList.toggle("sb-collapsed", collapsed);
    prefs.collapsed = collapsed; save();
  }
  function togglePanel(force) {
    const a = app();
    if (!a) return;
    const off = force === undefined ? !a.classList.contains("panel-off") : !force;
    a.classList.toggle("panel-off", off);
    prefs.panelOff = off; save();
    const b = document.getElementById("btn-panel");
    if (b) { b.classList.toggle("on", !off); b.setAttribute("aria-pressed", String(!off)); }
  }
  function wireLayout() {
    const a = app();
    if (!a) return;
    if (prefs.width) a.style.setProperty("--sidebar-w", prefs.width + "px");
    if (prefs.collapsed) a.classList.add("sb-collapsed");
    togglePanel(!prefs.panelOff);

    const menu = document.getElementById("btn-menu");
    if (menu) menu.onclick = () => toggleSidebar();
    const collapse = document.getElementById("btn-collapse");
    if (collapse) collapse.onclick = () => toggleSidebar(false);
    const panel = document.getElementById("btn-panel");
    if (panel) panel.onclick = () => togglePanel();
    const scrim = document.querySelector(".sb-scrim");
    if (scrim) scrim.onclick = () => toggleSidebar(false);

    // On a narrow screen the sidebar is a drawer: choosing something in it closes it.
    const sb = document.querySelector(".sidebar");
    if (sb) sb.addEventListener("click", (e) => {
      if (!NARROW.matches) return;
      const hit = e.target.closest(".log-item, .nav-item");
      if (hit && !hit.closest("#btn-ai") && !e.target.closest(".trash")) toggleSidebar(false);
    });
    NARROW.addEventListener("change", () => a.classList.remove("sb-open"));

    const grip = document.querySelector(".sb-resize");
    if (grip) {
      grip.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        grip.setPointerCapture(e.pointerId);
        grip.classList.add("dragging");
        const move = (ev) => {
          const w = Math.max(200, Math.min(360, Math.round(ev.clientX)));
          a.style.setProperty("--sidebar-w", w + "px");
          prefs.width = w;
        };
        const up = () => {
          grip.classList.remove("dragging");
          grip.removeEventListener("pointermove", move);
          grip.removeEventListener("pointerup", up);
          save();
        };
        grip.addEventListener("pointermove", move);
        grip.addEventListener("pointerup", up);
      });
      grip.addEventListener("dblclick", () => { a.style.removeProperty("--sidebar-w"); delete prefs.width; save(); });
    }
    wirePages();
  }

  /* ---------------------------------------------------------------- pages */
  // Tools open as pages in the workspace, not as pop-ups. The page is the dialog
  // `.workspace > dialog.tool-page`: its showModal() is replaced so every tool that writes into
  // it and calls showModal() gets a page, with a breadcrumb back to where you were, the
  // sidebar item lit, and Esc to close. showAsDialog() keeps a real overlay for the few
  // things that are one: a confirmation or a short notice.
  // Closing a page (Esc or the close button) goes back to the page you came from: the tool you
  // left for this one, or else the main page underneath. Going anywhere else forgets that trail.
  function pageDialog() { return document.querySelector(".workspace > dialog.tool-page"); }
  let trail = [];
  function closePage(goBack = false) {
    const d = pageDialog();
    if (!d || !d.open || d.dataset.overlay === "1") return;
    const prev = goBack ? trail.pop() : null, rest = trail;
    // The close event, which forgets the trail, fires after close() returns: reopen after it.
    if (prev && prev.isConnected && !prev.hidden) d.addEventListener("close", () => { trail = rest; prev.click(); }, { once: true });
    d.close();
  }
  function wirePages() {
    const dlg = pageDialog();
    const ws = document.querySelector(".workspace");
    if (!dlg || !ws) return;
    const crumb = document.getElementById("crumb-tool");
    const pageCrumb = document.getElementById("crumb-page");
    const parentCrumb = document.getElementById("crumb-parent");
    const parentSep = document.querySelector(".crumbs .sep-tool");
    const nativeShow = HTMLDialogElement.prototype.show;
    const nativeModal = HTMLDialogElement.prototype.showModal;
    let source = null, back = null;
    const light = (n) => {
      document.querySelectorAll(".nav-item.page-on").forEach(x => { x.classList.remove("page-on"); x.removeAttribute("aria-current"); });
      if (n) { n.classList.add("page-on"); n.setAttribute("aria-current", "page"); }
    };
    // A tool page's crumb is its own name, not the page you came from. A page inside a tool (a
    // reagent, a contact, a run) names its tool as the parent: the page's own back link, marked
    // data-crumb-back (or one of the older ids below), is hidden and the top-bar crumb clicks it.
    const BACK = "[data-crumb-back], #back-bench, #back-bench2, #lab-back, #fz-back, #dc-back";
    const words = (el) => el ? el.textContent.replace(/\s+/g, " ").trim() : "";
    const title = () => {
      if (!crumb || dlg.dataset.overlay === "1") return;
      const h = dlg.querySelector("h2, h1, .fz-box-head strong");
      const name = h ? words(h) : words(source);
      crumb.textContent = name;
      back = dlg.querySelector(BACK);
      const parent = words(back);
      const show = dlg.open && !!parent && parent !== name;
      if (back && show) (back.closest(".dc-crumb") || back).hidden = true;
      if (parentCrumb) { parentCrumb.textContent = show ? parent : ""; parentCrumb.hidden = !show; }
      if (parentSep) parentSep.hidden = !show;
    };
    new MutationObserver(title).observe(dlg, { childList: true, subtree: true, characterData: true });
    const goBack = () => { if (back && back.isConnected) back.click(); };
    if (parentCrumb) {
      parentCrumb.addEventListener("click", goBack);
      parentCrumb.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goBack(); } });
    }

    dlg.showModal = function () {
      if (dlg.open) { title(); return; }
      delete dlg.dataset.overlay;
      nativeShow.call(dlg);
      ws.classList.add("paged");
      if (pageCrumb) pageCrumb.hidden = true;
      dlg.scrollTop = 0;
      title(); light(source);
    };
    dlg.showAsDialog = function () {
      if (dlg.open) dlg.close();
      dlg.dataset.overlay = "1";
      nativeModal.call(dlg);
    };
    dlg.addEventListener("close", () => {
      delete dlg.dataset.overlay;
      ws.classList.remove("paged");
      if (pageCrumb) pageCrumb.hidden = false;
      if (parentCrumb) parentCrumb.hidden = true;
      if (parentSep) parentSep.hidden = true;
      back = null;
      light(null); source = null;
      trail = [];
    });

    // In the sidebar, a tool marks itself as the page's source; anything else leaves the page.
    const sb = document.querySelector(".sidebar");
    if (sb) sb.addEventListener("click", (e) => {
      const hit = e.target.closest(".nav-item, .log-item, .log-folder");
      if (!hit || hit.id === "btn-ai" || hit.id === "btn-search") return;
      if (hit.hasAttribute("data-opens-page")) {
        // From one tool page to another: remember the one left, so closing comes back to it.
        if (dlg.open && dlg.dataset.overlay !== "1" && source && source !== hit) {
          const at = trail.indexOf(hit);
          if (at >= 0) trail = trail.slice(0, at); else trail.push(source);
        }
        source = hit;
        // Already on a tool page: the next tool replaces it in place, so reset it here.
        if (dlg.open && dlg.dataset.overlay !== "1") { dlg.classList.remove("wide"); dlg.scrollTop = 0; light(hit); }
        return;
      }
      closePage();
    }, true);
    const x =document.getElementById("btn-close-page");
    if (x) x.onclick = () => closePage(true);
  }

  /* ------------------------------------------------------------- commands */
  const commands = [];
  let searchProvider = null;

  function register(list) {
    for (const c of list) {
      const i = commands.findIndex(x => x.id === c.id);
      if (i >= 0) commands[i] = c; else commands.push(c);
    }
  }

  const builtins = () => [
    { id: "shell.sidebar", title: "Toggle sidebar", group: "View", icon: "panel-left", keys: ["["], key: "[", keepPage: true, run: () => toggleSidebar() },
    { id: "shell.panel", title: "Toggle side panel", group: "View", icon: "panel-right", keys: ["]"], key: "]", keepPage: true, run: () => togglePanel(),
      when: () => !NARROW.matches },
    { id: "shell.theme.light", title: "Light theme", group: "View", icon: "sun", keepPage: true, run: () => setTheme("light"), when: () => prefs.theme !== "light" },
    { id: "shell.theme.dark", title: "Dark theme", group: "View", icon: "moon", keepPage: true, run: () => setTheme("dark"), when: () => prefs.theme !== "dark" },
    { id: "shell.theme.system", title: "Match system theme", group: "View", icon: "monitor", keepPage: true, run: () => setTheme(""), when: () => !!prefs.theme },
    ...SCHEMES.map(([id, name]) => ({ id: "shell.scheme." + (id || "benchcraft"), title: `${name} colours`, group: "View", icon: "palette", keepPage: true,
      run: () => setScheme(id), when: () => (prefs.scheme || "") !== id })),
    { id: "shell.keys", title: "Keyboard shortcuts", group: "Help", icon: "keyboard", keys: ["?"], key: "?", keepPage: true, run: () => open("?") },
  ];
  const all = () => [...commands, ...builtins()].filter(c => (!c.when || c.when()) && (!c.feature || feature(c.feature)));

  // Subsequence match with a bonus for word starts; null if it does not match.
  function score(text, q) {
    if (!q) return 0;
    const t = text.toLowerCase();
    const idx = t.indexOf(q);
    if (idx === 0) return 1000 - t.length;
    if (idx > 0) return (/\s/.test(t[idx - 1]) ? 800 : 600) - t.length;
    let ti = 0, s = 0, prev = -2;
    for (const ch of q) {
      ti = t.indexOf(ch, ti);
      if (ti < 0) return null;
      s += ti === prev + 1 ? 6 : (ti === 0 || /\s/.test(t[ti - 1])) ? 4 : 1;
      prev = ti++;
    }
    return s;
  }

  /* -------------------------------------------------------------- palette */
  let pal = null;

  function close() {
    if (!pal) return;
    pal.scrim.remove();
    const back = pal.returnFocus;
    pal = null;
    if (back && back.focus) try { back.focus(); } catch { /* gone */ }
  }

  function open(initial) {
    if (pal) { pal.input.focus(); return; }
    const scrim = document.createElement("div");
    scrim.className = "palette-scrim";
    scrim.innerHTML = `<div class="palette" role="dialog" aria-modal="true" aria-label="Command palette">
      <input class="pal-input" type="text" placeholder="Search or type a command" autocomplete="off" spellcheck="false"
        role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list">
      <div class="pal-list" id="pal-list" role="listbox"></div>
      <div class="pal-foot"><span><kbd>\u2191</kbd><kbd>\u2193</kbd> move</span><span><kbd>\u21b5</kbd> open</span><span><kbd>esc</kbd> close</span></div>
    </div>`;
    document.body.appendChild(scrim);
    const input = scrim.querySelector(".pal-input");
    const list = scrim.querySelector(".pal-list");
    pal = { scrim, input, list, items: [], sel: 0, remote: [], seq: 0, returnFocus: document.activeElement };

    scrim.addEventListener("mousedown", (e) => { if (e.target === scrim) close(); });
    input.addEventListener("input", () => { pal.sel = 0; renderList(); fetchRemote(); });
    input.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") { e.preventDefault(); runSel(); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Tab") { e.preventDefault(); move(e.shiftKey ? -1 : 1); }
    });
    input.value = initial || "";
    renderList();
    fetchRemote();
    input.focus();
  }

  let remoteTimer = null;
  function fetchRemote() {
    clearTimeout(remoteTimer);
    const q = pal.input.value.trim();
    if (!searchProvider || q.length < 2 || q === "?") { pal.remote = []; renderList(); return; }
    const seq = ++pal.seq;
    remoteTimer = setTimeout(async () => {
      try {
        const res = await searchProvider(q);
        if (!pal || seq !== pal.seq) return;
        pal.remote = res || [];
        renderList();
      } catch { /* search is best effort */ }
    }, 140);
  }

  function renderList() {
    const raw = pal.input.value.trim().toLowerCase();
    let items;
    if (raw === "?") {
      items = all().filter(c => c.keys && c.keys.length)
        .map(c => ({ ...c, group: "Keyboard shortcuts" }));
      items.unshift({ id: "k.palette", title: "Open the command palette", group: "Keyboard shortcuts", icon: "command", keys: [MOD, "K"], run: () => {} });
    } else {
      items = all()
        .map(c => ({ c, s: raw ? score(`${c.title} ${c.keywords || ""}`, raw) : 0 }))
        .filter(x => x.s !== null)
        .sort((a, b) => raw ? b.s - a.s : 0)
        .map(x => x.c);
      if (raw) items = items.slice(0, 8);
      items = items.concat(pal.remote.map(r => ({ ...r, group: r.group || "Search" })));
    }
    // Keep groups together in the order they first appear.
    const order = [];
    for (const it of items) if (!order.includes(it.group)) order.push(it.group);
    items = order.flatMap(g => items.filter(i => i.group === g));
    pal.items = items;
    if (pal.sel >= items.length) pal.sel = Math.max(0, items.length - 1);

    if (!items.length) {
      pal.list.innerHTML = `<div class="pal-empty">${raw.length >= 2 && searchProvider ? "Nothing matches." : "No commands match."}</div>`;
      return;
    }
    let html = "", g = null;
    items.forEach((it, i) => {
      if (it.group !== g) { g = it.group; html += `<div class="pal-group">${esc(g)}</div>`; }
      const keys = (it.keys || []).map(k => `<kbd>${esc(k)}</kbd>`).join("");
      html += `<div class="pal-item${i === pal.sel ? " sel" : ""}" role="option" id="pal-${i}" data-i="${i}" aria-selected="${i === pal.sel}">
        ${icon(it.icon || "corner-down-right")}<span class="pal-t">${esc(it.title)}</span>
        <span class="pal-sub">${esc(it.sub || "")}</span>${keys ? `<span class="pal-keys">${keys}</span>` : ""}</div>`;
    });
    pal.list.innerHTML = html;
    pal.input.setAttribute("aria-activedescendant", `pal-${pal.sel}`);
    pal.list.querySelectorAll(".pal-item").forEach(el => {
      el.addEventListener("mousemove", () => { if (pal.sel !== +el.dataset.i) { pal.sel = +el.dataset.i; highlight(); } });
      el.addEventListener("click", () => { pal.sel = +el.dataset.i; runSel(); });
    });
  }
  function highlight() {
    pal.list.querySelectorAll(".pal-item").forEach(el => {
      const on = +el.dataset.i === pal.sel;
      el.classList.toggle("sel", on);
      el.setAttribute("aria-selected", String(on));
      if (on) el.scrollIntoView({ block: "nearest" });
    });
    pal.input.setAttribute("aria-activedescendant", `pal-${pal.sel}`);
  }
  function move(d) {
    if (!pal.items.length) return;
    pal.sel = (pal.sel + d + pal.items.length) % pal.items.length;
    highlight();
  }
  function runSel() {
    const it = pal.items[pal.sel];
    if (!it) return;
    if (it.id === "shell.keys") { pal.input.value = "?"; pal.sel = 0; renderList(); return; }
    close();
    try { const r = it.run && runCmd(it); if (r && r.catch) r.catch(err => console.error(err)); }
    catch (err) { console.error(err); }
  }

  // A command that goes somewhere else leaves the open tool page first; view commands
  // (theme, sidebar) and tools themselves say keepPage.
  function runCmd(c) { if (!c.keepPage) closePage(); return c.run(); }

  /* ------------------------------------------------------------ shortcuts */
  let pending = null, pendingTimer = null;
  document.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
      e.preventDefault(); e.stopImmediatePropagation();
      if (pal) close(); else if (!modalOpen()) open();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === "\\") { e.preventDefault(); toggleSidebar(); return; }
    if (e.key === "Escape" && !pal && !modalOpen()) {
      const d = pageDialog();
      if (d && d.open) {
        e.preventDefault();
        if (isTyping(e)) e.target.blur(); else closePage(true);
        return;
      }
    }
    if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e) || anyDialogOpen()) return;

    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    const list = all();
    if (pending) {
      const hit = list.find(c => c.seq === pending + k);
      pending = null; clearTimeout(pendingTimer);
      if (hit) { e.preventDefault(); runCmd(hit); }
      return;
    }
    if (list.some(c => c.seq && c.seq[0] === k)) {
      pending = k;
      pendingTimer = setTimeout(() => { pending = null; }, 900);
      e.preventDefault();
      return;
    }
    const hit = list.find(c => c.key === e.key || c.key === k);
    if (hit) { e.preventDefault(); runCmd(hit); }
  }, true);

  /* ----------------------------------------------------------------- init */
  function init(opts) {
    opts = opts || {};
    if (opts.commands) register(opts.commands);
    if (opts.search) searchProvider = opts.search;
    wireLayout();
    const sb = document.getElementById("btn-search");
    if (sb) sb.onclick = () => open();
    document.querySelectorAll("[data-mod]").forEach(el => { el.textContent = MOD; });
    applyFeatures();
    paintIcons();
  }

  window.BenchShell = {
    init, register, open, close, icon, paintIcons, setTheme, theme: () => prefs.theme || "",
    schemes: SCHEMES, setScheme, scheme: () => prefs.scheme || "", setCustom, custom: customPicks,
    features: FEATURES, feature, setFeature,
    toggleSidebar, togglePanel, MOD, isNarrow: () => NARROW.matches,
    setSearch: (fn) => { searchProvider = fn; },
  };
})();
