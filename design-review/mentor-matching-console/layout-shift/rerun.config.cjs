// Layout-shift config for the Mentor Matching Console demo (single-page app:
// views switch in state, so the Matching screen is reached through flows).
const SKIP = { home: 1, teamlist: 1, matching: 1, scheduling: 1, mail: 1, directory: 1, admin: 1 };
const quietTours = async (page) => {
  await page.evaluate((skip) => {
    localStorage.setItem("mc_header_tour_done_v2", "1");
    localStorage.setItem("mc_onboard_skip", JSON.stringify(skip));
    localStorage.setItem("mc_onboard_home-start-matching", "1");
  }, SKIP);
  await page.reload({ waitUntil: "load", timeout: 180000 });
  await page.waitForTimeout(1500);
};
const clickText = (page, sel, text) =>
  page.evaluate(([s, t]) => { const e = [...document.querySelectorAll(s)].find((n) => n.textContent.trim().startsWith(t)); if (e) e.click(); return !!e; }, [sel, text]);
const openProject = async (page) => {
  const mobile = page.viewportSize().width < 800;
  await clickText(page, mobile ? ".mc-bottomnav-b" : ".mc-sidenav-btn", mobile ? "Match" : "Matching");
  await page.waitForTimeout(1200);
  await clickText(page, ".mc-divonly-item, button", "Accelerator — Batch Ops");
  await page.waitForTimeout(1200);
  await clickText(page, "button", "2026 Northwind Forge");
  await page.waitForTimeout(1500);
};
const runMatching = async (page) => {
  await page.evaluate(() => document.querySelector(".mc-app")?.click());
  await page.waitForTimeout(2500); // summaries arrive
  await clickText(page, "button", "Run matching");
  await page.waitForTimeout(4000); // results arrive
  await page.evaluate(() => document.querySelector(".mc-whytoggle")?.click());
  await page.waitForTimeout(1500);
};

module.exports = {
  baseURL: "http://localhost:5173",
  routes: ["/", "/?data=worst", "/?data=empty", "/?data=huge"],
  network: "slow4g",
  settle: 3000,
  flows: {
    "home-returning": { route: "/", steps: async (page) => { await quietTours(page); } },
    "matching-open-project": { route: "/", steps: async (page) => { await quietTours(page); await openProject(page); } },
    "matching-run": { route: "/", steps: async (page) => { await quietTours(page); await openProject(page); await runMatching(page); } },
    "matching-run-worst": { route: "/?data=worst", steps: async (page) => { await quietTours(page); await openProject(page); await runMatching(page); } },
  },
};
