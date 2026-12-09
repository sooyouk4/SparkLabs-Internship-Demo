// Screenshots for the AI Usage Portal design pass.
// Drives headless Chrome over CDP with no dependencies (Node 22+ for global WebSocket).
// Both before/ and after/ are captured with this file, so each pair shows the same
// viewport, the same device scale and the same app state.
//
//   node shoot.mjs <outDir>            all shots
//   node shoot.mjs <outDir> 01 03      only those shots

import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ORIGIN = "http://localhost:3000";
const PORT = 9333;
const WIDTH = 1440, HEIGHT = 900, SCALE = 2;

const SHOTS = [
  { id: "01-dashboard",   path: "/" },
  { id: "02-usage-claude", path: "/usage/claude" },
  { id: "03-approvals",   path: "/admin/approvals" },
  { id: "04-divisions",   path: "/admin" },
  { id: "05-api-keys",    path: "/admin/api-keys/team-ops" },
  { id: "06-reports",     path: "/reports" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function cdpTargets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return res.json();
}

class Session {
  constructor(ws) { this.ws = ws; this.id = 0; this.pending = new Map(); this.handlers = new Map();
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method && this.handlers.has(msg.method)) {
        this.handlers.get(msg.method).forEach((fn) => fn(msg.params));
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
  waitFor(method, timeout = 15000) {
    return new Promise((resolve) => {
      const t = setTimeout(resolve, timeout);
      this.on(method, (p) => { clearTimeout(t); resolve(p); });
    });
  }
}

async function main() {
  const outDir = process.argv[2];
  if (!outDir) { console.error("usage: node shoot.mjs <outDir> [ids...]"); process.exit(1); }
  const only = process.argv.slice(3);
  const shots = only.length ? SHOTS.filter((s) => only.some((o) => s.id.startsWith(o))) : SHOTS;
  await mkdir(outDir, { recursive: true });

  const chrome = spawn(CHROME, [
    "--headless=new", `--remote-debugging-port=${PORT}`,
    `--window-size=${WIDTH},${HEIGHT}`, "--hide-scrollbars",
    "--no-first-run", "--no-default-browser-check",
    "--user-data-dir=" + join(process.env.TMPDIR || "/tmp", "unslop-chrome-profile"),
    "about:blank",
  ], { stdio: "ignore" });

  try {
    let targets;
    for (let i = 0; i < 40; i++) {
      try { targets = await cdpTargets(); if (targets.some((t) => t.type === "page")) break; } catch {}
      await sleep(250);
    }
    const page = targets.find((t) => t.type === "page");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r, { once: true }));
    const s = new Session(ws);

    await s.send("Page.enable");
    await s.send("Runtime.enable");
    await s.send("Emulation.setDeviceMetricsOverride",
      { width: WIDTH, height: HEIGHT, deviceScaleFactor: SCALE, mobile: false });

    // Same app state for every shot: the walkthrough already dismissed, so the
    // screen underneath is what gets compared.
    await s.send("Page.navigate", { url: ORIGIN });
    await s.waitFor("Page.loadEventFired");
    await s.send("Runtime.evaluate",
      { expression: "localStorage.setItem('portal_onboarding_seen_v1','1')" });

    for (const shot of shots) {
      await s.send("Page.navigate", { url: ORIGIN + shot.path });
      await s.waitFor("Page.loadEventFired");
      await sleep(2600); // simulated provider latency + chart paint
      const { data } = await s.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
      await writeFile(join(outDir, `${shot.id}.png`), Buffer.from(data, "base64"));
      console.log("  saved", shot.id);
    }
    ws.close();
  } finally {
    chrome.kill();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
