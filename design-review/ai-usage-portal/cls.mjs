// Layout shift on load, on a throttled connection with the cache disabled.
// Charts and figures arrive after the shell, so this is where a jump would show.
//
//   node cls.mjs [--mobile]

import { spawn } from "node:child_process";
import { join } from "node:path";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const ORIGIN = process.env.ORIGIN || "http://localhost:3000";
const PORT = 9337;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PATHS = ["/", "/usage/claude", "/admin/approvals", "/admin", "/reports", "/subscriptions"];

// Chrome's own "Slow 4G" preset.
const SLOW_4G = { offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 };

const COLLECT = `(() => new Promise((resolve) => {
  let total = 0;
  const entries = [];
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.hadRecentInput) continue;
      total += e.value;
      for (const s of e.sources || []) {
        const n = s.node;
        entries.push({
          value: +e.value.toFixed(5),
          node: n ? (n.nodeName || '').toLowerCase() + (n.className ? '.' + String(n.className).split(' ').slice(0,2).join('.') : '') : '(detached)',
        });
      }
    }
  }).observe({ type: 'layout-shift', buffered: true });
  setTimeout(() => resolve(JSON.stringify({ cls: +total.toFixed(5), entries: entries.slice(0, 5) })), 1200);
}))()`;

class S {
  constructor(ws){this.ws=ws;this.id=0;this.p=new Map();this.h=new Map();
    ws.addEventListener("message",(e)=>{const m=JSON.parse(e.data);
      if(m.id&&this.p.has(m.id)){const{resolve,reject}=this.p.get(m.id);this.p.delete(m.id);
        m.error?reject(new Error(m.error.message)):resolve(m.result);}
      else if(m.method&&this.h.has(m.method))this.h.get(m.method).forEach(f=>f(m.params));});}
  send(method,params={}){const id=++this.id;this.ws.send(JSON.stringify({id,method,params}));
    return new Promise((res,rej)=>this.p.set(id,{resolve:res,reject:rej}));}
  on(m,f){if(!this.h.has(m))this.h.set(m,[]);this.h.get(m).push(f);}
  waitFor(m,t=60000){return new Promise(r=>{const x=setTimeout(r,t);this.on(m,p=>{clearTimeout(x);r(p);});});}
}

const mobile = process.argv.includes("--mobile");
const W = mobile ? 390 : 1440, H = mobile ? 844 : 900;

const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`,
  `--window-size=${W},${H}`, "--hide-scrollbars", "--no-first-run", "--no-default-browser-check",
  "--user-data-dir=" + join(process.env.TMPDIR || "/tmp", "cls-chrome"), "about:blank"], { stdio: "ignore" });

const results = [];
try {
  let targets;
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/list`); targets = await r.json();
      if (targets.some(t => t.type === "page")) break; } catch {}
    await sleep(250);
  }
  const page = targets.find(t => t.type === "page");
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener("open", r, { once: true }));
  const s = new S(ws);
  await s.send("Page.enable"); await s.send("Runtime.enable"); await s.send("Network.enable");
  await s.send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 2, mobile });
  await s.send("Network.setCacheDisabled", { cacheDisabled: true });
  await s.send("Network.emulateNetworkConditions", SLOW_4G);

  for (const p of PATHS) {
    await s.send("Page.navigate", { url: "about:blank" });
    await sleep(300);
    await s.send("Page.navigate", { url: ORIGIN + p });
    await s.waitFor("Page.loadEventFired");
    const { result } = await s.send("Runtime.evaluate", { expression: COLLECT, awaitPromise: true, returnByValue: true });
    const r = JSON.parse(result.value);
    results.push({ path: p, ...r });
    const verdict = r.cls <= 0.1 ? "good" : r.cls <= 0.25 ? "needs work" : "poor";
    console.log(`  ${p.padEnd(20)} CLS ${String(r.cls).padEnd(8)} ${verdict}` +
      (r.cls > 0.01 && r.entries.length ? `  ← ${r.entries.map(e => e.node).join(", ")}` : ""));
  }
  ws.close();
} finally { chrome.kill(); }

const worst = Math.max(...results.map(r => r.cls));
console.log(`\n  ${mobile ? "390px" : "1440px"} · Slow 4G · cache disabled · worst CLS ${worst.toFixed(5)}`);
