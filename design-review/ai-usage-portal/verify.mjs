// Verification run for the design pass.
// Headless Chrome over CDP, no dependencies. For each page it records a
// screenshot and reports console errors and horizontal overflow.
//
//   node verify.mjs <outDir> [--dark] [--mobile]

import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ORIGIN = process.env.ORIGIN || "http://localhost:3000";
const PORT = 9334;

const PAGES = [
  { id: "01-dashboard", path: "/" },
  { id: "02-usage-claude", path: "/usage/claude" },
  { id: "03-approvals", path: "/admin/approvals" },
  { id: "04-divisions", path: "/admin" },
  { id: "05-api-keys", path: "/admin/api-keys/team-ops" },
  { id: "06-reports", path: "/reports" },
  { id: "07-subscriptions", path: "/subscriptions" },
  { id: "08-activity-log", path: "/admin/activity-log" },
  { id: "09-projects", path: "/projects" },
  { id: "10-openrouter", path: "/usage/openrouter" },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Session {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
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
  waitFor(method, timeout = 20000) {
    return new Promise((resolve) => {
      const t = setTimeout(resolve, timeout);
      this.on(method, (p) => {
        clearTimeout(t);
        resolve(p);
      });
    });
  }
}

const OVERFLOW_PROBE = `(() => {
  const vw = document.documentElement.clientWidth;
  const bad = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    if (r.right > vw + 1 || r.left < -1) {
      bad.push((el.tagName.toLowerCase()) + '.' + (el.className && el.className.baseVal === undefined ? String(el.className).split(' ').slice(0,2).join('.') : '') + ' right=' + Math.round(r.right));
      if (bad.length > 4) break;
    }
  }
  return JSON.stringify({
    docOverflow: document.documentElement.scrollWidth > vw + 1,
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: vw,
    sample: bad,
  });
})()`;

async function main() {
  const outDir = process.argv[2];
  if (!outDir) {
    console.error("usage: node verify.mjs <outDir> [--dark] [--mobile]");
    process.exit(1);
  }
  const dark = process.argv.includes("--dark");
  const mobile = process.argv.includes("--mobile");
  const WIDTH = mobile ? 390 : 1440;
  const HEIGHT = mobile ? 844 : 900;

  await mkdir(outDir, { recursive: true });

  const chrome = spawn(
    CHROME,
    [
      "--headless=new",
      `--remote-debugging-port=${PORT}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      "--hide-scrollbars",
      "--no-first-run",
      "--no-default-browser-check",
      "--user-data-dir=" + join(process.env.TMPDIR || "/tmp", "verify-chrome-profile"),
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  const report = [];
  try {
    let targets;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
        targets = await res.json();
        if (targets.some((t) => t.type === "page")) break;
      } catch {}
      await sleep(250);
    }
    const page = targets.find((t) => t.type === "page");
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((r) => ws.addEventListener("open", r, { once: true }));
    const s = new Session(ws);

    await s.send("Page.enable");
    await s.send("Runtime.enable");
    await s.send("Log.enable");
    await s.send("Emulation.setDeviceMetricsOverride", {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 2,
      mobile,
    });
    await s.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }],
    });

    let errors = [];
    s.on("Runtime.exceptionThrown", (p) =>
      errors.push("exception: " + (p.exceptionDetails?.exception?.description ?? "").slice(0, 160))
    );
    s.on("Runtime.consoleAPICalled", (p) => {
      if (p.type === "error")
        errors.push("console.error: " + p.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 160));
    });
    s.on("Log.entryAdded", (p) => {
      if (p.entry.level === "error") errors.push("log: " + p.entry.text.slice(0, 160));
    });

    for (const pg of PAGES) {
      errors = [];
      await s.send("Page.navigate", { url: ORIGIN + pg.path });
      await s.waitFor("Page.loadEventFired");
      await sleep(2600);

      const { result } = await s.send("Runtime.evaluate", {
        expression: OVERFLOW_PROBE,
        returnByValue: true,
      });
      const probe = JSON.parse(result.value);

      const { data } = await s.send("Page.captureScreenshot", { format: "png" });
      await writeFile(join(outDir, `${pg.id}.png`), Buffer.from(data, "base64"));

      report.push({ id: pg.id, overflow: probe.docOverflow, probe, errors: [...errors] });
      const flag = probe.docOverflow ? "OVERFLOW" : "ok";
      console.log(
        `  ${pg.id.padEnd(20)} ${flag.padEnd(9)} errors=${errors.length}` +
          (probe.docOverflow ? ` (${probe.scrollWidth} > ${probe.clientWidth}) ${probe.sample.join(" | ")}` : "") +
          (errors.length ? `\n      ${errors.slice(0, 2).join("\n      ")}` : "")
      );
    }
    ws.close();
  } finally {
    chrome.kill();
  }

  await writeFile(join(outDir, "report.json"), JSON.stringify(report, null, 2));
  const overflow = report.filter((r) => r.overflow).length;
  const errs = report.reduce((n, r) => n + r.errors.length, 0);
  console.log(`\n  ${report.length} pages · ${overflow} with overflow · ${errs} console errors`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
