import React, { useState, useMemo, useEffect, useRef, useCallback, createContext, useContext } from "react";
import { createPortal } from "react-dom";
import * as XLSX from "xlsx";
import { extractFinalists, readSources, buildFinalistPlan, hydrateFinalist } from "./finalists-import.js";
import { parseBulkText } from "./local-parse.js";
import * as SUPA from "./demo-store.js";
import { INDUSTRY_TAX, INDUSTRY_MAJORS, INDUSTRY_TECH, normalizeIndustryTax } from "./matching/taxonomy.ts";
import * as ENGINE from "./matching/engine.ts";
import { ALUMNI, APPLICANTS, COHORTS as DEMO_COHORTS, DIVISIONS as DEMO_DIVISIONS, TOPICS as DEMO_TOPICS, BRAND, INVEST_STATUS } from "./demo-data.js";
import { sendMail, tplToMentor, tplRelacjaRequested, tplCancelled, tplRelacjaCancelled, tplRescheduleToMentor, tplRelacjaRescheduled, tplToMentorReminder, tplToMenteeReminder, tplToMentorFromMenteeReminder, tplStuckToMentor, tplStuckToMentee, tplRelacjaStuck, tplToMentee, tplToMentorFromMentee, tplConfirmed, tplToMenteeRepropose, EDITABLE_MAIL_TEMPLATES, setMailTemplateOverrides } from "./mailer.js";

// Wordmark. The original shipped a raster logo; this is an inline vector so the
// repository carries no binary brand asset.
const LOGO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#2E6BE6"/><path d="M32 13l4.6 12.4L49 30l-12.4 4.6L32 47l-4.6-12.4L15 30l12.4-4.6z" fill="#fff"/></svg>`
  );

const MAIL_KIND = {
  request:     { label: "Meeting request", cls: "iv", desc: "The email where we first asked the mentor, \"Can you meet with the mentee team?\"" },
  requested:   { label: "Request sent", cls: "iv", desc: "Notifies the PIC that a meeting request was sent to the mentor. There's nothing for the PIC to do — it's just a confirmation that the request went out." },
  notify:      { label: "Time proposed", cls: "iv", desc: "Notifies the PIC that someone (mentor or mentee) has submitted available meeting times." },
  finalize:    { label: "Confirmation requested", cls: "wt", desc: "Asks the other side to confirm one of the proposed times." },
  confirmed:   { label: "Meeting confirmed", cls: "ok", desc: "Both sides have finalized the meeting time! Now they just need to meet at that time." },
  declined:    { label: "Other time requested", cls: "wt", desc: "None of the proposed times worked, so the other side asked to set a different time instead." },
  repropose:   { label: "Re-proposal requested", cls: "wt", desc: "All proposed times were declined, so this asks them to pick their own available times this time." },
  rescheduled: { label: "Rescheduled", cls: "wt", desc: "Notifies that a previously set meeting time has been changed." },
  cancelled:   { label: "Cancelled", cls: "cx", desc: "This meeting request itself has been cancelled." },
  stuck:       { label: "Coordination stuck", cls: "cx", desc: "Notifies that proposed times keep not lining up, so the program team needs to step in and coordinate directly." },
  remind:      { label: "Response reminder", cls: "rm", desc: "A nudge sent after several days of no response, just checking they haven't forgotten." },
  reminder:    { label: "Day-before reminder", cls: "rm", desc: "Sent when the meeting date is approaching and there's still no response, as a \"don't forget!\" reminder." },
  note:        { label: "Meeting notes generated", cls: "nt", desc: "Notifies that meeting notes were generated from the session recording." },
};

const alumStatus = (a) => {
  const n = String(a?.note || "");
  if (/exit/i.test(n))                       return { kind:"exit",  label:"EXIT",  title:n };
  if (/write.?off/i.test(n))                 return { kind:"off",   label:"WRITE OFF", title:n };
  if (/wound down|dissolved|liquidat/i.test(n)) return { kind:"off", label:"Wound down", title:n };
  if (/unreachable|no contact/i.test(n))        return { kind:"off", label:"Unreachable", title:n };
  if (a?.exited)                                return { kind:"off", label:"Exited", title:n||"" };
  return null;
};

const alumAsApplicant = (a) => ({
  id: "pf-" + a.id, alumId: a.id, company: a.company,
  ceo: a.ceo || "", email: a.email || "", phone: a.phone || "",
  sector: Array.isArray(a.sector) ? a.sector : [],
  problem: a.problem || "", problemFull: a.problem || "",
  solution: a.solution || "", solutionFull: a.solution || "",
  target: a.target || "", targetFull: a.target || "",
  history: a.history || "", batch: a.batch,
  imported: true, isPortfolio: true,
  note: a.note || "", exited: !!a.exited,
  industryTax: a.industryTax || null, customerType: a.customerType || null,
  problemFn: a.problemFn || null, stage: a.stage || null,
  vertical: Array.isArray(a.vertical) ? a.vertical : [],
  problemLong: a.problemLong || "", solutionLong: a.solutionLong || "", targetLong: a.targetLong || "",
  expReal: a.expReal || "", adviseTopics: Array.isArray(a.adviseTopics) ? a.adviseTopics : [],
  adviseReal: Array.isArray(a.adviseReal) ? a.adviseReal : [],
  detail: a.detail || "", irText: a.irText || "",
  isMockProfile: !!a.isMockProfile, noProfile: !!a.noProfile,
});

// Teams often submit two names separated by a slash — a legal entity and a
// product brand. Split them so lists can show the shorter one without ever
// inventing a name that is not in the submitted string.
const deriveNameKoEn = (company) => {
  const parts = String(company || "").split("/").map((x) => x.trim()).filter(Boolean);
  return { nameKo: parts.length > 1 ? parts[0] : null, nameEn: parts.length ? parts[parts.length - 1] : null };
};

// Tidies the raw application text into readable paragraphs. The original sent
// this to a model; the demo trims and normalises locally so that adding a team
// never leaves the browser. Failure is silent by design — a tidy summary is a
// convenience, never a precondition for adding a team.
function genCompleteSummary({ company, problem, solution, target, history }) {
  const tidy = (v, n) => {
    const t = String(v || "").replace(/\s+/g, " ").trim();
    if (!t) return null;
    if (t.length <= n) return t;
    const cut = t.slice(0, n);
    const stop = cut.lastIndexOf(". ");
    return (stop > n * 0.5 ? cut.slice(0, stop + 1) : cut.trim() + "\u2026");
  };
  if (!problem && !solution && !history) return null;
  void company;
  return {
    problemLong: tidy(problem, 700),
    solutionLong: tidy(solution, 700),
    targetLong: tidy(target, 400),
    historyFull: tidy(history, 700) || history || null,
  };
}

const COHORTS_INIT = DEMO_COHORTS;
const sortCohorts=(list)=>[...list].sort((a,b)=>{
  const na=(a.project||a.name||"").trim();
  const nb=(b.project||b.name||"").trim();
  return nb.localeCompare(na,'ko');
});

/* ============================ styles ============================ */
const CSS = `
/* The internal build pulled Inter, JetBrains Mono and Pretendard from CDNs. A
   public demo should not depend on a third-party host to render, so this uses
   the system UI stack instead — see --body/--disp/--mono below. */
:root{
  --bg:#F4F6F9; --panel:#FFFFFF; --elev:#FFFFFF; --elev2:#EAEDF2;
  --line:#E8E9EE; --line2:#D8DAE2;
  --tx:#2C313B; --muted:#6B7180; --faint:#969BA9; --dim:#BBBFCA;
  --ink:#14161D; --inkbg:#14161D; --headbg:#FFFFFF;
  --c-blue:#3B8EF0; --c-orange:#FF8A3D; --c-green:#0ABF74;
  --c-pink:#F472B6; --c-yellow:#E6B800; --c-red:#FF5C5C;
  --spark:#FF5C5C; --spark-soft:#FFF3F2; --spark2:#FF5C5C; --spark-tint:#FFF8F7; --select:#FF5C5C;
  --ai:var(--c-blue); --ai-dim:#C7DDF9;
  --green:var(--c-green);   --green-soft:#E4F8F0;
  --blue:var(--c-blue);     --blue-soft:#EAF2FE;
  --amber:var(--c-yellow);  --amber-soft:#FBF3D9;
  --orange:var(--c-orange); --orange-soft:#FFF1E6;
  --pink:var(--c-pink);     --pink-soft:#FDECF5;
  --purple:var(--pink);   /* no separate purple in the palette — reuse pink */
  --gray:#6B7280;
  --disp:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  --body:'Inter',system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;
  --mono:ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,monospace;
  --shadow-xs:0 1px 2px -1px rgba(20,22,29,.05);
  --shadow-sm:0 1px 3px rgba(20,22,29,.05),0 6px 16px -10px rgba(20,22,29,.10);
  --shadow-md:0 2px 6px -2px rgba(20,22,29,.06),0 16px 36px -14px rgba(20,22,29,.16);
  --shadow-spark:0 6px 16px -6px rgba(242,84,45,.32);
  --r-sm:8px; --r-md:12px; --r-lg:16px; --r-pill:999px;
}
:root[data-theme="dark"]{
  --bg:#0F1116; --panel:#171A21; --elev:#1D2129; --elev2:#252A33;
  --line:#2A2F3A; --line2:#39404D;
  --tx:#E9EBF0; --muted:#A0A6B5; --faint:#767D8D; --dim:#565D6B;
  --ink:#E9EBF0; --ai-dim:#24406E; --headbg:#171A21;
  --spark-soft:#3A1B1B; --spark-tint:#2A1618; --green-soft:#0D2E23; --blue-soft:#152740;
  --amber-soft:#332B0F; --orange-soft:#332114; --pink-soft:#331B29;
  --green:#3DD69C; --blue:#6FA9F5; --amber:#E8C74A; --orange:#FFA366; --pink:#F58EC5;
  --purple:var(--pink);
  --shadow-xs:0 1px 2px -1px rgba(0,0,0,.35),0 1px 1px -1px rgba(0,0,0,.25);
  --shadow-sm:0 2px 10px -3px rgba(0,0,0,.45),0 1px 3px -1px rgba(0,0,0,.3);
  --shadow-md:0 10px 28px -8px rgba(0,0,0,.55),0 2px 8px -2px rgba(0,0,0,.35);
  --shadow-spark:0 8px 22px -6px rgba(255,92,92,.45);
}
*{box-sizing:border-box}
html,body{overflow-x:hidden;max-width:100vw}
:where(.mc-root) button{color:inherit}
.mc-root{background:var(--bg);color:var(--tx);font-family:var(--body);min-height:100vh;font-size:14px;line-height:1.5;
  -webkit-font-smoothing:antialiased;animation:mcRootIn .35s cubic-bezier(.16,1,.3,1) both}
.mc-root button{font-family:inherit;cursor:pointer}
.mc-toasthost{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:9999;display:flex;flex-direction:column;gap:8px;align-items:center;pointer-events:none}
.mc-toast{pointer-events:auto;cursor:pointer;max-width:min(420px,86vw);padding:11px 18px;border-radius:10px;font-size:13px;font-weight:600;line-height:1.5;box-shadow:0 8px 26px -6px rgba(22,23,42,.28);white-space:pre-line;animation:mcToastIn .25s cubic-bezier(.16,1,.3,1) both}
.mc-toast.info{background:#1F2430;color:#fff}
.mc-toast.success{background:var(--green);color:#fff}
.mc-toast.error{background:#7A1D1D;color:#fff}
.mc-toast.warn{background:#7A4A12;color:#fff}
@keyframes mcToastIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
@keyframes mcRootIn{from{opacity:0}to{opacity:1}}
.mc-root *:focus-visible{outline:2px solid var(--spark);outline-offset:2px;border-radius:4px}
.mc-root ::selection{background:rgba(255,92,92,.22);color:var(--ink)}
.mc-root ::-webkit-scrollbar{width:10px;height:10px}
.mc-root ::-webkit-scrollbar-track{background:transparent}
.mc-root ::-webkit-scrollbar-thumb{background:var(--line2);border-radius:20px;border:2px solid var(--bg)}
.mc-root ::-webkit-scrollbar-thumb:hover{background:var(--faint)}
.mc-mono{font-family:var(--mono);font-variant-numeric:tabular-nums}
.mc-disp{font-family:var(--disp);letter-spacing:-.01em}

/* global motion polish: consistent easing for interactive elements */
.mc-root button,.mc-root a,.mc-app,.mc-card,.mc-divcard,.mc-projcard,.mc-mini,.mc-tag,.mc-chip,
.mc-mode,.mc-addtab,.mc-btn,.mc-newprojbtn,.mc-pager button{
  transition:transform .16s cubic-bezier(.16,1,.3,1),box-shadow .16s cubic-bezier(.16,1,.3,1),
             background-color .15s,border-color .15s,color .15s,opacity .15s}
.mc-root button:active:not(:disabled){transform:scale(.97)}
.mc-newprojbtn{background:var(--spark);color:#fff;box-shadow:var(--shadow-spark);border-color:var(--spark)}
.mc-newprojbtn:hover{opacity:1!important;box-shadow:var(--shadow-md)}
.mc-card:hover,.mc-app:hover{box-shadow:var(--shadow-sm)}

/* header */
.mc-head{position:sticky;top:0;z-index:30;background:var(--headbg);backdrop-filter:blur(10px);border-bottom:1px solid var(--line)}
.mc-head2{display:flex;flex-direction:column}
.mc-head-top{display:flex;align-items:center;gap:14px;flex-wrap:wrap;row-gap:6px;padding:12px 20px 8px}
.mc-head3{display:flex;align-items:center;gap:10px;flex-wrap:nowrap;padding:10px 20px;min-height:56px;overflow-x:auto;scrollbar-width:none}
.mc-head3::-webkit-scrollbar{display:none}
.mc-head-right{display:flex;flex-direction:column;align-items:flex-end;gap:5px;flex-shrink:0}
.mc-head-right-top{display:flex;align-items:center;gap:8px;flex-wrap:nowrap}
.mc-whoami{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:2px;width:100%}
.mc-whoami-email{font-size:12.5px;font-weight:500;color:var(--tx);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-whoami-role{font-size:10px;font-weight:700;letter-spacing:.02em;padding:2px 7px;border-radius:5px;white-space:nowrap;flex-shrink:0;
  background:var(--elev2);color:var(--muted)}
.mc-whoami-role.admin{background:var(--spark-soft);color:var(--spark2)}
:root[data-theme="dark"] .mc-whoami-role.admin{background:rgba(255,92,92,.16);color:#FF8A8A}
.mc-headstatus-badge{font-size:10px;font-weight:700;padding:3px 8px;border-radius:5px;white-space:nowrap;display:inline-block}
.mc-statuspop-wrap{position:relative;flex-shrink:0}
.mc-statusdot-btn{width:26px;height:26px;border-radius:50%;border:1.5px solid var(--line);background:var(--panel);cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
.mc-statusdot-btn:hover{border-color:var(--tx)}
.mc-statusdot{width:8px;height:8px;border-radius:50%}
.mc-brand{display:flex;align-items:center;gap:10px;font-family:var(--disp);font-weight:700;font-size:15px;flex-shrink:0}
.mc-brand .sub{color:var(--muted);font-weight:500;font-size:11.5px;letter-spacing:.14em;text-transform:uppercase}
.mc-spark{width:30px;height:30px;flex:0 0 auto;object-fit:contain}
.mc-head .grow{flex:1}
.mc-counts{display:flex;gap:14px;color:var(--muted);font-size:12px}
.mc-counts b{color:var(--tx);font-family:var(--mono)}
.mc-legend{display:flex;gap:12px;align-items:center;font-size:11px;color:var(--muted);flex-wrap:wrap}
.mc-dot{display:inline-block;width:7px;height:7px;border-radius:2px;margin-right:5px;vertical-align:middle}

.mc-appshell{display:flex;min-height:100vh;width:100%}
.mc-sidebar{width:248px;flex:0 0 auto;display:flex;flex-direction:column;height:100vh;position:sticky;top:0;
  background:var(--panel);border-right:1px solid var(--line);overflow:hidden}
.mc-sidebar-brand{display:flex;align-items:center;gap:10px;padding:18px 18px 14px;cursor:pointer;flex-shrink:0}
.mc-sidebar-brandtxt{display:flex;flex-direction:column;font-family:var(--disp)}
.mc-sidebar-brandtxt b{font-size:14.5px;font-weight:700;letter-spacing:.02em}
.mc-sidebar-brandtxt span{font-size:9.5px;color:var(--muted);letter-spacing:.1em;text-transform:uppercase;font-weight:500}
.mc-sidebar-scroll{flex:1;min-height:0;overflow-y:auto}
.mc-sidesec-label{font-size:11px;font-weight:700;color:var(--faint);letter-spacing:.02em;padding:6px 20px 4px}
.mc-sidebar-nav{display:flex;flex-direction:column;gap:1px;padding:0 12px 10px}
.mc-sidenav-group{display:flex;flex-direction:column}
.mc-sidenav-btn{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:11px 10px;border-radius:9px;
  border:0;background:transparent;color:var(--tx);font-family:var(--body);font-size:14px;font-weight:500;cursor:pointer}
.mc-sidenav-btn .lb{flex:1;min-width:0}
.mc-sidenav-btn:hover{background:var(--elev2)}
.mc-sidenav-btn.on{background:var(--spark-tint);color:var(--spark2);font-weight:700}
.mc-sidenav-chev{flex:0 0 auto;color:var(--faint);font-size:15px;transition:transform .15s;transform:rotate(0deg)}
.mc-sidenav-chev.open{transform:rotate(90deg)}
.mc-sidenav-sub{margin:2px 0 4px 20px;padding-left:10px;border-left:1px solid var(--line2)}
.mc-sidectx-list{display:flex;flex-direction:column;gap:1px}
.mc-sidectx-item{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:8px 9px;border-radius:7px;
  border:0;background:transparent;color:var(--muted);font-size:13px;font-weight:500;cursor:pointer}
.mc-sidectx-item .lb{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-sidectx-item .ct{color:var(--faint);font-family:var(--mono);font-size:11px;font-weight:600;flex:0 0 auto}
.mc-sidectx-item:hover{background:var(--elev2);color:var(--tx)}
.mc-sidectx-item.on{background:var(--spark-tint);color:var(--spark2);font-weight:700}
.mc-sidectx-item.on .ct{color:var(--spark2);opacity:.75}
.mc-sidebar-bottom{flex-shrink:0;border-top:1px solid var(--line);padding:12px;display:flex;flex-direction:column;gap:8px}
.mc-sidebar-tools{display:flex;align-items:center;gap:6px;flex-wrap:wrap;position:relative}
.mc-sidebar-toolbtn{padding:5px 10px;border-radius:8px;border:1px solid var(--line2);background:var(--panel);color:var(--muted);
  font-size:11.5px;font-weight:600;cursor:pointer}
.mc-sidebar-toolbtn:hover{color:var(--tx);border-color:var(--tx)}
.mc-sidebar-divider{height:1px;background:var(--line);margin:2px 0}
.mc-sidebar-logout{width:100%;text-align:left;padding:6px 2px;border:0;background:none;color:var(--muted);
  font-size:13px;font-weight:500;cursor:pointer}
.mc-sidebar-logout:hover{color:var(--spark)}
.mc-divonly{display:flex;flex-direction:column;gap:1px}
.mc-divonly-item{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;
  padding:9px 9px;border-radius:8px;border:0;background:transparent;color:var(--tx);font-size:13px;font-weight:600;cursor:pointer}
.mc-divonly-item:hover{background:var(--elev2)}
.mc-divonly-item.on{background:var(--elev2);font-weight:700}
.mc-divonly-item .ct{color:var(--faint);font-family:var(--mono);font-size:11px;font-weight:600;flex:0 0 auto}
.mc-divonly-sep{height:1px;background:var(--line);margin:8px 2px}
.mc-subsidebar{width:300px;flex:0 0 auto;height:100vh;position:sticky;top:0;overflow-y:auto;
  background:var(--elev);border-right:1px solid var(--line);padding:16px 14px}
.mc-subsidebar-hd{font-family:var(--disp);font-size:13px;font-weight:700;color:var(--muted);margin-bottom:10px;
  overflow-wrap:break-word}
.mc-subsidebar-list{display:flex;flex-direction:column;gap:1px;margin-top:8px}
.mc-subsidebar-item{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;width:100%;text-align:left;
  padding:8px 9px;border-radius:8px;border:0;background:transparent;color:var(--muted);font-size:12.5px;font-weight:600;cursor:pointer}
.mc-subsidebar-item span:first-child{overflow-wrap:break-word;line-height:1.4}
.mc-subsidebar-item .ct{color:var(--faint);font-family:var(--mono);font-size:11px;font-weight:600;flex:0 0 auto;margin-top:1px}
.mc-subsidebar-item:hover{background:var(--panel);color:var(--tx)}
.mc-subsidebar-item.on{background:var(--spark-tint);color:var(--spark2);font-weight:700;box-shadow:var(--shadow-xs)}
.mc-subsidebar-item.on .ct{color:var(--spark2);opacity:.75}
@media(max-width:900px){.mc-appshell{flex-direction:column}
  .mc-sidebar{width:100%;height:auto;position:static;flex-direction:row;flex-wrap:wrap;align-items:center;padding:6px 10px}
  .mc-sidebar-scroll,.mc-sidebar-bottom{display:none}
  .mc-subsidebar{width:100%;height:auto;position:static}}
.mc-shellmain{flex:1;min-width:0;display:flex;flex-direction:column}
.mc-shellcontent{flex:1;min-width:0}

/* layout */
.mc-wrap{display:grid;grid-template-columns:300px 1fr;gap:0;align-items:start;max-width:1360px;margin:0 auto}
.mc-teamlist-split{display:grid;grid-template-columns:300px 1fr;gap:0;align-items:stretch;min-height:calc(100vh - 74px)}
.mc-teamlist-left{position:sticky;top:74px;height:calc(100vh - 74px);overflow-y:auto;border-right:1px solid var(--line);
  padding:14px 12px;background:var(--panel)}
.mc-teamlist-right{padding:24px 32px 60px;min-width:0;background:var(--bg);min-height:100vh}
@media(max-width:860px){.mc-teamlist-split{grid-template-columns:1fr}.mc-teamlist-left{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)}}
/* team nav tree */
.mc-teamnav{display:flex;flex-direction:column;gap:2px}
.mc-teamnav-search{display:flex;align-items:center;gap:6px;background:var(--elev2);border:1px solid var(--line2);
  border-radius:9px;padding:6px 9px;margin-bottom:8px;color:var(--faint);font-size:12.5px}
.mc-teamnav-search input{flex:1;min-width:0;background:transparent;border:0;outline:0;color:var(--tx);font-family:inherit;font-size:12.5px}
.mc-teamnav-search button{border:0;background:transparent;color:var(--faint);cursor:pointer;font-size:13px;padding:0 2px}
.mc-teamnav-special{display:flex;align-items:center;justify-content:space-between;width:100%;text-align:left;
  padding:8px 10px;border-radius:var(--r-sm);border:1px solid transparent;background:transparent;color:var(--tx);
  font-size:13px;font-weight:600;cursor:pointer}
.mc-teamnav-special:hover{background:var(--elev2)}
.mc-teamnav-special.on{background:var(--elev2);border-color:var(--line2);color:var(--tx);font-weight:700}
.mc-teamnav-special b{color:var(--faint);font-weight:600;font-family:var(--mono);font-size:11.5px}
.mc-teamnav-sep{height:1px;background:var(--line);margin:8px 2px}
.mc-teamnav-div-hd{display:flex;align-items:center;gap:7px;width:100%;text-align:left;padding:8px 10px;
  border-radius:var(--r-sm);border:0;background:transparent;color:var(--tx);font-size:13px;font-weight:600;cursor:pointer}
.mc-teamnav-div-hd:hover{background:var(--elev2)}
.mc-teamnav-chev{display:inline-block;color:var(--faint);font-size:13px;transition:transform .15s;transform:rotate(0deg)}
.mc-teamnav-chev.open{transform:rotate(90deg)}
.mc-teamnav-div-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-teamnav-div-count{color:var(--faint);font-family:var(--mono);font-size:11.5px;font-weight:600}
.mc-teamnav-projs{display:flex;flex-direction:column;gap:1px;padding:2px 0 6px 21px}
.mc-teamnav-proj{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;text-align:left;
  padding:7px 9px;border-radius:8px;border:0;background:transparent;color:var(--muted);font-size:12.5px;cursor:pointer}
.mc-teamnav-proj span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-teamnav-proj b{color:var(--faint);font-family:var(--mono);font-weight:600;font-size:11px;flex:0 0 auto}
.mc-teamnav-proj:hover{background:var(--elev2);color:var(--tx)}
.mc-teamnav-proj.on{background:var(--elev2);color:var(--tx);font-weight:700}
.mc-teamnav-proj.on b{color:var(--tx)}
.mc-teamnav-add{width:100%;text-align:left;padding:7px 9px;border:0;background:transparent;color:var(--ai);
  font-size:12px;font-weight:600;cursor:pointer;border-radius:8px}
.mc-teamnav-add:hover{background:rgba(59,142,240,.08)}
.mc-teamnav-empty{padding:7px 9px;color:var(--faint);font-size:11.5px}
.mc-teamnav-total{margin-top:10px;padding:8px 10px;color:var(--faint);font-size:11px;font-family:var(--mono)}
.mc-teamnav-emptystate{display:flex;align-items:center;justify-content:center;height:50vh;color:var(--faint);font-size:13.5px;text-align:center}
.mc-addhead{font-family:var(--disp);font-size:22px;margin:0 0 18px;font-weight:700}
.mc-addtabs{display:flex;gap:6px;margin-bottom:16px;flex-wrap:wrap}
.mc-addtab{padding:9px 16px;border-radius:9px;background:var(--panel);border:1px solid var(--line);color:var(--muted);font-size:13px;font-weight:600;cursor:pointer}
.mc-addtab.on{background:var(--spark);border-color:var(--spark);color:#fff}
.mc-addpanel{width:100%}
.mc-bulkdrop{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;
  border:2px dashed var(--line2);border-radius:16px;padding:48px 24px;background:var(--elev);transition:border-color .15s,background .15s}
.mc-bulkdrop:hover{border-color:var(--faint);background:var(--elev2)}
.mc-bulkdrop.over{border-color:var(--tx);background:var(--elev2);border-style:solid}
.mc-bulkdrop-icon{font-size:40px;margin-bottom:12px}
.mc-bulkdrop-title{font-family:var(--disp);font-size:19px;font-weight:700;margin-bottom:6px}
.mc-bulkdrop-sub{font-size:14px;color:var(--muted);max-width:480px}
.mc-bulksteps{display:flex;flex-direction:column;gap:10px;margin-bottom:20px;background:var(--elev);border:1px solid var(--line);border-radius:12px;padding:16px 18px}
.mc-csvguide{margin-bottom:20px;background:var(--elev);border:1px solid var(--line);border-radius:12px;padding:14px 18px}
.mc-csvguide summary{cursor:pointer;font-weight:700;font-size:14px}
.mc-csvguide-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px;margin-top:14px}
.mc-csvguide-col{background:var(--panel);border:1px solid var(--line2);border-radius:10px;padding:14px}
.mc-csvguide-h{font-weight:700;font-size:13px;margin-bottom:10px;color:var(--muted)}
.mc-csvguide-path{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
.mc-csvguide-chip{font-size:12px;font-weight:600;padding:6px 10px;border-radius:7px;background:var(--elev2);border:1px solid var(--line2);color:var(--tx)}
.mc-csvguide-chip.accent{background:var(--green-soft);border-color:color-mix(in srgb, var(--c-green) 32%, transparent);color:var(--green)}
.mc-csvguide-arrow{color:var(--faint);font-size:13px}
.mc-bulkstep{display:flex;gap:12px;align-items:flex-start;font-size:14px;line-height:1.6;color:var(--tx)}
.mc-bulkstep>b:first-child{flex:0 0 auto;width:22px;height:22px;border-radius:999px;background:var(--spark);color:#fff;
  display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}
.mc-app.compact{padding:8px 10px;margin-bottom:6px}
.mc-app.compact .nm{font-size:12.5px}
.mc-app.compact .meta{font-size:10.5px;margin-top:1px}
@media(max-width:860px){.mc-teamlist-split{grid-template-columns:1fr}.mc-teamlist-left{position:static;height:auto}}

.mc-drillpage{max-width:960px;margin:0 auto;padding:32px 24px 80px}
.mc-allsearch-list{display:flex;flex-direction:column;gap:6px;max-height:60vh;overflow-y:auto}
.mc-drillhead{font-family:var(--disp);font-size:26px;font-weight:700;margin:0 0 6px}
.mc-drillsub{color:var(--muted);font-size:14px;margin:0 0 24px}
.mc-crumbs{display:flex;align-items:center;gap:6px;margin-bottom:18px;font-size:12px;flex-wrap:wrap;word-break:keep-all}
.mc-crumbs-b{background:none;border:0;color:var(--ai);font-weight:600;cursor:pointer;padding:2px 0;white-space:normal;word-break:keep-all}
.mc-crumbs-b:hover{text-decoration:underline}
.mc-crumbs-cur{color:var(--faint);font-weight:600;white-space:normal;word-break:keep-all}
.mc-crumbs-sep{color:var(--faint);margin:0 4px}
.mc-divgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px;margin-bottom:24px}
.mc-divcard{text-align:left;background:var(--panel);border:1px solid var(--line2);border-radius:var(--r-md);padding:22px 20px;
  cursor:pointer;transition:border-color .15s,transform .1s,box-shadow .15s;box-shadow:var(--shadow-xs)}
.mc-divcard:hover{border-color:var(--tx);transform:translateY(-2px);box-shadow:var(--shadow-md)}
.mc-divcard.empty{border-style:dashed;background:var(--elev)}
.mc-divcard.empty .mc-divcard-meta{color:var(--spark);font-weight:600}
.mc-divcard-name{font-family:var(--disp);font-size:17px;font-weight:700;margin-bottom:6px}
.mc-divcard-meta{font-size:12px;color:var(--muted)}
.mc-projgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:12px;margin-bottom:20px}
.mc-teamrows{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden;margin-bottom:20px;background:var(--panel)}
.mc-teamrow{display:flex;flex-direction:column;gap:2px;width:100%;text-align:left;padding:11px 16px;border:0;border-bottom:1px solid var(--line);
  background:transparent;color:var(--tx);font-size:13.5px;cursor:pointer}
.mc-teamrow:last-child{border-bottom:0}
.mc-teamrow:hover{background:var(--elev2)}
.mc-teamrow-name{font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-teamrow-sec{display:flex;flex-wrap:wrap;gap:4px;margin-top:2px}
.mc-teamrow-ceo{color:var(--muted);font-size:12.5px}
.mc-emptyhint{grid-column:1/-1;text-align:center;padding:28px 20px;border:1px dashed var(--line2);border-radius:14px;background:var(--elev);color:var(--muted);font-size:13px}
.mc-projcard{text-align:left;background:var(--panel);border:1px solid var(--line2);border-radius:var(--r-sm);padding:16px 18px;
  cursor:pointer;transition:border-color .15s,transform .1s,box-shadow .15s;box-shadow:var(--shadow-xs)}
.mc-projcard:hover{border-color:var(--tx);transform:translateY(-1px);box-shadow:var(--shadow-sm)}
.mc-projcard-name{font-weight:700;font-size:14px;margin-bottom:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;line-height:1.35}
.mc-projcard-meta{font-size:11px;color:var(--faint);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-projcard{min-height:78px;display:flex;flex-direction:column;justify-content:center}
.mc-newprojbtn{color:#fff;border:0;border-radius:11px;padding:14px 20px;font-weight:700;font-size:14px;
  cursor:pointer;width:100%;max-width:320px}
.mc-newprojbtn:hover{opacity:.92}
.mc-pager{display:flex;gap:6px;flex-wrap:wrap;margin:20px 0 8px}
.mc-pager button{min-width:34px;height:34px;padding:0 8px;border-radius:8px;border:1px solid var(--line2);background:var(--panel);
  color:var(--muted);font-size:13px;font-weight:600;cursor:pointer}
.mc-pager button:hover:not(:disabled){border-color:var(--tx)}
.mc-pager button.on{background:var(--spark);border-color:var(--spark);color:#fff}
.mc-pager button:disabled{opacity:.4;cursor:default}
.mc-rail{position:sticky;top:0;height:100vh;overflow-y:auto;border-right:1px solid var(--line);
  padding:14px 12px;background:var(--elev)}
.mc-rail h2,.mc-main h2{font-family:var(--disp);font-size:11px;letter-spacing:.16em;text-transform:uppercase;
  color:var(--muted);margin:0 0 10px;font-weight:600}
.mc-app{position:relative;display:flex;align-items:center;gap:10px;width:100%;text-align:left;
  background:transparent;border:0;border-bottom:1px solid var(--line);cursor:pointer;
  border-radius:0;padding:9px 10px 9px 12px;margin:0;transition:background .12s}
.mc-app:hover{background:var(--elev2)}
.mc-app:last-of-type{border-bottom:0}
.mc-app.sel{background:var(--elev2)}
.mc-app.sel::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--spark)}
.mc-app.sel .nm{color:var(--tx);font-weight:600}
.mc-app.matched{background:transparent}
.mc-app.matched .nm::after{content:"";display:inline-block;width:5px;height:5px;border-radius:50%;
  background:var(--green);margin-left:2px;flex:none}
.mc-app.matched.sel{background:var(--elev2)}
.mc-matchtag{font-size:10px;font-weight:600;letter-spacing:0;color:var(--green);background:var(--green-soft);border-radius:var(--r-pill);padding:1px 7px}
.mc-app .avatar{display:none}
.mc-app .body{min-width:0;flex:1}
.mc-app .nm{font-weight:500;font-size:13px;color:var(--tx);display:flex;align-items:center;gap:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mc-app .meta{color:var(--faint);font-size:11.5px;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mc-applist{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden;box-shadow:var(--shadow-xs)}
  font-weight:600;padding:0 0 7px;border-bottom:1px solid var(--line)}
  font-variant-numeric:tabular-nums;color:var(--tx)}
  font-weight:600;padding:0 0 7px;border-bottom:1px solid var(--line)}
  font-variant-numeric:tabular-nums;color:var(--tx)}
.mc-rowact{position:absolute;top:8px;right:8px;display:none;gap:4px}
.mc-app:hover .mc-rowact{display:flex}
.mc-mini{width:23px;height:23px;border-radius:6px;border:1px solid var(--line2);background:var(--panel);color:var(--muted);font-size:12px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}
.mc-mini:hover{border-color:var(--tx);color:var(--tx)}
.mc-mini.danger{width:auto;padding:0 8px;font-size:11px;font-weight:600}
.mc-mini.danger:hover{border-color:var(--spark);color:#fff;background:var(--spark)}
.mc-confirm{margin:6px 2px 10px;font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.mc-tag{display:inline-flex;align-items:center;gap:4px;font-size:11px;letter-spacing:0;padding:2.5px 7px;
  border-radius:var(--r-pill);font-weight:550;white-space:nowrap;flex-shrink:0;line-height:1.45;
  background:var(--elev2);color:var(--muted);border:1px solid transparent}
.mc-tag.info{background:var(--blue-soft);color:var(--blue)}
.mc-tag.ok{background:var(--green-soft);color:var(--green)}
.mc-tag.warn{background:var(--amber-soft);color:var(--amber)}
.mc-tag.danger{background:var(--spark-soft);color:var(--spark2)}
.mc-tag.neutral{background:transparent;color:var(--faint);border-color:var(--line2)}
.mc-tag.outline{background:transparent;color:var(--muted);border-color:var(--line2);font-weight:500}
.mc-tag.status{background:transparent;border-color:transparent;color:var(--faint);font-weight:500;padding:2px 0}
.mc-tag.status .mc-dotm{width:6px;height:6px}
.mc-tag.status.live .mc-dotm{background:var(--blue)}
.mc-tag svg{opacity:.85}
.mc-dotm{width:5px;height:5px;border-radius:50%;background:currentColor;flex:none;opacity:.85}
.mc-tag.demo{background:rgba(244,114,182,.12);color:var(--purple);border:1px solid rgba(244,114,182,.3)}
.mc-tag.success{background:var(--green-soft);color:var(--green);border:1px solid color-mix(in srgb, var(--c-green) 32%, transparent)}
.mc-tag.info{background:rgba(59,142,240,.12);color:var(--blue);border:1px solid rgba(59,142,240,.3)}
.mc-tag.warn{background:var(--amber-soft);color:var(--amber);border:1px solid color-mix(in srgb, var(--c-yellow) 30%, transparent)}
.mc-tag.danger{background:rgba(255,92,92,.12);color:var(--spark2);border:1px solid rgba(255,92,92,.3)}
.mc-tag.neutral{background:rgba(124,132,147,.14);color:var(--faint);border:1px solid rgba(124,132,147,.3)}
.mc-tag.same-ind{background:rgba(59,142,240,.1);color:var(--blue);border:1px solid rgba(59,142,240,.28);font-weight:600}

.mc-main{padding:18px 28px 60px;min-width:0}
.mc-loadtxt{display:inline-flex;align-items:center;gap:6px}
.mc-loadtxt::before{content:'';width:10px;height:10px;flex:0 0 auto;border:2px solid var(--line2);border-top-color:var(--ai);border-radius:50%;animation:mcspin .7s linear infinite}
.mc-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;height:60vh;text-align:center;color:var(--muted);gap:10px}
.mc-empty .big{font-family:var(--disp);font-size:19px;color:var(--tx)}
.mc-emptystate{display:flex;flex-direction:column;align-items:center;justify-content:center;
  min-height:50vh;text-align:center;gap:9px;padding:40px 24px;color:var(--faint)}
.mc-emptystate svg{color:var(--dim)}
.mc-emptystate .ttl{font-family:var(--disp);font-size:15px;font-weight:600;color:var(--tx);letter-spacing:-.01em}
.mc-emptystate p{margin:0;font-size:12.5px;line-height:1.65;color:var(--faint);white-space:pre-line;max-width:380px}

/* applicant profile */
.mc-prof{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg);padding:20px 22px;margin-bottom:20px;position:relative;overflow:hidden;box-shadow:var(--shadow-sm)}
.mc-profgrid{display:grid;grid-template-columns:220px 1fr;gap:28px}
@media(max-width:760px){.mc-profgrid{grid-template-columns:1fr}}
.mc-profleft{display:flex;flex-direction:column;gap:10px;border-right:1px solid var(--line);padding-right:24px}
@media(max-width:760px){.mc-profleft{border-right:0;border-bottom:1px solid var(--line);padding-right:0;padding-bottom:16px}}
.mc-profright{min-width:0}
.mc-prof .co{font-family:var(--body);font-size:19px;font-weight:700;line-height:1.25}
.mc-prof .tagline{color:var(--muted);font-size:12.5px;line-height:1.5}
.mc-profcontact{display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted);margin-top:2px}
.mc-ps{display:flex;flex-direction:column;gap:14px}
.mc-ps .cell{padding:0;border-bottom:1px solid var(--line);padding-bottom:14px}
.mc-ps .cell:last-child{border-bottom:0;padding-bottom:0}
.mc-ps .lab{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--faint);margin-bottom:6px;font-weight:600}
.mc-ps .lab.p,.mc-ps .lab.s{color:var(--faint)}
.mc-chips{display:flex;gap:6px;flex-wrap:wrap}
.mc-chip{font-size:11px;padding:2.5px 9px;border-radius:var(--r-pill);background:var(--elev2);border:1px solid transparent;color:var(--muted);font-weight:500}
.mc-chip.sec{background:var(--elev2);border-color:transparent;color:var(--muted)}
.mc-chip.tech{background:transparent;border-color:var(--c-blue);color:var(--c-blue);font-weight:600}

/* controls */
.mc-ctrl{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-md);padding:18px 20px;margin-bottom:20px;box-shadow:var(--shadow-xs)}
.mc-ctrl-lbl{font-size:10px;font-weight:600;letter-spacing:.1em;color:var(--faint);text-transform:uppercase;margin-bottom:9px}
.mc-modes{display:flex;gap:6px;flex-wrap:wrap}
.mc-mode{padding:6px 12px;border-radius:var(--r-sm);background:var(--panel);border:1px solid var(--line2);
  color:var(--muted);font-size:12.5px;font-weight:500;transition:border-color .14s,color .14s,background .14s}
.mc-mode.on{background:var(--elev2);border-color:var(--tx);color:var(--tx);font-weight:550}
.mc-mode.chk{display:inline-flex;align-items:center;cursor:pointer;gap:2px}
.mc-mode.chk input{cursor:pointer;accent-color:var(--tx);width:13px;height:13px}
.mc-mode.chk.fixed{cursor:default}
.mc-sublabelblock{margin-top:11px}
.mc-sublabelblock:first-child{margin-top:0}
.mc-sublabel{font-size:11px;font-weight:700;letter-spacing:.01em;color:var(--faint);margin-bottom:2px}
.mc-dangerbanner{display:flex;align-items:center;gap:14px;justify-content:space-between;flex-wrap:wrap;
  margin:0 0 16px;padding:14px 16px;border-radius:12px;background:var(--spark-soft);
  border:1px solid rgba(255,92,92,.4)}
.mc-dangerbanner b{font-size:13.5px;color:var(--spark2)}
.mc-dangerbanner .sub{margin-top:4px;font-size:12px;line-height:1.65;color:var(--tx);max-width:760px}
.mc-seedbanner{display:flex;align-items:center;gap:14px;justify-content:space-between;
  margin:0 0 16px;padding:14px 16px;border-radius:12px;background:var(--blue-soft);
  border:1px solid rgba(59,142,240,.28)}
.mc-seedbanner b{font-size:13.5px;color:var(--tx)}
.mc-seedbanner .sub{margin-top:4px;font-size:12px;line-height:1.65;color:var(--muted);max-width:760px}
.mc-seedbanner button{flex:0 0 auto}
.mc-dirblurb{margin-top:3px;font-size:12px;line-height:1.6;color:var(--muted);text-align:left;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

.mc-ctrl-toggle{display:flex;align-items:center;gap:12px;width:100%;padding:0;border:0;background:transparent;text-align:left}
.mc-ctrl-toggle .ttl{font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--tx);white-space:nowrap}
.mc-ctrl-toggle .sum{flex:1;min-width:0;font-size:12px;color:var(--faint);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.mc-ctrl-toggle .chev{flex:none;color:var(--faint);display:inline-flex;transition:transform .18s}
.mc-ctrl-toggle .chev.open{transform:rotate(180deg)}
.mc-ctrl-toggle:hover .sum,.mc-ctrl-toggle:hover .chev{color:var(--muted)}
.mc-ctrl.closed .mc-ctrl-body{display:none}
.mc-ctrl.open .mc-ctrl-body{margin-top:18px;padding-top:18px;border-top:1px solid var(--line);
  animation:mcCtrlIn .2s cubic-bezier(.16,1,.3,1) both}
@keyframes mcCtrlIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.mc-row{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:14px}
.mc-search{flex:1;min-width:220px;display:flex;align-items:center;gap:8px;background:var(--bg);border:1px solid var(--line2);border-radius:10px;padding:0 12px}
.mc-search input{flex:1;background:transparent;border:0;outline:0;color:var(--tx);font-family:inherit;font-size:13px;padding:10px 0}
.mc-search input::placeholder{color:var(--faint)}
.mc-loadmatches{text-align:center;padding:64px 20px;font-family:var(--body);font-size:18px;font-weight:600;letter-spacing:.12em;text-transform:uppercase;color:var(--faint);animation:mcpulse 1.1s ease-in-out infinite}
@keyframes mcpulse{0%,100%{opacity:.4}50%{opacity:1}}
.mc-skel-label{font-size:11px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--faint);margin-bottom:4px}
.mc-emptyhint{display:flex;align-items:center;gap:8px;padding:10px 2px;color:var(--faint);font-size:12.5px}
.mc-emptyhint .ic{font-size:16px;opacity:.8}
.mc-skel-card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px}
.mc-skel-row{display:flex;gap:14px;align-items:flex-start}
.mc-skel-circle{width:54px;height:54px;border-radius:50%;background:var(--elev2);flex:0 0 auto;animation:mcskel 1.3s ease-in-out infinite}
.mc-skel-line{height:11px;border-radius:6px;background:var(--elev2);margin-bottom:9px;animation:mcskel 1.3s ease-in-out infinite}
@keyframes mcskel{0%,100%{opacity:.5}50%{opacity:1}}
.mc-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 14px;border-radius:var(--r-sm);
  border:1px solid var(--line2);background:var(--panel);color:var(--tx);font-weight:550;font-size:13px;white-space:nowrap;
  letter-spacing:-.005em;transition:background .14s,border-color .14s,color .14s,box-shadow .14s;box-shadow:var(--shadow-xs)}
.mc-btn:hover{background:var(--elev2);border-color:var(--faint)}
.mc-btn:active{transform:translateY(.5px)}
.mc-btn:disabled{opacity:.45;cursor:default;box-shadow:none}
.mc-btn svg{opacity:.7}
.mc-btn.primary,.mc-btn.accent{background:var(--spark);border-color:var(--spark);color:#fff;font-weight:600;box-shadow:var(--shadow-spark)}
.mc-btn.primary:hover,.mc-btn.accent:hover{background:var(--spark2);border-color:var(--spark2)}
.mc-btn.primary svg,.mc-btn.accent svg{opacity:.9}
.mc-btn.ink{background:var(--ink);border-color:var(--ink);color:var(--bg);font-weight:600;box-shadow:var(--shadow-sm)}
.mc-btn.ink:hover{background:#282C36;border-color:#282C36}
:root[data-theme="dark"] .mc-btn.ink:hover{background:#F4F5F8}
.mc-btn.quiet{border-color:transparent;background:transparent;color:var(--muted);box-shadow:none}
.mc-btn.quiet:hover{background:var(--elev2);color:var(--tx);border-color:transparent}
.mc-btn.plain{border-color:var(--line2);background:var(--panel);color:var(--muted)}
.mc-btn.sm{padding:6px 11px;font-size:12px;border-radius:7px}
.mc-topicnow{font-size:11.5px;color:var(--faint);padding:0;margin-top:6px}
.mc-topicnow b{color:var(--ai);font-weight:600}
.mc-airs{display:flex;gap:6px;margin-top:10px;padding-top:9px;border-top:1px solid var(--line);font-size:12px;line-height:1.55;color:var(--muted)}
.mc-airs .ic{color:var(--faint);flex:none}
.mc-poolsum{font-size:12px;color:var(--muted);background:transparent;border:0;border-radius:0;
  padding:0 2px 14px;margin:0 0 4px;display:flex;flex-direction:column;gap:3px;line-height:1.55}
.mc-poolsum b{color:var(--tx);font-weight:550;font-variant-numeric:tabular-nums}
.mc-poolsum .why{color:var(--faint);font-size:11.5px}
.mc-linkbtn{background:none;border:0;padding:0;font:inherit;color:var(--blue);font-weight:600;
  text-decoration:underline;text-underline-offset:2px;cursor:pointer}
.mc-poolsum .warn{color:var(--amber);font-weight:550;background:var(--amber-soft);
  border-radius:var(--r-sm);padding:7px 10px;margin-top:4px;font-size:11.5px;line-height:1.5}
.mc-exclnow{font-size:11.5px;color:var(--faint);padding:0;margin-top:8px}
.mc-exclnow b{color:var(--spark2);font-weight:600}
.mc-exclsec{margin-top:16px;padding-top:14px;border-top:1px solid var(--line);display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
@media(max-width:860px){.mc-exclsec{grid-template-columns:1fr 1fr}}
@media(max-width:560px){.mc-exclsec{grid-template-columns:1fr}}
@media(max-width:680px){.mc-exclsec{grid-template-columns:1fr}}
.mc-industryex{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.mc-industrychip{font-size:11.5px;font-weight:500;padding:5px 11px;border-radius:var(--r-pill);cursor:pointer;
  border:1px solid var(--line2);background:var(--panel);color:var(--muted);transition:background .13s,border-color .13s,color .13s}
.mc-industrychip:hover{border-color:var(--faint);color:var(--tx)}
.mc-industrychip.on{background:var(--spark-soft);border-color:var(--spark);color:var(--spark2);font-weight:600}
.mc-industrychip.clear{border-style:dashed;color:var(--faint)}
.mc-exclhd{font-size:11px;font-weight:700;letter-spacing:.04em;color:var(--faint);text-transform:uppercase;margin-bottom:8px;display:flex;align-items:center}
.mc-slider{display:flex;align-items:center;gap:10px;margin:7px 0}
.mc-slider label{width:88px;font-size:12px;color:var(--muted)}
.mc-slider .v{width:34px;text-align:right;font-family:var(--mono);font-size:12px;color:var(--tx)}
.mc-slider input[type=range]{flex:1;accent-color:var(--spark);height:4px}
.mc-toggles{display:flex;gap:8px;flex-wrap:wrap;margin-top:0}
.mc-tg{display:inline-flex;align-items:center;gap:6px;padding:5px 10px;border-radius:8px;background:var(--elev);
  border:1px solid var(--line);font-size:12px;color:var(--muted)}
.mc-tg input{accent-color:var(--spark)}
.mc-link{background:none;border:0;color:var(--muted);font-size:12px;text-decoration:underline;padding:0;margin-top:10px}

/* results */
.mc-status{display:flex;align-items:center;gap:10px;font-size:12px;color:var(--muted);margin:22px 0 14px;
  padding-bottom:12px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.mc-status h2{font-family:var(--disp);font-size:15px;font-weight:600;letter-spacing:-.01em;color:var(--tx);
  margin:0;text-transform:none}
.mc-directcmp{margin-bottom:16px;padding:0;background:transparent;border:0;border-radius:0}
.mc-directcmp-lbl{font-size:12px;font-weight:500;margin-bottom:7px;color:var(--faint)}
.mc-directcmp-hits{position:absolute;top:100%;left:0;right:0;margin-top:4px;background:var(--panel);border:1px solid var(--line2);
  border-radius:10px;box-shadow:0 8px 20px rgba(0,0,0,.08);z-index:20;max-height:260px;overflow-y:auto}
.mc-directcmp-hit{display:block;width:100%;text-align:left;padding:9px 12px;border:0;background:none;cursor:pointer;font-size:13px;
  border-bottom:1px solid var(--line)}
.mc-directcmp-hit:last-child{border-bottom:0}
.mc-directcmp-hit:hover{background:var(--elev)}
.mc-aibadge{font-size:10px;font-weight:700;letter-spacing:.08em;padding:2px 7px;border-radius:5px;background:rgba(59,142,240,.12);color:var(--ai);border:1px solid var(--ai-dim)}
.mc-directcheck{margin-top:10px;padding:12px 14px;background:var(--panel);border:1px solid var(--line);border-radius:10px}
.mc-directcheck p{margin:0 0 8px;font-size:12.5px;color:var(--muted);line-height:1.6}
.mc-directcheck p:last-child{margin-bottom:0}
.mc-directcheck-res p b{color:var(--tx)}
.mc-directcheck-sub{font-size:12px;color:var(--muted)}
.mc-res{display:flex;flex-direction:column;gap:9px}
.mc-card{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden;
  transition:border-color .16s,box-shadow .16s;box-shadow:var(--shadow-xs)}
.mc-card:hover{border-color:var(--line2);box-shadow:var(--shadow-sm)}
.mc-cardhead{display:grid;grid-template-columns:64px 1fr auto;gap:18px;align-items:flex-start;
  padding:16px 18px;width:100%;background:none;border:0;text-align:left}
.mc-scorecol{display:flex;flex-direction:column;align-items:center;gap:2px;padding-top:1px}
.mc-matchbtn{align-self:start;font-family:var(--body);font-size:12.5px;font-weight:600;letter-spacing:-.005em;
  color:#fff;background:var(--spark);border:1px solid var(--spark);border-radius:var(--r-sm);padding:8px 15px;
  cursor:pointer;white-space:nowrap;box-shadow:var(--shadow-xs);transition:filter .15s,box-shadow .15s}
.mc-matchbtn:hover{filter:brightness(1.05);box-shadow:var(--shadow-spark)}
.mc-matchbtn:active{transform:translateY(.5px)}
.mc-matchbtn.on{background:var(--green);border-color:var(--green);box-shadow:none}
.mc-card.matched{border-color:color-mix(in srgb,var(--green) 32%,var(--line))}
/* request flow + scheduling */
.mc-reqwrap{display:flex;align-items:center;gap:8px;align-self:start}
.mc-matchbtn.req{background:var(--spark);border-color:var(--spark)}
.mc-matchcnt{font-size:11px;font-weight:550;color:var(--green);background:var(--green-soft);border:0;
  border-radius:var(--r-pill);padding:4px 10px;white-space:nowrap}
.mc-reqstate{font-size:11.5px;font-weight:550;color:var(--muted);background:var(--elev2);border:0;
  border-radius:var(--r-pill);padding:6px 11px;white-space:nowrap}
.mc-reqstate.mid{color:var(--blue);background:var(--blue-soft)}
.mc-sched{max-width:1180px;margin:0 auto;padding:22px 20px 60px}
.mc-sched-hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap;gap:12px}
.mc-sched-hd h2{font-family:var(--disp);font-size:20px;font-weight:700;letter-spacing:.06em;margin:0;color:var(--tx)}
.mc-roleseg{display:flex;align-items:center;gap:6px}
.mc-roleseg-l{font-size:11px;color:var(--muted);margin-right:4px}
.mc-roleb{font-size:12px;font-weight:700;padding:6px 13px;border-radius:8px;border:1px solid var(--line2);background:var(--panel);color:var(--muted);cursor:pointer}
.mc-roleb.on{background:var(--spark);border-color:var(--spark);color:#fff}
.mc-sched-grid{display:grid;grid-template-columns:minmax(320px,1fr) minmax(360px,1.1fr);gap:18px;align-items:start}
@media(max-width:820px){.mc-sched-grid{grid-template-columns:1fr}}
.mc-sched-left{display:flex;flex-direction:column;gap:12px}
.mc-obx,.mc-sched-right{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-md);padding:16px 18px;box-shadow:var(--shadow-xs)}
.mc-msearch{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-md);padding:12px 14px;box-shadow:var(--shadow-xs)}
.mc-msearch .mc-in{max-width:520px;flex:1}
.mc-msearch-row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.mc-obx-h{font-size:12px;font-weight:600;color:var(--muted);margin-bottom:10px}
.mc-obx-h span{color:var(--muted);font-weight:600}
.mc-obx-empty{font-size:12px;color:var(--muted);padding:14px;text-align:center;background:var(--bg);border:1px dashed var(--line2);border-radius:10px;line-height:1.5}
.mc-obx-scroll{max-height:420px;overflow-y:auto;padding-right:6px;margin-right:-4px}
.mc-mail{border:1px solid var(--line2);border-radius:10px;padding:10px 11px;margin-bottom:8px;background:var(--bg)}
.mc-mail-top{display:flex;align-items:center;gap:7px;margin-bottom:5px}
.mc-mail-role{font-size:10px;font-weight:700;border-radius:5px;padding:2px 7px;letter-spacing:.04em}
.mc-mail-to{font-size:11px;color:var(--muted);font-family:var(--mono,monospace)}
.mc-mail-when{font-size:10.5px;color:var(--faint);margin-left:auto;font-variant-numeric:tabular-nums}
.mc-mail-subj{font-size:12.5px;font-weight:700;color:var(--tx);margin-bottom:4px;line-height:1.4}
.mc-mail-body{font-size:11.5px;color:var(--muted);white-space:pre-wrap;line-height:1.5}
.mc-mail-open{margin-top:7px;font-size:11.5px;font-weight:700;color:var(--blue);background:rgba(59,142,240,.1);border:1px solid rgba(59,142,240,.28);border-radius:7px;padding:5px 11px;cursor:pointer}
.mc-msrow{display:flex;justify-content:space-between;width:100%;font-size:12.5px;padding:8px 10px;border:1px solid var(--line2);border-radius:8px;background:var(--bg);margin-top:6px;cursor:pointer;color:var(--tx)}
.mc-msrow span{color:var(--muted);font-size:11px}
.mc-mhist{margin-top:12px;border-top:1px solid var(--line2);padding-top:10px}
.mc-mhist-h{font-size:12px;font-weight:700;color:var(--tx);margin-bottom:7px}
.mc-mhrow{display:flex;align-items:center;gap:8px;width:100%;font-size:12px;padding:7px 9px;border:1px solid var(--line2);border-radius:8px;background:var(--bg);margin-top:5px;cursor:pointer;text-align:left;color:var(--tx)}
.mc-mhrow.on{border-color:var(--line2);background:var(--elev2)}
.mc-mh-co{font-weight:700;flex:1}
.mc-spill{font-size:11px;font-weight:550;border-radius:var(--r-pill);padding:2.5px 8px;white-space:nowrap}
.mc-spill.new{color:var(--muted);background:var(--elev2)}
.mc-spill.mid{color:var(--blue);background:var(--blue-soft)}
.mc-spill.stuck{color:var(--amber);background:var(--amber-soft)}
.mc-spill.done{color:var(--orange);background:var(--orange-soft)}
.mc-reqstate.stuck{color:var(--amber);background:var(--amber-soft)}
.mc-sched-empty{font-size:13px;color:var(--muted);line-height:1.6;padding:26px 18px;text-align:center}
.mc-rp-h{display:flex;align-items:center;gap:8px;font-size:15px;margin-bottom:14px}
.mc-waitband{font-size:12.5px;color:var(--blue);background:var(--blue-soft);border:1px solid transparent;
  border-radius:9px;padding:9px 12px;margin-bottom:14px;line-height:1.5}
.mc-waitband.urgent{color:var(--spark2);background:rgba(220,38,38,.07);border-color:rgba(220,38,38,.2)}
.mc-waitband.done{color:var(--green);background:var(--green-soft);border-color:color-mix(in srgb, var(--c-green) 24%, transparent)}
.mc-faint{color:var(--faint)}
.mc-mono{font-family:var(--mono,monospace);font-size:11px;color:var(--muted)}
.mc-rp-lbl{font-size:12px;font-weight:700;color:var(--tx);margin:10px 0 8px}
.mc-rp-info{font-size:12px;color:var(--muted);background:var(--bg);border:1px solid var(--line2);border-radius:10px;padding:12px;line-height:1.6}
.mc-slotgrid{display:flex;flex-direction:column;gap:6px;max-height:320px;overflow:auto;padding-right:4px;margin-bottom:12px}
.mc-slotday{display:flex;align-items:center;gap:6px}
.mc-slotdate{font-size:11px;color:var(--muted);width:92px;flex:none;font-variant-numeric:tabular-nums}
.mc-slot{font-size:11.5px;font-weight:600;padding:6px 11px;border:1px solid var(--line2);border-radius:7px;background:var(--bg);color:var(--tx);cursor:pointer}
.mc-slot.on{background:var(--c-blue);border-color:var(--c-blue);color:#fff}
.mc-choicelist{display:flex;flex-direction:column;gap:7px;margin-bottom:12px}
.mc-choice{font-size:12.5px;font-weight:600;padding:10px 13px;border:1px solid var(--line2);border-radius:9px;background:var(--bg);color:var(--tx);cursor:pointer;text-align:left}
.mc-choice.on{background:var(--elev2);border-color:var(--tx);color:var(--tx)}
.mc-rp-final{font-size:14px;font-weight:700;color:var(--green);background:var(--green-soft);border-radius:10px;padding:12px 14px;margin-bottom:6px}

.mc-backbtn{font-size:12px;font-weight:700;color:var(--muted);background:none;border:none;cursor:pointer;padding:0 0 10px}
.mc-dash-h{font-size:14px;font-weight:700;color:var(--tx);margin-bottom:12px;display:flex;align-items:center;gap:8px}
.mc-dash-h span{color:var(--muted);font-weight:600}
.mc-dash-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:18px 10px;margin-bottom:20px;
  padding:16px 4px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
@media(max-width:720px){.mc-dash-stats{grid-template-columns:repeat(2,1fr)}}
.mc-dstat{border:0;background:transparent;padding:0;text-align:left;cursor:default}
.mc-dstat b{display:block;font-family:var(--disp);font-size:28px;font-weight:700;line-height:1;letter-spacing:-.01em}
.mc-dstat span{font-size:11.5px;color:var(--muted);font-weight:500;white-space:nowrap}
.mc-dstat.zero b{color:var(--line2)}
.mc-dstat.zero span{color:var(--faint);font-weight:500}
.mc-dstat.urgent b{color:var(--c-red)}
.mc-dstat.new b{color:var(--tx)}
.mc-dstat.mid b{color:var(--c-blue)}
.mc-dstat.stuck b{color:var(--c-yellow)}
.mc-dstat.done b{color:var(--c-orange)}
.mc-dstat.fin b{color:var(--c-green)}
.mc-dstat.miss b{color:var(--c-pink)}
.mc-dstat.cx b{color:var(--faint)}
.mc-dstat.zero b{color:var(--line2)}
.mc-dgroup{margin-bottom:14px}
.mc-dgroup-h{display:flex;align-items:center;gap:8px;margin-bottom:8px}
.mc-dgroup-d{font-size:11px;color:var(--muted)}
.mc-drow{display:flex;align-items:center;gap:9px;width:100%;padding:9px 12px;border:0;
  border-bottom:1px solid var(--line);border-radius:0;background:transparent;margin:0;cursor:pointer;
  text-align:left;transition:background .12s}
.mc-drow:hover{background:var(--elev2)}
.mc-drow:last-child{border-bottom:0}
.mc-drow-co{font-size:12.5px;color:var(--tx);flex:1}
.mc-drow-meta{font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap;margin-left:auto}
.mc-drow-open{font-size:11.5px;font-weight:500;color:var(--faint);white-space:nowrap;transition:color .12s;padding-left:6px}
.mc-drow:hover .mc-drow-open{color:var(--tx)}
.mc-cal{border:1px solid var(--line2);border-radius:12px;padding:12px;background:var(--bg)}
.mc-cal-mon{font-size:11px;color:var(--muted);text-align:center;margin-bottom:8px;font-variant-numeric:tabular-nums}
.mc-cal-wd{display:grid;grid-template-columns:repeat(7,1fr);margin-bottom:5px}
.mc-cal-wd span{font-size:10.5px;color:var(--muted);text-align:center}
.mc-cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px}
.mc-cal-d{position:relative;aspect-ratio:1/1;border:1px solid transparent;border-radius:8px;background:var(--panel);font-size:12px;color:var(--tx);cursor:pointer;display:flex;align-items:center;justify-content:center;font-variant-numeric:tabular-nums}
.mc-cal-d:hover:not(.off):not(.sel){border-color:var(--line2)}
.mc-cal-d.off{color:var(--faint);opacity:.35;cursor:default;background:transparent}
.mc-cal-d.has{background:rgba(59,142,240,.1);color:var(--blue);font-weight:700}
.mc-cal-d.sel{background:var(--c-blue);color:#fff;border-color:var(--c-blue);font-weight:700}
.mc-cal-dot{position:absolute;bottom:4px;width:4px;height:4px;border-radius:50%;background:currentColor}
.mc-cal-times{margin-top:12px;border-top:1px solid var(--line2);padding-top:10px}
.mc-cal-times-h{font-size:12px;font-weight:700;color:var(--tx);margin-bottom:8px}
.mc-cal-add{display:flex;gap:8px;align-items:center;margin-bottom:9px}
.mc-timein{max-width:132px}
.mc-cal-chips,.mc-slotsummary{display:flex;flex-wrap:wrap;gap:6px}
.mc-slotchip{display:inline-flex;align-items:center;gap:7px;font-size:11.5px;font-weight:600;padding:5px 7px 5px 10px;border-radius:7px;background:var(--elev);border:1px solid var(--line2);color:var(--tx);font-variant-numeric:tabular-nums}
.mc-slotchip.on{background:rgba(59,142,240,.1);border-color:rgba(59,142,240,.3);color:var(--blue)}
.mc-slotchip.blocked{opacity:.55;text-decoration:line-through;color:var(--muted);background:var(--bg)}
.mc-cal-blocked{margin-top:8px;font-size:11px;color:var(--muted);display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.mc-slotchip button{border:none;background:none;color:inherit;cursor:pointer;font-size:11px;opacity:.65;padding:0;line-height:1}
.mc-slotchip button:hover{opacity:1}
.mc-rank{font-family:var(--disp);font-weight:600;font-size:11px;color:var(--faint);text-align:center;
  font-variant-numeric:tabular-nums;letter-spacing:.06em}
.mc-rank.top{color:var(--tx)}
.mc-co{font-weight:600;font-size:16px;letter-spacing:-.015em;color:var(--tx);display:flex;align-items:center;gap:8px;flex-wrap:wrap;line-height:1.35}
.mc-co .batch{font-size:10.5px;color:var(--faint);font-family:var(--mono)}
.mc-cardmeta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:5px}
.mc-cardmeta-txt{font-size:11px;color:var(--faint)}
.mc-cardtabs{display:flex;gap:16px;border-bottom:1px solid var(--line);margin:14px 0 12px}
.mc-cardtabs-b{padding:0 0 7px;border:0;border-bottom:1.5px solid transparent;background:transparent;color:var(--faint);font-size:11.5px;font-weight:550;cursor:pointer;letter-spacing:0;transition:color .14s}
.mc-cardtabs-b:hover{color:var(--muted)}
.mc-cardtabs-b.on{color:var(--spark2);font-weight:600;border-bottom-color:var(--spark)}
.mc-reasons{display:flex;flex-direction:column;gap:3px}
.mc-pro,.mc-watch{font-size:12.5px;display:flex;gap:7px;align-items:flex-start;line-height:1.5}
.mc-pro svg,.mc-watch svg{flex:none;margin-top:2px}
.mc-pro{color:var(--tx)} .mc-pro svg{color:var(--green)}
.mc-watch{color:var(--muted)} .mc-watch svg{color:var(--amber)}
.mc-secrow{display:flex;gap:5px;flex-wrap:wrap;align-items:center}
.mc-bd{display:grid;grid-template-columns:repeat(5,1fr);gap:7px;margin-top:9px}
.mc-bd.pending{opacity:.55}
.mc-bd-big{grid-template-columns:1fr;gap:10px;margin-top:12px}
.mc-bd-big .mc-bd-i{font-size:12.5px;color:var(--muted)}
.mc-bd-big .mc-bd-k{margin-bottom:5px}
.mc-bd-big .mc-bd-k b{font-size:13px}
.mc-bd-big .mc-bd-bar{height:8px;border-radius:4px}
.mc-bdcap{font-size:9px;letter-spacing:.06em;font-weight:700;color:var(--faint);text-transform:uppercase;margin-top:9px}
.mc-bd-i{font-size:9.5px;color:var(--faint)}
.mc-bd-k{display:flex;justify-content:space-between;margin-bottom:3px;align-items:baseline}
.mc-bd-k b{color:var(--muted);font-family:var(--mono);font-weight:600;font-size:10px}
.mc-bd-bar{display:block;height:4px;border-radius:3px;background:var(--elev2);overflow:hidden}
.mc-bd-bar i{display:block;height:100%;border-radius:3px;transition:width .5s ease}
.mc-prov{display:inline-flex;align-items:center;gap:3px;font-size:10px;color:var(--faint)}
.mc-whybullets{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.mc-whybullets li{display:flex;align-items:baseline;gap:7px;font-size:12.5px;line-height:1.5;color:var(--tx)}
.mc-whybullets li .ic{flex:none;font-size:12px}
.mc-whybullets li b{flex:none;font-weight:700;color:var(--muted);font-size:11px;min-width:28px}
.mc-whybullets li.watch{color:var(--spark2)}
.mc-whybullets li.watch b{color:var(--spark2)}
@media(max-width:680px){.mc-cardhead{grid-template-columns:28px 50px 1fr auto;gap:9px}}
.mc-field{padding-bottom:16px;border-bottom:1px solid var(--line)}
.mc-field:last-child{padding-bottom:0;border-bottom:0}
.mc-field .lab{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--faint);margin-bottom:6px;font-weight:700}
.mc-pii{display:inline-flex;align-items:center;gap:6px}
.mc-contactrows{display:flex;flex-direction:column;gap:6px;margin-top:7px}
.mc-contactrow{display:flex;align-items:center;gap:9px;font-size:13px}
.mc-contactrow .k{flex:0 0 62px;font-size:11px;color:var(--faint);font-weight:600}
.mc-contactrow .v{color:var(--tx);user-select:all}
.mc-reveal{font-size:10px;border:1px solid var(--line2);background:var(--elev);color:var(--muted);border-radius:5px;padding:1px 6px}
.mc-copybtn{border:1px solid var(--line2);background:var(--elev);color:var(--faint);border-radius:5px;width:19px;height:19px;font-size:11px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;padding:0}
.mc-copybtn:hover{color:var(--ai);border-color:var(--ai-dim)}

.mc-gauge{width:100%;flex-shrink:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px}
.mc-gauge-n{font-family:var(--disp);font-weight:600;font-size:27px;line-height:1;color:var(--tx);
  font-variant-numeric:tabular-nums;letter-spacing:-.03em}
.mc-gauge-track{width:34px;height:3px;border-radius:2px;background:var(--line);overflow:hidden}
.mc-gauge-track i{display:block;height:100%;border-radius:2px;background:var(--tx);opacity:.75;transition:width .45s ease}

.mc-foot{margin-top:24px;border-top:1px solid var(--line);padding-top:14px;color:var(--faint);font-size:11.5px;line-height:1.7}
.mc-foot b{color:var(--muted)}
@media (prefers-reduced-motion: reduce){*{transition:none!important}}
.mc-cell{background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:10px 12px}
.mc-chip.removable{display:inline-flex;align-items:center;gap:5px;background:var(--elev2);border-color:var(--line2);color:var(--tx)}
.mc-chip.removable button{border:0;background:none;color:var(--faint);font-size:13px;line-height:1;padding:0;cursor:pointer}
.mc-chip.removable button:hover{color:var(--spark)}
.mc-helpinput{flex:1;min-width:130px;background:transparent;border:0;outline:0;color:var(--tx);font-family:inherit;font-size:12px;padding:4px 2px}
.mc-helpinput::placeholder{color:var(--faint)}
.mc-suggest{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.mc-sgchip{font-size:11px;padding:2px 9px;border-radius:20px;background:transparent;border:1px dashed var(--line2);color:var(--muted)}
.mc-sgchip:hover{border-style:solid;border-color:var(--tx);color:var(--tx)}
.mc-tag.add{background:rgba(59,142,240,.12);color:var(--blue);border:1px solid rgba(59,142,240,.3)}
.mc-cohort{display:flex;gap:6px;align-items:center;margin-bottom:8px}
.mc-select{flex:1;width:100%;min-width:0;max-width:100%;box-sizing:border-box;background:var(--elev);border:1px solid var(--line2);border-radius:9px;color:var(--tx);font-family:inherit;font-size:13px;padding:7px 9px}
.mc-icobtn{flex:none;width:32px;height:32px;border-radius:9px;border:1px solid var(--line2);background:var(--elev);color:var(--muted);font-size:17px;line-height:1;cursor:pointer}
.mc-icobtn:hover{border-color:var(--tx);color:var(--tx)}
.mc-btn.sm{padding:7px 11px;font-size:12.5px}
.mc-iconbtn{flex:0 0 auto;width:32px;height:32px;border-radius:9px;border:1px solid var(--line2);background:var(--elev);color:var(--muted);font-size:15px;line-height:1}
.mc-iconbtn:hover{border-color:var(--tx);color:var(--tx)}
.mc-addbtn{display:block;width:100%;text-align:center;padding:9px;border-radius:10px;border:1px dashed var(--line2);background:transparent;color:var(--muted);font-size:12.5px;font-weight:600;margin-top:6px}
.mc-addbtn:hover{border-color:var(--tx);color:var(--tx);border-style:solid}
.mc-addbtn:disabled{opacity:.45;cursor:default}
.mc-addbtn:disabled:hover{border-color:var(--line2);color:var(--muted);border-style:dashed}
.mc-newco{display:flex;gap:6px;margin-bottom:10px}
.mc-newco-lbl{display:block;font-size:11px;font-weight:700;color:var(--faint);margin-bottom:4px}
.mc-newco-preview{font-size:12px;color:var(--muted);background:var(--elev);border:1px solid var(--line);border-radius:8px;padding:6px 10px}
.mc-form{background:var(--panel);border:1px solid var(--line2);border-radius:14px;padding:16px;margin-bottom:16px}
.mc-formhead{display:flex;justify-content:space-between;align-items:center;font-family:var(--disp);font-weight:600;font-size:15px;margin-bottom:10px}
.mc-x{border:0;background:none;color:var(--faint);font-size:18px;cursor:pointer;line-height:1}
.mc-in{width:100%;background:var(--bg);border:1px solid var(--line2);border-radius:8px;color:var(--tx);font-family:inherit;font-size:12.5px;padding:8px 10px;margin-bottom:8px;resize:vertical}
.mc-in::placeholder{color:var(--faint)}
.mc-in2{display:flex;gap:8px}
.mc-in2>.mc-formfield{flex:1;min-width:0}
@media(max-width:480px){.mc-in2{flex-direction:column;gap:14px}}
.mc-formfield{display:flex;flex-direction:column}
.mc-formfield-lab{font-size:12.5px;font-weight:700;color:var(--tx);margin-bottom:5px}
.mc-formfield-lab .req{color:var(--spark);margin-left:3px}
.mc-formfield .mc-in{margin-bottom:0}
.mc-drop{border:1px dashed var(--line2);border-radius:8px;padding:10px;text-align:center;color:var(--faint);font-size:11.5px;margin-bottom:10px}
.mc-drop.on{border-color:var(--tx);color:var(--tx);background:var(--elev2)}
.mc-deck{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:8px;border:1px solid var(--ai);background:rgba(59,142,240,.08);color:var(--ai);font-size:11.5px;font-weight:600;cursor:pointer;text-decoration:none}
.mc-deck:hover{background:rgba(59,142,240,.16)}
.mc-decknote{margin-top:6px;font-size:10.5px;color:var(--faint);line-height:1.55}
@media(max-width:720px){.mc-wrap{grid-template-columns:1fr}.mc-rail{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)}}
/* nav */
.mc-nav{display:flex;gap:2px;flex-wrap:nowrap;flex-shrink:1;min-width:0}
.mc-navbtn{padding:6px 10px;border-radius:8px;border:1px solid transparent;background:transparent;color:var(--muted);font-family:var(--disp);font-size:11.5px;letter-spacing:.05em;font-weight:600;cursor:pointer;white-space:nowrap;flex-shrink:0}
.mc-navbtn:hover{color:var(--tx);background:var(--elev)}
.mc-navbtn.on{color:var(--tx);border-color:var(--line2);background:var(--elev2);font-weight:600}
:root[data-theme="dark"] .mc-navbtn.on{color:var(--select);background:rgba(255,92,92,.16)}
/* omnibox */
.mc-omni{display:flex;align-items:center;gap:7px;background:var(--elev);border:1px solid var(--line2);border-radius:9px;padding:7px 10px;margin-bottom:9px}
.mc-omni span{color:var(--faint);font-size:13px}
.mc-omni input{flex:1;min-width:0;background:transparent;border:0;outline:0;color:var(--tx);font-family:inherit;font-size:12.5px}
.mc-omnix{border:0;background:transparent;color:var(--faint);cursor:pointer;font-size:14px;padding:0 2px}
.mc-omni.big{padding:9px 13px;flex:1;min-width:200px}
.mc-omni.big input{font-size:13.5px}
/* more tab */
.mc-more{display:block;width:100%;text-align:center;padding:9px;border:0;border-top:1px solid var(--line);
  background:transparent;color:var(--faint);font-size:12px;font-weight:500;cursor:pointer;
  border-radius:0 0 var(--r-md) var(--r-md);transition:color .14s,background .14s}
.mc-more:hover{background:var(--elev2);color:var(--tx)}
.mc-cardbtns{display:grid;grid-template-columns:1fr 1fr;border-top:1px solid var(--line)}
.mc-abtn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:11px;border:0;
  background:transparent;color:var(--faint);font-size:12px;font-weight:500;cursor:pointer;transition:color .14s,background .14s}
.mc-abtn:hover{background:var(--elev2);color:var(--tx)}
.mc-abtn svg{opacity:.65}
.mc-abtn:first-child{border-right:1px solid var(--line)}
.mc-whyai{margin-top:11px;font-size:11.5px;color:var(--muted);border-top:1px dashed var(--line2);padding-top:9px}
.mc-whytext{font-size:13px;line-height:1.7;color:var(--tx)}
.mc-whyloading{font-size:12.5px;color:var(--ai);animation:mcpulse 1.1s ease-in-out infinite}
.mc-gsrc{font-size:9.5px;font-weight:550;letter-spacing:.04em;text-align:center;margin-top:1px;padding:0;
  border-radius:0;white-space:nowrap;line-height:1.3;text-transform:uppercase}
.mc-gsrc.ai{color:var(--faint);background:transparent}
.mc-gband{font-size:10px;font-weight:600;letter-spacing:.02em;text-align:center;margin-top:3px;
  padding:0;white-space:nowrap;line-height:1.4;cursor:help;color:inherit}
.mc-gauge.strong{color:var(--green)}
.mc-gauge.good{color:var(--blue)}
.mc-gauge.fair{color:var(--muted)}
.mc-gauge.weak{color:var(--dim)}
.mc-gauge.strong .mc-gauge-n,.mc-gauge.good .mc-gauge-n,
.mc-gauge.fair .mc-gauge-n,.mc-gauge.weak .mc-gauge-n{color:inherit}
.mc-gauge.strong .mc-gauge-track i,.mc-gauge.good .mc-gauge-track i,
.mc-gauge.fair .mc-gauge-track i,.mc-gauge.weak .mc-gauge-track i{background:currentColor;opacity:.55}
.mc-gsrc.hintable{cursor:help;border-bottom:1px dotted rgba(59,142,240,.5)}
/* home */
.mc-home{max-width:1000px;margin:0 auto;padding:22px 24px 60px}
.mc-hero{text-align:left;display:flex;flex-direction:row;align-items:center;gap:12px;padding:6px 0 16px;flex-wrap:wrap}
.mc-hero-cta{display:flex;align-items:center;gap:6px;justify-content:flex-end;margin-left:auto}
.mc-spotlight-wrap{position:relative;display:inline-flex}
.mc-spotlight-ring{display:inline-flex;border-radius:11px;animation:mc-spotlight-pulse 1.6s ease-in-out infinite}
@keyframes mc-spotlight-pulse{0%,100%{box-shadow:0 0 0 0 rgba(255,92,92,.55)}50%{box-shadow:0 0 0 7px rgba(255,92,92,0)}}
.mc-spotlight-bubble{position:absolute;top:calc(100% + 10px);right:0;z-index:30;background:var(--tx);color:var(--bg);font-size:12px;font-weight:600;line-height:1.5;border-radius:10px;padding:10px 12px;width:240px;box-shadow:0 8px 24px -6px rgba(22,23,42,.3)}
.mc-spotlight-bubble::before{content:'';position:absolute;bottom:100%;right:18px;border:6px solid transparent;border-bottom-color:var(--tx)}
.mc-spotlight-x,.mc-spotlight-bubble .mc-spotlight-x{display:block;margin-top:8px;
  background:color-mix(in srgb,currentColor 16%,transparent);border:0;color:inherit;
  font-size:11px;font-weight:600;border-radius:6px;padding:5px 9px;cursor:pointer}
.mc-spotlight-x:hover{background:color-mix(in srgb,currentColor 26%,transparent)}
.mc-checklist{background:var(--panel);border:1px solid var(--line2);border-radius:12px;padding:14px 16px;margin-top:14px;max-width:460px}
.mc-checklist-h{font-size:12.5px;font-weight:700;color:var(--tx);margin-bottom:9px;display:flex;align-items:center;justify-content:space-between}
.mc-checklist-close{background:none;border:0;color:var(--faint);font-size:15px;cursor:pointer;line-height:1;padding:2px 4px}
.mc-checklist-item{display:flex;align-items:center;gap:8px;font-size:12.5px;color:var(--muted);padding:5px 0}
.mc-checklist-item.done{color:var(--faint);text-decoration:line-through}
.mc-checklist-box{flex:0 0 auto;width:19px;height:19px;border-radius:50%;background:var(--elev);color:var(--muted);font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center}
.mc-checklist-item.done .mc-checklist-box{background:transparent}
.mc-idlenudge{position:absolute;top:calc(100% + 8px);left:0;z-index:20;background:var(--tx);color:var(--bg);font-size:12px;font-weight:600;line-height:1.5;border-radius:10px;padding:9px 11px;max-width:320px;box-shadow:0 8px 24px -6px rgba(22,23,42,.3);animation:mc-idlenudge-in .25s ease}
.mc-idlenudge button{display:block;margin-top:6px;background:rgba(255,255,255,.16);border:0;color:inherit;font-size:11px;font-weight:700;border-radius:6px;padding:4px 9px;cursor:pointer}
@keyframes mc-idlenudge-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}
.mc-herologo{width:38px;height:38px;flex:0 0 auto}
.mc-hero h1{font-family:var(--disp);font-size:20px;line-height:1.2;letter-spacing:.02em;margin:0;color:var(--tx)}
.mc-hero p{display:none}
.mc-hero-row{display:flex;flex-direction:column;align-items:flex-start;gap:2px}
.mc-hero-sub{color:var(--muted);font-size:12px;font-weight:500}
/* Demo notice. Present on every screen, quiet enough not to compete with the
   product, explicit enough that nobody mistakes a record here for a real one. */
.mc-demobar{display:flex;align-items:flex-start;gap:8px;margin:0 0 4px;padding:8px 11px;
  border:1px solid var(--line2);border-left:3px solid var(--c-blue);border-radius:var(--r-sm);
  background:var(--elev2);font-size:11.5px;line-height:1.55;color:var(--muted)}
.mc-demobar b{color:var(--tx);font-weight:600}
.mc-demopill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:var(--r-pill);
  border:1px solid var(--c-blue);color:var(--c-blue);background:transparent;
  font-size:10.5px;font-weight:700;letter-spacing:.04em;white-space:nowrap}
.mc-herodemo{margin-top:10px;max-width:640px}
.mc-hero .mc-cta,.mc-hero .mc-cta.ghost{margin-top:0}
.mc-cta{margin-top:14px;padding:12px 24px;border-radius:var(--r-sm);border:1px solid var(--spark);background:var(--spark);color:#fff;font-family:var(--disp);font-size:14px;font-weight:600;letter-spacing:0;cursor:pointer;box-shadow:var(--shadow-spark);transition:background .15s,box-shadow .15s}
.mc-cta:hover{background:var(--spark2);border-color:var(--spark2);box-shadow:var(--shadow-md)}
.mc-cta.ghost{margin-top:4px;background:transparent;color:var(--muted);box-shadow:none;font-size:12.5px;font-weight:600;padding:7px 16px}
.mc-cta.ghost:hover{color:var(--spark);transform:none}
.mc-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin-top:10px}
.mc-stat{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-md);padding:20px 18px;text-align:center;box-shadow:var(--shadow-sm)}
.mc-stat .n{font-family:var(--disp);font-size:34px;font-weight:700;color:var(--ink);line-height:1;letter-spacing:-.02em}
.mc-stat .l{font-size:13px;color:var(--tx);font-weight:600;margin-top:8px}
.mc-stat .s{font-size:11px;color:var(--faint);margin-top:3px}
.mc-homealert{margin-top:18px;background:var(--amber-soft);border:1px solid var(--c-yellow);border-radius:14px;padding:14px 18px;cursor:pointer;transition:transform .15s}
.mc-homealert:hover{transform:translateY(-1px)}
.mc-homealert-h{font-weight:700;font-size:13.5px;color:var(--amber)}
.mc-homealert-list{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.mc-homealert-item{font-size:11.5px;background:var(--panel);border:1px solid var(--c-yellow);border-radius:7px;padding:3px 9px;color:#6B4700}
.mc-homealert-cta{font-size:11.5px;font-weight:700;color:var(--amber);margin-top:9px}
.mc-actions{margin-top:18px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:16px 18px}
.mc-actions-h{font-weight:700;font-size:14px;color:var(--tx);display:flex;align-items:center;gap:8px}
.mc-actions-count{font-size:11px;font-weight:700;color:var(--amber);background:var(--amber-soft);border-radius:8px;padding:2px 8px}
.mc-actions-sharedpic{margin-left:auto;font-size:11.5px;font-weight:600;color:var(--muted)}
.mc-actions-list{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.mc-actions-item{display:flex;align-items:flex-start;gap:10px;padding:9px 10px;border-radius:10px;background:var(--elev);cursor:pointer;transition:background .12s}
.mc-actions-item:hover{background:var(--line)}
.mc-actions-emoji{font-size:15px;line-height:1.4}
.mc-actions-kind{font-size:12.5px;font-weight:700;color:var(--tx)}
.mc-actions-detail{font-size:11.5px;color:var(--muted);margin-top:1px}
.mc-actions-pic{font-size:11px;color:var(--amber);font-weight:600;margin-top:3px}
.mc-actions-more{font-size:11.5px;font-weight:700;color:var(--muted);margin-top:10px;cursor:pointer;
  border:0;background:transparent;padding:0;text-align:left;font-family:inherit}
.mc-actions-more:hover{color:var(--spark)}
.mc-homegrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px;margin-top:16px}
.mc-homecard{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-md);padding:18px;cursor:pointer;transition:box-shadow .15s,transform .15s;box-shadow:var(--shadow-xs)}
.mc-homecard:hover{box-shadow:var(--shadow-md);transform:translateY(-1px)}
.mc-homecard-h{font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.04em}
.mc-homecard-n{font-family:var(--disp);font-size:30px;font-weight:700;color:var(--tx);margin-top:4px}
.mc-homecard-b{display:flex;flex-direction:column;gap:4px;margin-top:10px}
.mc-homecard-b span{font-size:11.5px;color:var(--muted)}
.mc-homecard-b span.warn{color:var(--amber);font-weight:700}
.mc-homecard-empty{font-size:12px;color:var(--faint);margin-top:10px}
.mc-homecard-divs{display:flex;flex-direction:column;gap:6px;margin-top:10px}
.mc-homecard-divrow{display:flex;flex-direction:column;gap:1px;font-size:12px}
.mc-homecard-divname{color:var(--tx);font-weight:600}
.mc-homecard-divn{color:var(--muted);font-size:11px}
/* directory */
.mc-dir{max-width:1320px;margin:0 auto;padding:26px 24px 60px}
.mc-dirhead h1{font-family:var(--disp);font-size:24px;margin:0;color:var(--tx)}
.mc-dirbar{display:flex;align-items:center;gap:10px;margin-top:16px;flex-wrap:nowrap;overflow-x:auto}
.mc-dirbar>*{flex-shrink:0}
.mc-dirbar>div:first-child{flex-shrink:1}
.mc-smartsearch{position:absolute;top:calc(100% + 4px);left:0;right:0;z-index:20;background:var(--panel);border:1px solid var(--line2);border-radius:10px;padding:8px;box-shadow:0 8px 24px -8px rgba(22,23,42,.18)}
.mc-smartsearch-faq{padding:8px 9px;border-radius:8px;background:var(--elev);margin-bottom:6px}
.mc-smartsearch-faq-q{font-size:12px;font-weight:700;color:var(--tx);margin-bottom:3px}
.mc-smartsearch-faq-a{font-size:11.5px;color:var(--muted);line-height:1.5}
.mc-smartsearch-row{display:flex;flex-direction:column;gap:2px}
.mc-smartsearch-link{font-size:12px;font-weight:600;color:var(--blue);text-decoration:none;padding:6px 8px;border-radius:7px}
.mc-smartsearch-link:hover{background:rgba(59,142,240,.08)}
.mc-resetbar{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-top:12px;padding:11px 14px;border:1px solid rgba(255,92,92,.35);background:rgba(255,92,92,.06);border-radius:10px;font-size:12.5px;color:var(--muted)}
.mc-resetbar b{color:var(--tx)}
.mc-realhdr{font-size:10px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:var(--green);background:var(--green-soft);border:1px solid color-mix(in srgb, var(--c-green) 28%, transparent);border-radius:7px;padding:6px 9px;margin-top:4px}
.mc-groundcount{font-size:11px;font-weight:700;color:var(--green);background:var(--green-soft);border:1px solid color-mix(in srgb, var(--c-green) 28%, transparent);border-radius:999px;padding:3px 10px;white-space:nowrap}
.mc-importbar{margin-top:12px;padding:13px 15px;border:1px solid color-mix(in srgb, var(--c-green) 36%, transparent);background:rgba(10,191,116,.05);border-radius:11px;display:flex;flex-direction:column;gap:9px}
.mc-importhd{font-weight:700;font-size:13px;color:var(--green)}
.mc-importnote{font-size:11.5px;color:var(--muted);line-height:1.5}
.mc-importnote b{color:var(--tx)}
.mc-dirdash{display:grid;grid-template-columns:1fr;gap:10px;margin-top:14px}
.mc-dashcard{border:1px solid var(--line2);background:var(--elev);border-radius:11px;padding:14px 18px}
.mc-dashcard .k{font-size:11px;color:var(--faint)}
.mc-dashcard .v{font-family:var(--disp);font-size:22px;color:var(--tx);margin-top:4px}
.mc-dashcard .v .u{font-family:inherit;font-size:12px;font-weight:600;color:var(--muted);margin-left:3px}
.mc-dashcard .v.small{font-size:12.5px;font-family:inherit;font-weight:600;line-height:1.5}
.mc-dashcard.row{display:flex;align-items:center;gap:24px;flex-wrap:wrap}
.mc-dashcard.row .k{flex:none;line-height:1.5;font-weight:700;color:var(--muted)}
.mc-topmentors{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:10px;flex:1}
.mc-topmentors li{display:flex;align-items:center;gap:7px;font-size:12.5px;color:var(--tx);background:var(--panel);border:1px solid var(--line2);border-radius:999px;padding:6px 12px 6px 6px}
.mc-topmentors .rank{width:19px;height:19px;border-radius:50%;background:var(--elev2);color:var(--muted);font-size:10.5px;font-weight:700;display:flex;align-items:center;justify-content:center;flex:none}
.mc-topmentors .n{color:var(--faint);font-size:11px}
@media(max-width:720px){ .mc-dashcard.row{flex-direction:column;align-items:flex-start;gap:10px} }
.mc-select.sm{flex:0 0 auto;width:auto;padding:6px 8px;font-size:12px}
.mc-tag.kind{background:transparent;border:1px solid var(--line2);color:var(--faint);font-weight:600}
.mc-backfloat{position:fixed;right:20px;bottom:20px;z-index:60;background:var(--spark);color:#fff;border:none;border-radius:999px;padding:11px 18px;font-size:13px;font-weight:700;box-shadow:0 6px 20px rgba(0,0,0,.18);cursor:pointer}
.mc-dir-overlay{position:fixed;inset:0;z-index:40;background:var(--bg);overflow-y:auto}
.mc-mailpage{max-width:1320px;margin:0 auto;padding:24px 28px 60px}
.mc-mailpage-sub{font-size:13px;color:var(--muted);margin:0 0 18px}
.mc-mailpage-grid{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(0,460px);gap:22px;align-items:start}
.mc-mailpage-list{min-width:0}
.mc-mailpage-scroll{max-height:calc(100vh - 240px);overflow-y:auto;padding-right:4px}
.mc-mailpage-detail{position:sticky;top:24px;background:var(--panel);border:1px solid var(--line2);border-radius:14px;padding:22px;min-height:320px;max-height:calc(100vh - 240px);overflow-y:auto}
@media (max-width:1100px){.mc-mailpage-grid{grid-template-columns:1fr}.mc-mailpage-detail{position:static;max-height:none}}
.mc-mailall-filters{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:14px}
.mc-viewseg-b{font:inherit;font-size:12.5px;font-weight:600;color:var(--muted);background:var(--panel);border:1px solid var(--line2);border-radius:999px;padding:7px 14px;cursor:pointer;transition:border-color .12s,background .12s,color .12s}
.mc-viewseg-b:hover{border-color:var(--line3,var(--spark));color:var(--tx)}
.mc-viewseg-b.on{background:var(--spark-soft);border-color:var(--spark);color:var(--spark2);font-weight:700}
.mc-mailall-group{margin-bottom:18px}
.mc-mailall-grouplbl{font-size:11px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--faint);margin-bottom:8px;padding-bottom:6px;border-bottom:1px solid var(--line)}
.mc-mail-noreq{margin-top:7px;font-size:11px;color:var(--faint)}
.mc-mailrow{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--line);
  border-radius:0;padding:10px 12px;margin:0;background:transparent;cursor:pointer;font:inherit;color:inherit;
  box-shadow:none;transition:background .12s;position:relative}
.mc-mailrow:hover{background:var(--elev2);box-shadow:none;transform:none}
.mc-mailrow.on{background:var(--elev2);box-shadow:none}
.mc-mailrow.on::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--spark)}
.mc-mailtpl-list{border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden;background:var(--panel)}
.mc-mailtpl-list .mc-mailrow:last-child{border-bottom:0}
.mc-mailcols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;align-items:start}
@media (max-width:900px){.mc-mailcols{grid-template-columns:1fr 1fr}}
@media (max-width:600px){.mc-mailcols{grid-template-columns:1fr}}
.mc-mailcol{background:var(--panel);border:1px solid var(--line2);border-radius:var(--r-sm);padding:14px;min-width:0;box-shadow:var(--shadow-xs)}
.mc-mailstatline{display:flex;align-items:center;gap:18px;margin:4px 0 18px;flex-wrap:wrap}
.mc-mailstatline .stat{display:inline-flex;align-items:baseline;gap:6px}
.mc-mailstatline b{color:var(--tx);font-family:var(--disp);font-weight:600;font-size:17px;line-height:1;
  letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.mc-mailstatline .stat span{font-size:12px;color:var(--faint);font-weight:500}
.mc-mailcol-hd{display:flex;align-items:baseline;gap:8px;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--line)}
.mc-mailcol-count{font-size:12px;color:var(--faint);font-weight:600}
.mc-mailcol-scroll{max-height:calc(100vh - 340px);min-height:300px;overflow-y:auto;padding-right:4px;scrollbar-gutter:stable}
.mc-mailcol-empty{font-size:12px;color:var(--faint);padding:20px 2px;text-align:center}
.mc-mailcol-more{display:block;width:100%;text-align:center;margin-top:4px;padding:8px;border:1px dashed var(--line2);border-radius:8px;background:transparent;color:var(--muted);font-size:12px;font-weight:600;cursor:pointer;font:inherit}
.mc-mailcol-more:hover{background:var(--elev);color:var(--tx);border-color:var(--tx)}
.mc-mailtabs{display:flex;gap:26px;border-bottom:1px solid var(--line);margin-bottom:18px;flex-wrap:wrap}
.mc-mailtabs-b{padding:0 0 12px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--muted);
  font-size:14.5px;font-weight:600;cursor:pointer;margin-bottom:-1px}
.mc-mailtabs-b:hover{color:var(--tx)}
.mc-mailtabs-b.on{color:var(--spark2);font-weight:600;border-bottom-color:var(--spark)}
.mc-mailtabs-b.zero{color:var(--faint)}
.mc-mailtabs-b .ct{font-family:var(--mono);font-size:11.5px;color:var(--faint);font-weight:600}
.mc-mailtabs-b.on .ct{color:inherit;opacity:.7}
.mc-mailtabs-b.st-new.on{color:var(--tx);border-bottom-color:var(--tx)}
.mc-mailtabs-b.st-mid.on{color:var(--blue);border-bottom-color:var(--c-blue)}
.mc-mailtabs-b.st-stuck.on{color:var(--amber);border-bottom-color:var(--c-yellow)}
.mc-mailtabs-b.st-done.on{color:var(--orange);border-bottom-color:var(--c-orange)}
.mc-mailtabs-b.st-fin.on{color:var(--green);border-bottom-color:var(--c-green)}
.mc-mailtabs-b.st-miss.on{color:var(--pink);border-bottom-color:var(--c-pink)}
.mc-mailtabs-b.st-cx.on{color:var(--muted);border-bottom-color:var(--faint)}
.mc-mailwide-hd{display:flex;align-items:baseline;gap:8px;margin-bottom:14px;padding-bottom:10px;border-bottom:1px solid var(--line)}
.mc-mailwide-grid{display:flex;flex-direction:column;max-height:calc(100vh - 320px);overflow-y:auto;
  border:1px solid var(--line);border-radius:var(--r-md);background:var(--panel)}
.mc-mailwide-grid .mc-mailrow{margin-bottom:0}
.mc-mailwide-grid .mc-mailrow:last-child{border-bottom:0}
.mc-mailwide-grid .mc-mail-top{display:flex;align-items:center;gap:6px;margin-bottom:3px}
.mc-mailwide-grid .mc-mail-when{margin-left:auto;color:var(--dim);font-size:11px;font-variant-numeric:tabular-nums}
.mc-mailwide-grid .mc-mail-subj{font-size:13px;font-weight:500;color:var(--tx);line-height:1.45}
.mc-mailwide-grid .mc-mail-to{font-size:11.5px;color:var(--faint);margin-top:2px}
.mc-maildetail-subj{font-family:var(--disp);font-size:19px;font-weight:700;margin:10px 0 12px;color:var(--tx)}
.mc-maildetail-meta{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--muted);margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid var(--line)}
.mc-maildetail-meta b{color:var(--faint);font-weight:700;margin-right:5px}
.mc-maildetail-err{color:var(--spark2)}
.mc-maildetail-noteAI{font-size:11px;color:var(--green);background:var(--green-soft);border:1px solid color-mix(in srgb, var(--c-green) 24%, transparent);border-radius:8px;padding:7px 10px;margin-bottom:12px}
.mc-maildetail-body{font-size:13px;color:var(--tx);line-height:1.65;word-break:break-word}
.mc-maildetail-body img{max-width:100%}
.mc-mailtpl-grid{display:grid;grid-template-columns:300px 1fr;gap:18px;align-items:start}
.mc-mailtpl-list{display:flex;flex-direction:column;gap:0;position:sticky;top:16px;max-height:calc(100vh - 120px);overflow-y:auto;padding-right:4px}
.mc-mailtpl-edit{min-width:0;position:sticky;top:16px;max-height:calc(100vh - 120px);overflow-y:auto;padding-right:4px}
@media (max-width:900px){.mc-mailtpl-list,.mc-mailtpl-edit{position:static;max-height:none;overflow-y:visible}}
.mc-mailtpl-lbl{display:block;font-size:11px;font-weight:700;color:var(--faint);text-transform:uppercase;letter-spacing:.04em;margin:14px 0 6px}
.mc-mailtpl-lbl:first-child{margin-top:0}
.mc-mailtpl-textarea{width:100%;font-family:inherit;resize:vertical;line-height:1.6}
.mc-mailtpl-tokens{font-size:11.5px;color:var(--muted);margin-top:8px;background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:8px 10px}
.mc-mailtpl-actions{display:flex;gap:8px;margin-top:14px}
.mc-mailtpl-previewlbl{font-size:11px;font-weight:700;color:var(--faint);text-transform:uppercase;letter-spacing:.04em;margin:20px 0 8px}
.mc-mailtpl-preview{background:var(--bg);border:1px solid var(--line2);border-radius:10px;padding:16px 18px;max-width:640px}
@media (max-width:700px){.mc-mailtpl-grid{grid-template-columns:1fr}}
.mc-backfloat:hover{filter:brightness(1.06)}
/* ---- responsive polish (console + directory) ---- */
@media(max-width:720px){
  .mc-modes{flex-wrap:wrap}
  .mc-dirbar{gap:8px;flex-wrap:wrap;overflow-x:visible}
  .mc-dirbar>*{flex-shrink:1}
  .mc-omni.big{order:3;flex:1 1 100%}
  .mc-news{margin-top:14px}
}
@media(max-width:560px){
  .mc-cardhead{grid-template-columns:24px 44px 1fr auto;gap:7px;padding:10px 11px}
  .mc-matchbtn{padding:6px 10px;font-size:11px}
  .mc-bd{grid-template-columns:repeat(5,1fr);gap:4px}
  .mc-co{font-size:14px}
  .mc-status{flex-wrap:wrap}
}
.mc-grouptab{display:flex;gap:4px;background:var(--elev);border:1px solid var(--line);border-radius:10px;padding:3px}
.mc-grouptab button{padding:7px 13px;border-radius:8px;border:0;background:transparent;color:var(--muted);font-size:12.5px;font-weight:600;cursor:pointer}
.mc-grouptab button.on{background:var(--spark);color:#fff}
.mc-dirlist{margin-top:16px;display:flex;flex-direction:column;
  background:var(--panel);border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden;box-shadow:var(--shadow-xs)}
.mc-direntry{border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent;overflow:hidden}
.mc-dirlist .mc-direntry:last-child{border-bottom:0}
.mc-direntry.open{background:var(--elev2)}
.mc-direntryhead{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;text-align:left;background:transparent;border:0;cursor:pointer;padding:9px 14px;transition:background .12s}
.mc-direntryhead:hover{background:var(--elev2)}
.mc-direntryhead .nm{font-weight:550;font-size:13.5px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;line-height:1.35}
.mc-direntryhead .sub{color:var(--faint);font-size:11.5px;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mc-direntryhead .sub .proj{color:var(--muted);font-weight:550}
.mc-direct{padding:4px 15px 16px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:13px}
.mc-detailgrid{display:grid;grid-template-columns:minmax(0,1fr) 312px;gap:20px;align-items:start}
.mc-detail-main{display:flex;flex-direction:column;gap:18px;min-width:0}
@media(max-width:880px){.mc-detailgrid{grid-template-columns:1fr}}
.mc-news{position:sticky;top:12px;background:linear-gradient(180deg,rgba(59,142,240,.045),rgba(59,142,240,.015));border:1px solid rgba(59,142,240,.16);border-radius:14px;padding:13px 13px 14px;display:flex;flex-direction:column;gap:11px}
.mc-news-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.mc-news-title{font-family:var(--disp);font-weight:700;font-size:13px;letter-spacing:.02em;color:var(--tx);display:flex;align-items:center;gap:6px}
.mc-news-title::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--ai);box-shadow:0 0 0 3px rgba(59,142,240,.16)}
.mc-news-btn{font-family:var(--body);font-size:11px;font-weight:600;color:#fff;background:var(--ai);border:none;border-radius:999px;padding:5px 11px;cursor:pointer;white-space:nowrap;transition:filter .15s,transform .05s}
.mc-news-btn:hover{filter:brightness(1.07)}
.mc-news-btn:active{transform:translateY(1px)}
.mc-news-btn:disabled{opacity:.6;cursor:default}
.mc-news-spin{animation:mcpulse 1.1s ease-in-out infinite}
.mc-news-err{font-size:11px;color:var(--spark2);background:var(--spark-soft);border:1px solid color-mix(in srgb, var(--c-red) 30%, transparent);border-radius:8px;padding:6px 9px}
.mc-news-empty{font-size:11.5px;color:var(--muted);line-height:1.6;padding:6px 2px}
.mc-news-list{display:flex;flex-direction:column;gap:9px}
.mc-news-item{display:block;text-decoration:none;background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:9px 10px;transition:border-color .15s,box-shadow .15s,transform .05s}
.mc-news-item:hover{border-color:rgba(59,142,240,.45);box-shadow:0 3px 12px rgba(59,142,240,.10);transform:translateY(-1px)}
.mc-news-meta{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:4px}
.mc-news-cat{font-size:9px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--ai);background:rgba(59,142,240,.10);border-radius:5px;padding:1.5px 6px}
.cat-Fundraising{color:var(--green);background:var(--green-soft)}
.cat-IPO{color:var(--amber);background:var(--amber-soft)}
.cat-Acquisition{color:var(--pink);background:var(--pink-soft)}
.cat-Partnership{color:var(--blue);background:rgba(59,142,240,.12)}
.cat-Award{color:var(--pink);background:var(--pink-soft)}
.mc-news-pr{font-size:9px;font-weight:700;color:var(--muted);background:rgba(124,132,147,.14);border-radius:5px;padding:1.5px 6px}
.mc-news-date{font-size:10px;color:var(--faint);margin-left:auto}
.mc-news-h{font-family:var(--body);font-size:12.5px;font-weight:600;color:var(--tx);line-height:1.4}
.mc-news-sum{font-size:11px;color:var(--muted);line-height:1.5;margin-top:3px}
.mc-news-src{font-size:10px;color:var(--ai);margin-top:5px;font-weight:500}
.mc-news-all{font-size:10.5px;color:var(--ai);text-align:center;padding:6px;background:none;border:none;border-top:1px dashed rgba(59,142,240,.22);cursor:pointer;font-family:var(--body);font-weight:600;width:100%;transition:color .15s}
.mc-news-all:hover{color:var(--tx)}
.mc-dmeta{display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:4px 0 2px}
.mc-dmeta-i{font-size:12px;color:var(--muted)}
.mc-dmeta-i b{color:var(--tx);font-weight:600}
.mc-matchlist2{list-style:none;padding:0;margin:8px 0 0;display:flex;flex-direction:column;gap:6px}
.mc-matchlist2 li{font-size:13px;padding:7px 11px;border:1px solid rgba(10,191,116,.28);background:rgba(10,191,116,.06);border-radius:8px;display:flex;align-items:center;gap:7px;flex-wrap:wrap;color:var(--green)}
.mc-matchlist2 .nm{display:flex;align-items:center;gap:4px}
.mc-matchlist2 .nm b{color:var(--tx)}
.mc-matchlist2 .ok{color:var(--green)}
.mc-matchwhen{margin-left:auto;font-family:var(--mono);font-size:11px;color:var(--muted)}
.mc-notebtn{margin-left:8px;font-size:11px;font-weight:700;color:var(--green);background:var(--panel);border:1px solid rgba(10,191,116,.5);border-radius:7px;padding:4px 9px;cursor:pointer;white-space:nowrap;transition:background .12s}
.mc-notebtn:hover{background:var(--green-soft)}
.mc-noteoverlay{position:fixed;inset:0;background:rgba(20,30,28,.45);display:flex;align-items:center;justify-content:center;z-index:1000;padding:20px}
.mc-onbwrap{position:fixed;inset:0;background:rgba(22,23,42,.5);backdrop-filter:blur(2px);display:flex;align-items:center;justify-content:center;z-index:2000;padding:20px;animation:mcOnbFade .2s ease both}
.mc-onbbox{position:relative;background:var(--panel);border-radius:20px;padding:36px 34px 30px;max-width:480px;width:94vw;max-height:86vh;overflow:auto;
  box-shadow:0 24px 64px -12px rgba(22,23,42,.35);text-align:center;animation:mcAuthIn .35s cubic-bezier(.16,1,.3,1) both}
.mc-onbbox.wide{max-width:600px;width:94vw}
.mc-onbskip{position:absolute;top:16px;right:16px;background:none;border:0;color:var(--faint);font-size:11.5px;font-weight:600;cursor:pointer;padding:4px 8px;border-radius:6px;transition:background .15s,color .15s}
.mc-onbskip:hover{background:var(--elev);color:var(--muted)}
.mc-onbicon{font-size:56px;line-height:1;margin-bottom:6px;width:96px;height:96px;margin:0 auto 18px;border-radius:26px;
  display:flex;align-items:center;justify-content:center;
  background:radial-gradient(circle at 30% 25%,rgba(255,92,92,.14),rgba(255,138,61,.08) 70%);
  animation:mcOnbPop .4s cubic-bezier(.16,1,.3,1) both}
.mc-onbmock{width:100%;margin-bottom:16px;margin-top:14px;animation:mcOnbPop .35s cubic-bezier(.16,1,.3,1) both;pointer-events:none;user-select:none}
.mc-mockptr{display:inline-block;margin-top:6px;background:var(--c-red);color:#fff;font-size:10.5px;font-weight:700;
  padding:4px 9px;border-radius:20px;box-shadow:0 3px 8px -2px rgba(255,92,92,.5);white-space:nowrap}
.mc-onbhd{font-family:var(--disp);font-size:19px;font-weight:700;margin-bottom:12px;color:var(--ink)}
.mc-onbbody{font-size:13.5px;line-height:1.75;color:var(--tx);text-align:left;white-space:pre-line;margin-bottom:22px}
.mc-onbrow{display:flex;gap:8px}
.mc-onbbtn{flex:1;padding:13px 18px;border-radius:12px;border:none;color:#fff;font-size:14.5px;font-weight:700;cursor:pointer;
  background:linear-gradient(135deg,var(--c-red),var(--c-orange));box-shadow:0 6px 16px -4px rgba(255,92,92,.45);
  transition:transform .16s cubic-bezier(.16,1,.3,1),box-shadow .16s}
.mc-onbbtn:hover{transform:translateY(-2px);box-shadow:0 10px 22px -4px rgba(255,92,92,.5)}
.mc-onbfoot{font-size:11px;color:var(--faint);margin-top:16px;line-height:1.6}
.mc-onbdontshow{display:flex;align-items:center;justify-content:center;gap:6px;margin-top:16px;font-size:12px;color:var(--muted);cursor:pointer;user-select:none}
.mc-onbdontshow input{accent-color:var(--spark);cursor:pointer}
@keyframes mcOnbFade{from{opacity:0}to{opacity:1}}
@keyframes mcOnbPop{from{opacity:0;transform:scale(.7)}to{opacity:1;transform:scale(1)}}

.mc-onballsteps{display:flex;flex-direction:column;gap:18px;margin-bottom:20px;text-align:left}
.mc-onbstepall{display:flex;gap:12px;align-items:flex-start;padding-bottom:18px;border-bottom:1px solid var(--line)}
.mc-onbstepall:last-child{border-bottom:0;padding-bottom:0}
.mc-onbstepall-num{flex-shrink:0;width:32px;height:32px;border-radius:10px;display:flex;align-items:center;justify-content:center;
  font-size:15px;font-weight:700;color:var(--spark);background:radial-gradient(circle at 30% 25%,rgba(255,92,92,.14),rgba(255,138,61,.08) 70%)}
.mc-onbstepall-body{flex:1;min-width:0}
.mc-onbstepall-body .mc-onbmock{margin-top:0;margin-bottom:10px}
.mc-onbstepall-title{font-size:14px;font-weight:700;color:var(--ink);margin-bottom:5px}
.mc-onbstepall-text{font-size:12.5px;line-height:1.65;color:var(--muted)}

.mc-tourdim{position:fixed;inset:0;z-index:25;background:rgba(15,15,26,.6);animation:mcOnbFade .25s ease both}
.mc-tourlines{position:fixed;inset:0;width:100vw;height:100vh;z-index:1650;pointer-events:none}
.mc-touring{position:fixed;z-index:1700;border-radius:50%;border:2px dashed var(--c-orange);box-shadow:0 0 0 5px rgba(255,138,61,.15);
  animation:mcTourPulse 1.8s ease-in-out infinite;pointer-events:none}
.mc-tourlabel{position:fixed;z-index:1700;box-sizing:border-box;text-align:left;background:var(--panel);
  border-radius:11px;padding:10px 13px;box-shadow:0 10px 26px -6px rgba(0,0,0,.3);pointer-events:auto}
.mc-tourlabel b{display:block;font-size:12.5px;color:var(--tx);margin-bottom:4px;white-space:normal}
.mc-tourlabel span{display:block;font-size:11.5px;color:var(--muted);line-height:1.5;white-space:normal;word-break:keep-all}
.mc-tourmenu{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:1px}
.mc-tourmenu li{font-size:11px;color:var(--muted);line-height:1.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mc-tourmenu em{display:inline-block;min-width:74px;font-style:normal;font-weight:700;color:var(--tx);font-size:10px;letter-spacing:.02em}
.mc-tourbar{position:fixed;left:0;right:0;bottom:0;z-index:1800;display:flex;align-items:center;justify-content:center;
  gap:22px;padding:16px;background:rgba(15,15,26,.88);backdrop-filter:blur(6px)}
.mc-tourchk{display:flex;align-items:center;gap:7px;color:#fff;font-size:12.5px;cursor:pointer;user-select:none}
.mc-tourchk input{accent-color:var(--c-orange);cursor:pointer}
.mc-tourclose{background:linear-gradient(135deg,var(--c-red),var(--c-orange));color:#fff;border:none;border-radius:10px;padding:10px 20px;
  font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 6px 16px -4px rgba(255,92,92,.5)}
@keyframes mcTourPulse{0%,100%{opacity:.9}50%{opacity:.35}}
.mc-notebox{background:var(--panel);color:var(--tx);border:1px solid var(--line2);border-radius:14px;padding:18px;max-width:640px;width:94vw;max-height:88vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.25);display:flex;flex-direction:column;gap:10px}
.mc-notehd{font-size:15px;font-weight:700}
.mc-notesub{font-size:11.5px;color:var(--muted);margin-top:-4px}
.mc-notelist{display:flex;flex-direction:column;gap:8px;margin:2px 0}
.mc-noteentry{border:1px solid var(--line2);border-radius:10px;padding:9px 11px;background:var(--bg)}
.mc-noteentry-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px}
.mc-noteentry-date{font-size:11.5px;font-weight:700;color:var(--green);font-variant-numeric:tabular-nums;white-space:nowrap}
.mc-addnote-lbl{font-size:12px;font-weight:700;color:var(--ink);margin:12px 0 5px}
.mc-alumst{font-weight:700;letter-spacing:.3px}
.mc-mail-kind{font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:5px;background:var(--elev);color:var(--muted);white-space:nowrap;flex-shrink:0}
.mc-mail-kind.ok{background:var(--green-soft);color:var(--green)}
.mc-mail-kind.cx{background:rgba(255,92,92,.12);color:var(--spark2)}
.mc-mail-kind.rm{background:var(--amber-soft);color:var(--amber)}
.mc-mail-kind.nt{background:rgba(108,79,214,.13);color:var(--blue)}
.mc-mail-kind.iv{background:var(--blue-soft);color:var(--blue)}
.mc-mail-kind.wt{background:rgba(230,184,0,.14);color:var(--amber)}
.mc-mailstatus{font-size:9.5px;font-weight:700;padding:2px 6px;border-radius:5px;white-space:nowrap;flex-shrink:0}
.mc-mailstatus.ok{background:rgba(10,191,116,.13);color:var(--green)}
.mc-mailstatus.fail{background:rgba(255,92,92,.13);color:var(--spark2);cursor:help}
.mc-obx-sub{font-size:10.5px;font-weight:700;color:var(--faint);background:var(--elev);border-radius:5px;padding:2px 7px;margin-left:6px}
.mc-alumst.exit{background:rgba(59,142,240,.14);color:var(--blue)}
.mc-alumst.off{background:rgba(124,132,147,.16);color:var(--muted)}
.mc-precomp{width:100%;margin:6px 0 14px;padding:9px 11px;border-radius:var(--r-sm);cursor:pointer;
  font-size:12px;font-weight:600;border:1px solid transparent;background:var(--amber-soft);color:var(--amber);
  box-shadow:none;text-align:center;transition:filter .14s}
.mc-precomp:hover:not(:disabled){filter:brightness(.97);box-shadow:none}
.mc-precomp.ok{background:var(--green-soft);color:var(--green)}
.mc-precomp:disabled{opacity:.7;cursor:default}
.mc-precomp-todo{font-size:11.5px;color:var(--muted);line-height:1.5;margin:-8px 0 14px;text-align:center}
.mc-precomp-bar{margin-top:6px;height:20px;border-radius:6px;background:var(--elev);position:relative;overflow:hidden}
.mc-precomp-bar i{position:absolute;left:0;top:0;bottom:0;background:var(--tx);opacity:.18;transition:width .3s}
.mc-precomp-bar span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;color:var(--blue)}
.mc-noteentry-body{font-size:12.5px;line-height:1.5;white-space:pre-wrap;color:var(--ink)}
.mc-noteempty{font-size:12px;color:var(--muted);padding:11px 2px;text-align:center;background:var(--bg);border:1px dashed var(--line2);border-radius:10px}
.mc-notenew{display:flex;flex-direction:column;gap:5px;margin-top:2px}
.mc-notenew-lbl{font-size:12px;font-weight:700;color:var(--ink)}
.mc-rec{margin-top:12px;border-top:1px solid var(--line2);padding-top:10px;display:flex;flex-direction:column;gap:8px}
.mc-rec-lbl{font-size:12px;font-weight:700;color:var(--tx)}
.mc-rec-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.mc-recbtn{display:inline-flex;align-items:center;gap:7px;font-size:12px;font-weight:700;padding:7px 13px;border-radius:8px;border:1px solid var(--line2);background:var(--panel);color:var(--tx);cursor:pointer}
.mc-recbtn.on{background:var(--c-red);border-color:var(--c-red);color:#fff}
.mc-recdot{width:9px;height:9px;border-radius:50%;background:var(--c-red);display:inline-block}
.mc-recdl{font-size:12px;font-weight:700;padding:7px 13px;border-radius:8px;border:1px solid rgba(59,142,240,.3);background:rgba(59,142,240,.1);color:var(--blue);cursor:pointer}
.mc-recaudio{width:100%;height:36px;margin-top:2px}
.mc-rec-err{font-size:11px;color:var(--spark2);background:rgba(255,92,92,.08);border-radius:7px;padding:7px 10px}
.mc-rec-ok{font-size:11px;font-weight:700;color:var(--green);background:var(--green-soft);border-radius:7px;padding:7px 10px}
.mc-noteaudio{width:100%;height:34px;margin-top:2px}
.mc-spill.cx{background:var(--elev2);color:var(--faint)}
.mc-spill.fin{background:var(--green-soft);color:var(--green)}
.mc-spill.miss{background:var(--pink-soft);color:var(--pink)}
.mc-spill.urgent{background:var(--spark-soft);color:var(--spark2)}
.mc-dstat.fin.zero b{color:var(--line2)}
.mc-dstat.miss.zero b{color:var(--line2)}
.mc-drow-meta.fin{color:var(--green);font-weight:600}
.mc-drow-meta.miss{color:var(--pink);font-weight:600}
.mc-drow-meta.urgent{color:var(--spark2);font-weight:700}
.mc-dstat.cx.zero b{color:var(--line2)}
.mc-drow-meta.cx{color:var(--faint);font-weight:600}
.mc-meetlink{display:inline-block;font-size:12.5px;font-weight:700;color:var(--blue);background:rgba(59,142,240,.08);border-radius:8px;padding:8px 12px;margin:8px 0;text-decoration:none}
.mc-adminacts{display:flex;gap:8px;margin:10px 0 4px}
.mc-adminb{font-size:12.5px;font-weight:550;padding:8px 13px;border-radius:var(--r-sm);cursor:pointer;
  border:1px solid var(--line2);background:var(--panel);color:var(--tx);transition:background .14s,border-color .14s}
.mc-adminb:hover{background:var(--elev2);border-color:var(--faint)}
.mc-adminb:disabled{opacity:.45;cursor:default}
.mc-adminb.danger{border-color:var(--line2);color:var(--spark2)}
.mc-adminb.danger:hover{background:var(--spark);border-color:var(--spark);color:#fff}
.mc-adminconf{margin:10px 0;border:1px solid transparent;background:var(--amber-soft);border-radius:var(--r-md);padding:12px 14px}
.mc-adminconf-t{font-size:13.5px;font-weight:600;margin-bottom:6px;color:var(--tx)}
.mc-adminconf-b{font-size:12px;line-height:1.65;color:var(--amber)}
.mc-adminconf-r{display:flex;gap:8px;justify-content:flex-end;margin-top:10px}
.mc-btn.sm.danger{border-color:var(--line2);background:transparent;color:var(--spark2)}
.mc-btn.sm.danger:hover{border-color:var(--spark);background:var(--spark);color:#fff}
.mc-notebox .mc-btn.sm.danger{border-color:var(--spark);background:var(--spark);color:#fff}
.mc-listbar{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:18px 0 10px}
.mc-listbar-t{font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--muted)}
.mc-btn.sm.prim{border-color:var(--c-blue);background:var(--c-blue);color:#fff}
.mc-mhwrap{display:flex;flex-direction:column;gap:3px;margin-bottom:6px}
.mc-mhnote{align-self:flex-start;margin-left:2px;font-size:11px;font-weight:700;color:var(--green);background:var(--green-soft);border:none;border-radius:6px;padding:5px 9px;cursor:pointer}
.mc-mhnote:hover{background:rgba(10,191,116,.2)}
.mc-nvbox{margin:4px 0 8px;border:1px solid var(--line);border-radius:8px;background:var(--panel);padding:8px;max-height:320px;overflow-y:auto}
.mc-nventry{padding:8px;border-bottom:1px solid var(--line)}
.mc-nventry:last-child{border-bottom:none}
.mc-nvhd{display:flex;align-items:center;gap:6px;margin-bottom:5px}
.mc-nvbadge{font-size:9.5px;font-weight:700;color:var(--green);background:rgba(10,191,116,.16);padding:2px 6px;border-radius:5px}
.mc-nvtext{font-size:12px;line-height:1.65;color:var(--tx);white-space:pre-wrap}
.mc-ffdet{margin-top:7px;border-top:1px dashed var(--line);padding-top:6px}
.mc-fflink{display:inline-block;margin-top:8px;font-size:12px;font-weight:700;color:var(--blue);text-decoration:none}
.mc-fflink:hover{text-decoration:underline}
.mc-ffdet summary{cursor:pointer;font-size:11px;font-weight:700;color:var(--blue);list-style:none;user-select:none}
.mc-ffdet summary::-webkit-details-marker{display:none}
.mc-ffdet[open] summary{margin-bottom:6px}
.mc-pastnotes{margin:8px 0 4px;border:1px solid var(--line);border-radius:8px;padding:8px 10px;background:var(--panel)}
.mc-pastnotes summary{cursor:pointer;font-size:11.5px;font-weight:700;color:var(--muted);list-style:none;user-select:none}
.mc-pastnotes summary::-webkit-details-marker{display:none}
.mc-pastlist{margin-top:8px;display:flex;flex-direction:column;gap:5px}
.mc-pastrow{display:flex;align-items:center;gap:8px;justify-content:space-between}
.mc-pasttext{font-size:11.5px;color:var(--tx);line-height:1.5;flex:1;min-width:0}
.mc-pastdate{flex-shrink:0;font-size:10.5px;font-weight:700;color:var(--blue);background:rgba(59,142,240,.08);border:none;border-radius:6px;padding:4px 8px;cursor:pointer;white-space:nowrap}
.mc-pastdate:hover{background:rgba(59,142,240,.16)}
.mc-fftext{font-size:11.5px;line-height:1.7;color:var(--tx);white-space:pre-wrap;background:rgba(108,79,214,.05);border-radius:7px;padding:9px 11px}
.mc-msrow.on{background:var(--panel2);border-color:var(--ai)}
.mc-rec-work{font-size:11.5px;font-weight:700;color:var(--blue);background:rgba(59,142,240,.08);border-radius:7px;padding:8px 11px}
.mc-draft{margin-top:10px;border:1px solid color-mix(in srgb, var(--c-green) 36%, transparent);background:rgba(10,191,116,.05);border-radius:10px;padding:11px}
.mc-draft-hd{display:flex;align-items:center;gap:8px;margin-bottom:7px;flex-wrap:wrap}
.mc-draft-badge{font-size:10.5px;font-weight:700;color:var(--green);background:rgba(10,191,116,.16);padding:3px 8px;border-radius:6px}
.mc-txbtn{margin-top:6px;font-size:11px;color:var(--muted);background:none;border:none;cursor:pointer;padding:2px 0;text-decoration:underline}
.mc-tx{margin-top:6px;font-size:11.5px;line-height:1.6;color:var(--tx);background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px;max-height:160px;overflow-y:auto;white-space:pre-wrap}
.mc-matchprompt{text-align:center;padding:72px 20px;background:var(--panel);border:1px solid var(--line);border-radius:14px}
.mc-diaghint{font-size:12px;color:var(--faint);line-height:1.6;max-width:520px;margin:16px auto 0}
.mc-diagres{max-width:640px;margin:18px auto 0;text-align:left;border:1px solid var(--line);border-radius:var(--r-md);overflow:hidden;background:var(--bg)}
.mc-diagrow{display:grid;grid-template-columns:64px 1fr auto;gap:10px;align-items:baseline;padding:11px 14px;border-bottom:1px solid var(--line);font-size:12.5px}
.mc-diagrow:last-child{border-bottom:0}
.mc-diagrow .nm{font-weight:600;color:var(--tx)}
.mc-diagrow .nm .mdl{display:block;font-size:10.5px;color:var(--dim);font-weight:400;margin-top:2px}
.mc-diagrow .ms{font-size:11px;color:var(--faint);font-variant-numeric:tabular-nums}
.mc-diagrow .dt{grid-column:2/-1;font-size:11.5px;color:var(--muted);line-height:1.5;word-break:break-word}
.mc-diagnote{font-size:12px;color:var(--muted);line-height:1.6;margin:0;padding:12px 14px;background:var(--green-soft)}
.mc-diagnote.bad{background:var(--spark-soft);color:var(--spark2);font-weight:500}
.mc-hstat{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:550}
.mc-hstat::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor}
.mc-hstat.ok{color:var(--green)}
.mc-hstat.bad{color:var(--spark2)}
.mc-matchprompt-ic{font-size:44px;margin-bottom:16px}
.mc-matchprompt p{margin:0 0 22px;color:var(--tx);font-size:17px;font-weight:500;line-height:1.6}
.mc-matchprompt .mc-btn{font-size:16px;padding:13px 26px;border-radius:12px}
.mc-weblink{font-size:12px;color:var(--ai);font-weight:600;text-decoration:none}
.mc-weblink:hover{text-decoration:underline}
.mc-long{font-size:13.5px;line-height:1.78;color:var(--tx);margin-top:2px}
.mc-genrow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:2px 0}
.mc-genbtn{padding:7px 13px;border-radius:9px;border:1px solid var(--ai);background:rgba(59,142,240,.08);color:var(--ai);font-size:12px;font-weight:600;cursor:pointer}
.mc-genbtn:hover:not(:disabled){background:rgba(59,142,240,.16)}
.mc-genbtn:disabled{opacity:.6;cursor:default}
.mc-webtag{font-size:10px;font-weight:600;color:var(--ai);background:rgba(59,142,240,.12);border:1px solid rgba(59,142,240,.3);border-radius:5px;padding:1px 6px;margin-left:4px}
.mc-overview{background:var(--elev);border:1px solid var(--line);border-left:3px solid var(--blue);border-radius:10px;padding:11px 13px}
.mc-direntry.flash{border-color:var(--spark);box-shadow:0 0 0 3px rgba(255,92,92,.18);animation:dirflash 1.4s ease}
@keyframes dirflash{0%{box-shadow:0 0 0 6px rgba(255,92,92,.32)}100%{box-shadow:0 0 0 3px rgba(255,92,92,0)}}
@media(max-width:720px){.mc-nav{margin-left:0}.mc-hero h1{font-size:34px}}
@media(max-width:1360px){.mc-brand .sub{display:none}}
@media(max-width:960px){.mc-searchbtn-kbd{display:none}}

.mc-authwrap{min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;
  position:relative;overflow:hidden;background:#FFFCFB}
.mc-authwrap::before,.mc-authwrap::after{content:"";position:absolute;border-radius:50%;filter:blur(90px);pointer-events:none}
.mc-authwrap::before{width:620px;height:620px;right:-140px;top:-220px;background:rgba(255,92,92,.20)}
.mc-authwrap::after{width:520px;height:520px;left:-180px;bottom:-200px;background:rgba(255,138,61,.14)}
.mc-authcard{position:relative;z-index:1;background:#fff;border:0;border-radius:20px;
  padding:52px 44px;max-width:430px;width:100%;text-align:center;
  box-shadow:0 1px 2px rgba(24,30,54,.04),0 12px 32px -8px rgba(24,30,54,.10),0 40px 80px -24px rgba(24,30,54,.14);
  animation:mcAuthIn .55s cubic-bezier(.16,1,.3,1) both}
.mc-authcard h1{font-family:var(--disp);font-size:30px;font-weight:700;margin:0;color:#171A21;letter-spacing:-.02em}
.mc-authbadge{display:inline-block;margin:14px 0 0;padding:6px 14px;border-radius:var(--r-pill);
  background:var(--spark-soft);color:var(--spark2);font-size:11.5px;font-weight:700;letter-spacing:.08em}
.mc-authcard p{font-size:14.5px;line-height:1.7;color:#5F6472;margin:26px 0 0}
.mc-authfoot{font-size:12px;color:#9AA0AE;line-height:1.6;margin:22px 0 0}
.mc-authbtn{width:100%;margin-top:26px;padding:15px 18px;border-radius:12px;
  border:1px solid #DCE0E8;background:#fff;color:#22262F;font-size:15px;font-weight:600;cursor:pointer;
  display:flex;align-items:center;justify-content:center;gap:11px;box-shadow:0 1px 2px rgba(24,30,54,.04);
  transition:border-color .16s,box-shadow .16s,background .16s}
.mc-authbtn:hover:not(:disabled){border-color:#BFC5D2;box-shadow:0 3px 10px -2px rgba(24,30,54,.10)}
.mc-authbtn:active:not(:disabled){background:#F7F8FA}
.mc-authbtn:disabled{opacity:.55;cursor:default}
.mc-authbtn svg{flex:0 0 auto}
.mc-authbtn.ghost{font-size:13.5px;font-weight:600;color:#5F6472;margin-top:20px}
.mc-authspin{width:22px;height:22px;border:2.5px solid rgba(255,92,92,.2);border-top-color:var(--c-red);border-radius:50%;margin:0 auto 14px;animation:mcspin .8s linear infinite}
@keyframes mcAuthIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes mcFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-6px)}}
@keyframes mcspin{to{transform:rotate(360deg)}}

.mc-splitshell{display:flex;min-height:100vh;width:100%}
.mc-mainpane{flex:1;min-width:0}
.mc-sidehelp{width:440px;max-width:42vw;flex-shrink:0;height:100vh;position:sticky;top:0;align-self:flex-start;overflow:hidden;
  border-left:1px solid var(--line);background:var(--panel);display:flex;flex-direction:column;box-shadow:-10px 0 32px rgba(0,0,0,.08);z-index:60}
.mc-sidehd{display:flex;align-items:center;justify-content:space-between;padding:18px 22px;border-bottom:1px solid var(--line);font-size:16px;font-weight:700;color:var(--ink);flex-shrink:0}
.mc-sidebody{flex:1;overflow-y:auto;padding:18px 22px;display:flex;flex-direction:column;gap:12px}
@media(max-width:900px){.mc-sidehelp{position:fixed;top:0;right:0;width:100vw;max-width:100vw;height:100vh}}

.mc-helpbtn{width:26px;height:26px;border-radius:50%;border:1.5px solid var(--line);background:var(--panel);color:var(--faint);font-weight:700;font-size:13px;cursor:pointer;line-height:1;margin-left:6px}
.mc-tourmenu{margin-left:8px;flex-shrink:0}
.mc-tourmenu-btn{padding:6px 11px;border-radius:9px;border:1.5px solid var(--line);background:var(--panel);color:var(--muted);
  font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap}
.mc-tourmenu-btn:hover{color:var(--spark);border-color:rgba(255,92,92,.4)}
.mc-tourmenu-pop{position:absolute;top:calc(100% + 6px);right:0;z-index:60;background:var(--panel);border:1px solid var(--line2);
  border-radius:11px;box-shadow:0 10px 26px -6px rgba(22,23,42,.22);padding:6px;min-width:200px;max-width:280px;display:flex;flex-direction:column;gap:2px}
.mc-tourmenu-item{display:flex;flex-direction:column;align-items:flex-start;gap:1px;padding:8px 10px;border-radius:8px;border:0;
  background:none;text-align:left;cursor:pointer;font-size:12.5px;font-weight:700;color:var(--ink)}
.mc-tourmenu-item span{font-size:10.5px;font-weight:500;color:var(--faint)}
.mc-tourmenu-item:hover{background:var(--elev)}
.mc-themeseg{display:flex;border:1.5px solid var(--line);border-radius:9px;background:var(--panel);padding:2px;flex-shrink:0}
.mc-themeseg-b{padding:4px 9px;border-radius:7px;border:0;background:transparent;color:var(--muted);font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap}
.mc-themeseg-b.on{background:var(--elev2);color:var(--tx)}
.mc-searchbtn{padding:6px 11px;border-radius:9px;border:1.5px solid var(--line);background:var(--panel);color:var(--muted);
  font-size:11.5px;font-weight:700;cursor:pointer;white-space:nowrap;display:flex;align-items:center;gap:6px}
.mc-searchbtn:hover{color:var(--spark);border-color:rgba(255,92,92,.4)}
.mc-searchbtn-kbd{font-size:9.5px;font-weight:700;color:var(--faint);background:var(--elev);border-radius:4px;padding:1px 5px}
.mc-bell{position:relative;flex-shrink:0}
.mc-bell-btn{padding:6px 9px;border-radius:9px;border:1.5px solid var(--line);background:var(--panel);font-size:13px;cursor:pointer;position:relative}
.mc-bell-btn:hover{border-color:rgba(255,92,92,.4)}
.mc-bell-dot{position:absolute;top:5px;right:6px;width:6px;height:6px;border-radius:50%;background:var(--spark)}
.mc-bell-pop{position:absolute;top:calc(100% + 6px);right:0;z-index:60;background:var(--panel);border:1px solid var(--line2);
  border-radius:11px;box-shadow:0 10px 26px -6px rgba(22,23,42,.22);padding:8px;max-width:340px;width:94vw;max-height:min(480px,70vh);overflow-y:auto}
.mc-bell-h{font-size:11px;font-weight:700;color:var(--faint);text-transform:uppercase;letter-spacing:.03em;padding:2px 6px 6px}
.mc-bell-empty{font-size:12px;color:var(--faint);padding:10px 6px}
.mc-bell-item{display:block;width:100%;text-align:left;padding:8px 8px;border-radius:8px;background:none;border:0;cursor:pointer}
.mc-bell-item.static{cursor:default;opacity:.75}
.mc-bell-item:hover{background:var(--elev)}
.mc-bell-item-tags{display:flex;align-items:center;gap:4px;margin-bottom:4px}
.mc-bell-item-subj{font-size:12px;font-weight:700;color:var(--tx);line-height:1.3}
.mc-bell-item-meta{font-size:10.5px;color:var(--faint);margin-top:2px}
.mc-bell-allbtn{display:block;width:100%;text-align:center;margin-top:4px;padding:8px;border-radius:8px;border:0;border-top:1px solid var(--line);background:none;color:var(--ai);font-size:11.5px;font-weight:700;cursor:pointer}
.mc-bell-allbtn:hover{background:rgba(59,142,240,.07)}
.mc-bell-more{font-size:10.5px;color:var(--faint);text-align:center;padding:6px}
.mc-palette-ov{position:fixed;inset:0;background:rgba(15,16,24,.42);z-index:200;display:flex;align-items:flex-start;justify-content:center;padding-top:min(14vh,120px)}
.mc-palette{width:min(560px,92vw);background:var(--panel);border-radius:14px;box-shadow:0 24px 60px -12px rgba(0,0,0,.4);overflow:hidden;display:flex;flex-direction:column;max-height:70vh}
.mc-palette-in{width:100%;border:0;border-bottom:1px solid var(--line);padding:16px 18px;font-size:15px;outline:none;font-family:inherit}
.mc-palette-list{overflow-y:auto;padding:6px}
.mc-palette-empty{padding:20px;text-align:center;color:var(--faint);font-size:13px}
.mc-palette-group{margin-bottom:4px}
.mc-palette-grouph{font-size:10.5px;font-weight:700;color:var(--faint);text-transform:uppercase;letter-spacing:.03em;padding:8px 10px 4px}
.mc-palette-item{display:flex;align-items:center;gap:9px;width:100%;text-align:left;padding:9px 10px;border-radius:8px;background:none;border:0;cursor:pointer;font-size:13px;color:var(--tx)}
.mc-palette-item .ic{font-size:14px}
.mc-palette-item .mc-palette-tag{margin-left:auto;font-size:10px;font-weight:700;color:var(--faint);background:var(--elev);border-radius:5px;padding:2px 6px}
.mc-palette-item.hi{background:var(--elev)}
.mc-palette-ft{padding:8px 14px;border-top:1px solid var(--line);font-size:10.5px;color:var(--faint);text-align:center}
.mc-bottomnav{display:none}
@media(max-width:720px){
  .mc-bottomnav{position:fixed;left:0;right:0;bottom:0;z-index:80;display:flex;background:var(--panel);border-top:1px solid var(--line);
    padding:6px 4px calc(6px + env(safe-area-inset-bottom));box-shadow:0 -4px 16px -6px rgba(22,23,42,.12)}
  .mc-bottomnav-b{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;background:none;border:0;padding:5px 2px;border-radius:9px;color:var(--faint)}
  .mc-bottomnav-b .ic{font-size:17px}
  .mc-bottomnav-b .lb{font-size:9.5px;font-weight:700}
  .mc-bottomnav-b.on{color:var(--spark)}
  .mc-root{padding-bottom:58px}
  .mc-searchbtn span:last-child{display:none}
}
.mc-helpbtn:hover{border-color:var(--ai);color:var(--ai)}
.mc-helpx{border:none;background:none;color:var(--faint);cursor:pointer;font-size:14px;padding:2px 4px}
.mc-helpmsg{font-size:13px;line-height:1.7;padding:9px 11px;border-radius:10px;white-space:pre-wrap;max-width:92%}
.mc-helpmsg.ai{background:rgba(59,142,240,.08);color:var(--tx);align-self:flex-start}
.mc-helpmsg.me{background:var(--panel);color:var(--ink);align-self:flex-end}
.mc-helpin{display:flex;gap:8px;padding:14px 22px;border-top:1px solid var(--line);flex-shrink:0}
.mc-helpin input{flex:1;border:1px solid var(--line);border-radius:9px;padding:9px 11px;font-size:13px;min-width:0}
.mc-helpin button{border:none;background:var(--ai);color:#fff;font-size:12.5px;font-weight:700;border-radius:9px;padding:9px 14px;cursor:pointer;white-space:nowrap}
.mc-helpin button:disabled{opacity:.5;cursor:default}
.mc-helpsugg{display:flex;flex-direction:column;gap:7px;align-items:flex-start;margin-top:2px}
.mc-helpchip{border:1px solid var(--line);background:var(--panel);color:var(--ai);font-size:12.5px;font-weight:600;border-radius:999px;padding:7px 13px;cursor:pointer;text-align:left;max-width:100%}
.mc-helpchip:hover{background:rgba(59,142,240,.08);border-color:var(--ai)}

.mc-minibtn{width:15px;height:15px;line-height:15px;border-radius:50%;border:0;background:transparent;
  color:var(--dim);font-size:11px;font-weight:600;cursor:help;padding:0;display:inline-flex;align-items:center;
  justify-content:center;margin-left:4px;vertical-align:middle;transition:color .14s,background .14s}
.mc-minibtn:hover{background:var(--elev2);color:var(--muted)}
.mc-hhbubble-fx{position:fixed;box-sizing:border-box;min-width:260px;max-width:260px;max-height:60vh;overflow-y:auto;overflow-x:hidden;background:var(--inkbg);color:#fff;font-family:var(--body);font-size:12px;line-height:1.6;
  padding:9px 11px;border-radius:8px;pointer-events:none;z-index:99999;text-align:left;box-shadow:0 8px 22px rgba(0,0,0,.35);
  white-space:normal;word-wrap:break-word;word-break:break-word;overflow-wrap:anywhere;hyphens:none}
.mc-hhbubble-fx,.mc-hhbubble-fx *{color:#fff !important;font-family:var(--body) !important}

.mc-admwrap{display:flex;gap:22px;align-items:flex-start}
.mc-admside{width:190px;flex-shrink:0;display:flex;flex-direction:column;gap:3px;position:sticky;top:20px}
.mc-admside-btn{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:9px 10px;border-radius:9px;border:0;background:none;cursor:pointer;font-size:13px;font-weight:600;color:var(--muted)}
.mc-admside-btn:hover{background:var(--elev)}
.mc-admside-btn.on{background:var(--spark);color:#fff}
.mc-admside-icon{font-size:14px}
.mc-admside-label{flex:1;min-width:0}
.mc-admside-count{font-size:10.5px;font-weight:700;background:rgba(0,0,0,.08);border-radius:999px;padding:1px 7px;color:inherit}
.mc-admside-btn.on .mc-admside-count{background:rgba(255,255,255,.25)}
.mc-admbody{flex:1;min-width:0}
@media (max-width:760px){.mc-admwrap{flex-direction:column}.mc-admside{position:static;width:100%;flex-direction:row;flex-wrap:wrap}}
.mc-admsection{margin-bottom:20px}
.mc-admsection>h2{margin-top:0;margin-bottom:6px}
.mc-admsection>h2:first-child{margin-top:0}
.mc-admsection>p{margin-top:-2px}
.mc-admhead{margin-bottom:22px;max-width:720px}
.mc-admhead-eyebrow{display:block;font-size:10.5px;font-weight:700;letter-spacing:.12em;color:var(--dim);margin-bottom:6px}
.mc-admhead .mc-drillhead{margin:0 0 8px}
.mc-admhead .mc-drillsub{margin:0;font-size:13px;line-height:1.7}
.mc-admfilter{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px;
  font-size:12.5px;color:var(--tx);background:var(--elev2);border-radius:var(--r-sm);padding:9px 12px}
.mc-admlist{border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel)}
.mc-admlistrow{display:flex;align-items:center;gap:12px;padding:10px 14px;border-bottom:1px solid var(--line);font-size:12.5px}
.mc-admlistrow:last-child{border-bottom:none}
.mc-admlistrow:hover{background:var(--elev)}
.mc-admtable{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--panel)}
.mc-admrow{display:grid;grid-template-columns:2fr .8fr .8fr .9fr 1fr;gap:10px;padding:11px 14px;align-items:center;font-size:12.5px;border-bottom:1px solid var(--line);cursor:pointer}
.mc-admrow>span{min-width:0;overflow-wrap:break-word}
.mc-admrow:last-child{border-bottom:none}
.mc-admrow:hover{background:var(--elev)}
.mc-admrow.on{background:rgba(255,92,92,.06)}
@media(max-width:720px){.mc-admrow{grid-template-columns:1fr 1fr;row-gap:4px;font-size:11.5px;padding:10px 12px}.mc-admrow.mc-admhd{display:none}}
.mc-admhd{background:var(--elev);font-weight:700;font-size:11px;letter-spacing:.04em;color:var(--muted);cursor:default}
.mc-admhd:hover{background:var(--elev)}
.mc-admfeed{display:flex;flex-direction:column;background:var(--panel);border:1px solid var(--line);
  border-radius:var(--r-md);overflow:hidden}
.mc-admfeedrow{display:grid;grid-template-columns:140px 116px 210px minmax(0,1fr);gap:14px;align-items:center;
  font-size:12.5px;padding:9px 16px;border:0;border-bottom:1px solid var(--line);border-radius:0;background:transparent}
.mc-admfeed .mc-admfeedrow:last-child{border-bottom:0}
.mc-admfeedrow:not(.mc-admfeedhd):hover{background:var(--elev2)}
.mc-admfeedhd{position:sticky;top:0;z-index:1;background:var(--elev2);
  font-size:11px;font-weight:600;color:var(--muted);letter-spacing:.02em;padding:9px 16px}
.mc-admfeed-who{font-weight:500;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mc-admfeed-detail{color:var(--muted);min-width:0;overflow:hidden;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;line-height:1.5}
.mc-admfeed-ts{color:var(--faint);font-size:11.5px;white-space:nowrap;font-variant-numeric:tabular-nums}
@media(max-width:860px){.mc-admfeedrow{grid-template-columns:130px 110px minmax(0,1fr);row-gap:3px}
  .mc-admfeedhd{display:none}
  .mc-admfeed-detail{grid-column:1/-1;white-space:normal}}
`;

/* ============================ matching engine ============================ */
const STOP = new Set(
  ("the a an and or for of to in on with is are be by from as at into that this it its their our your " +
   "platform solution service product company startup business market customer customers team using use " +
   "based enable enables help helps make makes build builds provide provides software tool tools system data")
    .split(/\s+/)
);
function tokens(s){
  if(!s) return [];
  return (s.toLowerCase().match(/[0-9a-z]{2,}/g)||[]).filter(t=>!STOP.has(t));
}
function tf(toks){const m=Object.create(null);for(const t of toks)m[t]=(m[t]||0)+1;return m;}
function cosine(a,b){
  let dot=0,na=0,nb=0;
  for(const k in a){na+=a[k]*a[k]; if(b[k])dot+=a[k]*b[k];}
  for(const k in b)nb+=b[k]*b[k];
  return (na&&nb)?dot/Math.sqrt(na*nb):0;
}
function jaccard(a,b){
  const A=new Set((a||[]).map(x=>x.toLowerCase())), B=new Set((b||[]).map(x=>x.toLowerCase()));
  if(!A.size||!B.size)return 0;
  let i=0;A.forEach(x=>{if(B.has(x))i++;});
  return i/(A.size+B.size-i);
}

const EMB_FIELDS=["sector","solution","problem","target","exp"];
function embedFieldTexts(x){
  const expR = x.expReal || x.history;
  const advR = (x.adviseReal&&x.adviseReal.length)?x.adviseReal:(x.adviseTopics||[]);
  const it=x.industryTax, ct=x.customerType, pf=x.problemFn, sg=x.stage;
  const sectorTax = it?.major ? [it.major, ...(it.sub||[]), ...(it.model||[])].join(' ') : '';
  const problemTax = pf?.core?.length ? [...(pf.core||[]), ...(pf.features||[]), ...(pf.scenario||[])].join(' ') : '';
  const targetTax = ct?.target?.length ? [...(ct.target||[]), ct.decision, ...(ct.sales||[])].filter(Boolean).join(' ') : '';
  const stageTax = sg&&(sg.round||sg.team||sg.maturity) ? [sg.round,sg.team,sg.maturity].filter(Boolean).join(' ') : '';
  return {
    sector: [(x.sector||[]).join(' '), sectorTax].filter(Boolean).join(' / '),
    solution: String(x.solutionLong||x.solution||"").slice(0,3000),
    problem: [String(x.problemLong||x.problem||"").slice(0,3000), problemTax].filter(Boolean).join('\n'),
    target: [String(x.targetLong||x.target||"").slice(0,3000), targetTax].filter(Boolean).join('\n'),
    exp: [expR, advR.join(' '), x.detail, x.irText, x.uploadedText, x.driveNoteText, stageTax].filter(Boolean).join('\n').slice(0,3000),
  };
}
function needsReembed(x, cached){
  const texts=embedFieldTexts(x);
  return EMB_FIELDS.some(f=>{
    const t=texts[f]; if(!t.trim()) return false;
    return !cached || cached[f+"Hash"]!==hashStr(t);
  });
}
const EMBED_MODEL_VERSION="e3s6";
function hashStr(s){
  s=String(s||"")+"::"+EMBED_MODEL_VERSION; let h=0;
  for(let i=0;i<s.length;i++){ h=(Math.imul(31,h)+s.charCodeAt(i))|0; }
  return String(h);
}
function cosineVec(a,b){
  if(!a||!b||a.length!==b.length) return null;
  let dot=0,na=0,nb=0;
  for(let i=0;i<a.length;i++){ dot+=a[i]*b[i]; na+=a[i]*a[i]; nb+=b[i]*b[i]; }
  return (na&&nb)?dot/Math.sqrt(na*nb):0;
}
// Vectors for the semantic half of the blended similarity score. The original
// called a hosted embedding endpoint and cached the result; the demo derives
// them locally, so the blend still runs and nothing is sent anywhere.
async function embedTexts(texts) {
  return ENGINE.embedTexts(texts);
}

// build alum vectors (recomputable when alumni are edited in the directory)
function buildIndex(list,embMap){ return list.map(a=>{
  // real data (verified) supersedes seeded/mock when present, so matching uses facts the moment they're inserted
  const expR = a.expReal||a.history||"";
  const advR = (a.adviseReal&&a.adviseReal.length?a.adviseReal:(a.adviseTopics||[])).join(" ");
  const irR  = a.irText?String(a.irText).slice(0,2500):"";
  const combined = [a.company,a.problem,a.solution,a.target,(a.sector||[]).join(" "),expR,advR,irR].join(" ");
  return {
    a,
    tCombined: tf(tokens(combined)),
    tSol: tf(tokens([a.solution,irR].join(" "))),
    tProb: tf(tokens([a.problem,irR].join(" "))),
    tTar: tf(tokens(a.target)),
    // expertise channel: what this alum actually KNOWS — verified experience + advise topics + IR + how they solved their own problem + domain
    tExp: tf(tokens([expR,advR,a.solution,(a.sector||[]).join(" "),irR].join(" "))),
    setProbSol: new Set(tokens(a.problem+" "+a.solution+" "+irR)),
    setExp: new Set(tokens(expR+" "+advR)),
    embSector: embMap?.[a.id]?.sector||null,
    embSolution: embMap?.[a.id]?.solution||null,
    embProblem: embMap?.[a.id]?.problem||null,
    embTarget: embMap?.[a.id]?.target||null,
    embExp: embMap?.[a.id]?.exp||null,
  };
}); }

const POOL_SIZE = 500;

function scoreAll(app, weights, query, ALUM_IDX, appEmbFields, queryEmb){
  const aSol=tf(tokens(app.solution)), aProb=tf(tokens(app.problem)), aTar=tf(tokens(app.target));
  const aProbSol=new Set(tokens(app.problem+" "+app.solution));
  const help=(app.helpWanted||[]);
  // help-areas count in matching ONLY when sourced from an uploaded application file or an explicit edit (helpVerified).
  // Seeded demo help-areas do not count. There is no visible tab/slider/bar — it is a silent signal.
  const useHelp = !!app.helpVerified && help.length>0;
  const HELP_W = 16; // fixed internal weight (not user-adjustable)
  const EMB_BLEND = 0.65;
  const EMB_FLOOR = 0.35;
  const rescaleEmb = (c)=> c==null ? null : Math.max(0, Math.min(1, (c-EMB_FLOOR)/(1-EMB_FLOOR)));
  // applicant "need" feeds the experience channel; verified help-areas are blended in
  const aNeed=tf(tokens([app.problem,app.solution,app.target,(useHelp?help.join(" "):""),(app.sector||[]).join(" ")].join(" ")));
  const aNeedSet=new Set(tokens([app.problem,app.solution,(useHelp?help.join(" "):"")].join(" ")));
  const qtf = query? tf(tokens(query)) : null;
  const W = weights, baseSum=(W.sector+W.solution+W.problem+W.target+(W.exp||0)+(useHelp?HELP_W:0))||1;
  const emb=appEmbFields||{};
  const blend=(kwSim,embSim)=>{ const e=rescaleEmb(embSim); return e!=null ? kwSim*(1-EMB_BLEND)+e*EMB_BLEND : kwSim; };
  const out = ALUM_IDX.map(ix=>{
    const sectorSim0=jaccard(app.sector, ix.a.sector);
    const solSim0=cosine(aSol, ix.tSol);
    const probSim0=cosine(aProb, ix.tProb);
    const tarSim0=cosine(aTar, ix.tTar);
    const expSim0=cosine(aNeed, ix.tExp);   // applicant need vs alum's experience/advisory expertise
    const embSectorSim=(emb.sector && ix.embSector) ? cosineVec(emb.sector, ix.embSector) : null;
    const embSolutionSim=(emb.solution && ix.embSolution) ? cosineVec(emb.solution, ix.embSolution) : null;
    const embProblemSim=(emb.problem && ix.embProblem) ? cosineVec(emb.problem, ix.embProblem) : null;
    const embTargetSim=(emb.target && ix.embTarget) ? cosineVec(emb.target, ix.embTarget) : null;
    const embExpSim=(emb.exp && ix.embExp) ? cosineVec(emb.exp, ix.embExp) : null;
    const sectorSim=blend(sectorSim0,embSectorSim), solSim=blend(solSim0,embSolutionSim), probSim=blend(probSim0,embProblemSim), tarSim=blend(tarSim0,embTargetSim), expSim=blend(expSim0,embExpSim);
    const coveredTopics = useHelp ? help.filter(h=>(ix.a.adviseTopics||[]).includes(h)) : [];
    const cover = useHelp && help.length ? coveredTopics.length/help.length : 0;
    let raw = (W.sector*sectorSim + W.solution*solSim + W.problem*probSim + W.target*tarSim + (W.exp||0)*expSim + (useHelp?HELP_W*cover:0))/baseSum;
    let searchSim=0;
    if(qtf){
      const kwSim=cosine(qtf, ix.tCombined);
      const qSemSim=(queryEmb && ix.embSolution) ? cosineVec(queryEmb, ix.embSolution) : null;
      const qSemRe = rescaleEmb(qSemSim);
      searchSim = qSemRe!=null ? (kwSim*0.35 + qSemRe*0.65) : kwSim;
      raw = raw*0.45 + searchSim*0.55;
    }
    // shared signals
    const sharedSec=(app.sector||[]).filter(s=>ix.a.sector.map(x=>x.toLowerCase()).includes(s.toLowerCase()));
    const sharedKw=[]; aProbSol.forEach(t=>{if(ix.setProbSol.has(t)&&sharedKw.length<3)sharedKw.push(t);});
    const expKw=[]; aNeedSet.forEach(t=>{if(ix.setExp.has(t)&&expKw.length<2)expKw.push(t);});
    // 0-100 per-dimension display (blended cosines scaled for readability; ordering unaffected)
    const dims=[
      {k:'Industry',v:Math.round(sectorSim*100)},
      {k:'Solution',v:Math.round(Math.min(1,solSim*1.8)*100)},
      {k:'Problem',v:Math.round(Math.min(1,probSim*1.8)*100)},
      {k:'Target',v:Math.round(Math.min(1,tarSim*1.8)*100)},
      {k:'Experience',v:Math.round(Math.min(1,expSim*1.8)*100)},
    ];
    // ABSOLUTE fit score (0-100) = weighted avg of the visible breakdown bars. Not relative to the top card,
    // so a high gauge must be earned across dimensions; weak matches read low.
    let fit=(W.sector*dims[0].v + W.solution*dims[1].v + W.problem*dims[2].v + W.target*dims[3].v + (W.exp||0)*dims[4].v + (useHelp?HELP_W*Math.round(cover*100):0))/baseSum;
    if(qtf) fit = fit*0.45 + Math.min(1,searchSim*1.8)*100*0.55;   // mirror the search blend used for ranking
    fit=Math.round(fit);
    return {a:ix.a, raw, fit, sectorSim, solSim, probSim, tarSim, expSim, sectorSimRaw:sectorSim0, solSimRaw:solSim0, searchSim, sharedSec, sharedKw, expKw, coveredTopics, dims};
  });
  return out;
}
// Label shown wherever the interface names what produced a ranking. The
// original named the model here; this build has no model, and the interface
// says so rather than implying one.
const ENGINE_LABEL = "local scoring engine";
const MATCH_MODEL = ENGINE_LABEL;

const ICON_PATHS={
  home:"M3 10.5 12 3l9 7.5M5.5 9.5V20h13V9.5",
  teams:"M4 20v-1.5A3.5 3.5 0 0 1 7.5 15h4A3.5 3.5 0 0 1 15 18.5V20M9.5 11.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6M17 20v-1.5a3.5 3.5 0 0 0-2.2-3.25M15.5 5.6a3 3 0 0 1 0 5.8",
  match:"M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
  calendar:"M4 8.5h16M7.5 4v3M16.5 4v3M5.5 6h13a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 18.5 20h-13A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6",
  mail:"M4 7.5 12 13l8-5.5M5.5 6h13A1.5 1.5 0 0 1 20 7.5v9A1.5 1.5 0 0 1 18.5 18h-13A1.5 1.5 0 0 1 4 16.5v-9A1.5 1.5 0 0 1 5.5 6",
  book:"M12 6.5C10.5 5 8.5 4.5 5 4.5v14c3.5 0 5.5.5 7 2 1.5-1.5 3.5-2 7-2v-14c-3.5 0-5.5.5-7 2M12 6.5v14",
  search:"M20 20l-4.2-4.2M17 11a6 6 0 1 1-12 0 6 6 0 0 1 12 0",
  refresh:"M20 12a8 8 0 1 1-2.6-5.9M20 4v4h-4",
  download:"M12 4v11m0 0 4-4m-4 4-4-4M5 20h14",
  insight:"M9.5 17h5M10 20h4M9 14a3.6 3.6 0 1 1 6 0c0 1.2-.6 2-1 3h-4c-.4-1-1-1.8-1-3M12 3v1.5M5.6 5.6l1 1M3.5 12H5M19 12h1.5M17.4 6.6l1-1",
  external:"M14 4h6v6M20 4l-8.5 8.5M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10",
  warn:"M12 4.5 21 19.5H3zM12 10v4M12 17h.01",
  check:"M5 12.5 10 17.5 19.5 7",
  clock:"M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7.5V12l3 2",
  spark:"M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z",
  close:"M6 6l12 12M18 6L6 18",
  chevron:"M6 9.5l6 6 6-6",
  plus:"M12 5v14M5 12h14",
  doc:"M14 4H7.5A1.5 1.5 0 0 0 6 5.5v13A1.5 1.5 0 0 0 7.5 20h9a1.5 1.5 0 0 0 1.5-1.5V8zM14 4v4h4M9 13h6M9 16.5h4",
  building:"M4 20h16M6 20V5.5A1.5 1.5 0 0 1 7.5 4h5A1.5 1.5 0 0 1 14 5.5V20M14 10h2.5A1.5 1.5 0 0 1 18 11.5V20M9 8h2M9 12h2M9 16h2",
  users:"M4 20v-1.5A3.5 3.5 0 0 1 7.5 15h4A3.5 3.5 0 0 1 15 18.5V20M9.5 11.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
};
function Icon({ name, size = 16, className, style }) {
  const d = ICON_PATHS[name];
  if (!d) return null;
  return (
    <svg className={className} style={style} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

const SUMMARY_MIN_LEN = 40;
const needsResummary = (id, probSum) => {
  const v = probSum[id];
  if (v === undefined) return true;
  return String(v || "").trim().length < SUMMARY_MIN_LEN;
};
const AI_DIM_LABELS = ENGINE.DIMS;
const AI_DIM_WKEYS=["sector","solution","problem","target","exp"];
const AI_DIM_MIX = 0.7;
function weightedAiScore(ai, W){
  if(!ai) return null;
  const sc = (typeof ai.score==="number" && isFinite(ai.score)) ? ai.score : null;
  const bars = ai.bars||{};
  let sum=0, wsum=0;
  AI_DIM_WKEYS.forEach((wk,i)=>{
    const w=(W&&W[wk])||0; if(!w) return;
    const v=Number(bars[AI_DIM_LABELS[i]]);
    if(!isFinite(v)) return;
    sum += w*v; wsum += w;
  });
  if(!wsum) return sc;
  const dimAvg = sum/wsum;
  return sc==null ? dimAvg : dimAvg*AI_DIM_MIX + sc*(1-AI_DIM_MIX);
}
// ---------------------------------------------------------------------------
//  Industry relation. Both the ranking engine and the screens need to answer
//  "are these two in the same industry", and they must answer identically —
//  when the two drifted apart, a card could show a same-industry badge while
//  the score carried a cross-industry penalty. The single implementation lives
//  in src/matching/engine.ts; these are thin re-exports so existing call sites
//  read the same as before.
//
//  The rule that matters: method tags ("AI", "SaaS", "automation") are stripped
//  before comparison, so two companies that merely use the same technology are
//  never treated as sharing a market.
// ---------------------------------------------------------------------------
const industryRel = ENGINE.industryRelation;
const industryRelInferred = ENGINE.industryRelationInferred;

const RANK_PENALTY = { noInvestRecord:8 };
const INDUSTRY_ADJ = {
  same:    { factor: 1.00, bonus: 12 },
  near:    { factor: 1.00, bonus:  5 },
  unknown: { factor: 0.70, bonus:  0 },
  cross:   { factor: 0.50, bonus:  0 },
};
function sectorShare(W){
  const total = AI_DIM_WKEYS.reduce((s,k)=>s+((W&&W[k])||0),0);
  if(!total) return 0.2;
  return ((W&&W.sector)||0)/total;
}
function industryAdjust(rel, W){
  const e = INDUSTRY_ADJ[rel];
  if(!e) return {factor:1, bonus:0};
  const t = Math.max(0, Math.min(1, (sectorShare(W)-0.2)/0.8));
  const strength = 0.4 + 0.6*t;
  return { factor: 1+(e.factor-1)*strength, bonus: e.bonus*strength };
}
function sectorOnlyMode(W){ return sectorShare(W)>0.99; }
// Format an ISO timestamp as "YYYY.MM.DD HH:mm" (local time) for the match ledger.
function fmtTs(iso){
  try{ const d=new Date(iso); const p=n=>String(n).padStart(2,"0");
    return `${d.getFullYear()}.${p(d.getMonth()+1)}.${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }catch(e){ return iso||""; }
}
/* ============================ reranking ============================ */
const dossierCap=(s,n)=>{ s=String(s||"").trim(); return s.length>n ? s.slice(0,n)+"…" : s; };
function displaySector(rec){
  const it=rec&&rec.industryTax;
  if(it&&it.major) return [it.major, ...(it.sub||[]).slice(0,2)];
  return rec&&rec.sector||[];
}
function pickBest(...vals){
  for(const v of vals){ const s=(typeof v==="string")?v.trim():""; if(s) return s; }
  return "";
}
function dossier(x){
  const expR = x.expReal || x.history;                                  // verified experience supersedes mock history
  const advR = (x.adviseReal&&x.adviseReal.length)?x.adviseReal:(x.adviseTopics||[]);
  const it=x.industryTax, ct=x.customerType, pf=x.problemFn, sg=x.stage;
  const parts=[
    x.company,
    (x.sector||[]).length?("IND:"+(x.sector||[]).join(', ')):"",
    it?.major?("SUB:"+[it.major,...(it.sub||[])].join(', ')+((it.model||[]).length?(" · model:"+it.model.join(',')):"")):"",
    (x.vertical||[]).length?("VERT:"+x.vertical.join(', ')):"",
    (it?.tech||[]).length?("TECH:"+it.tech.join(', ')+" (method, not industry)"):"",
    ct?.target?.length?("CUS:"+ct.target.join(',')+(ct.decision?(" · "+ct.decision):"")+((ct.sales||[]).length?(" · "+ct.sales.join(',')):"")):"",
    pf?.core?.length?("FN:"+pf.core.join(',')+((pf.features||[]).length?(" · features:"+pf.features.join(',')):"")+((pf.scenario||[]).length?(" · scenarios:"+pf.scenario.join(',')):"")):"",
    sg&&(sg.round||sg.team||sg.maturity)?("STG:"+[sg.round,sg.team,sg.maturity].filter(Boolean).join(' · ')):"",
    (x.problemLong||x.problem)?("PRB:"+dossierCap(x.problemLong||x.problem,250)):"",
    (x.solutionLong||x.solution)?("SOL:"+dossierCap(x.solutionLong||x.solution,250)):"",
    (x.targetLong||x.target)?("TGT:"+dossierCap(x.targetLong||x.target,200)):"",
    expR?((x.expReal?"EXP*:":"EXP:")+dossierCap(expR,300)):"",
    advR.length?((x.adviseReal&&x.adviseReal.length?"ADV*:":"ADV:")+advR.slice(0,5).join(', ')):"",
    (!x._summarized&&x.detail)?("DTL:"+dossierCap(x.detail,200)):"",
    (!x._summarized&&x.irText)?("IR*:"+dossierCap(x.irText,250)):"",
    (!x._summarized&&x.uploadedText)?("DOC:"+dossierCap(x.uploadedText,250)):"",
    x.isMockProfile?"STATUS: unverified (placeholder text - reference only)":"",
  ].filter(Boolean);
  return parts.join('\n');
}

// ============================================================================
//  Reranking.
//
//  In the internal product this stage sent the whole candidate pool to a
//  language model in one prompt and asked it to score each candidate on five
//  axes. Its real job was anti-inflation: stopping two companies that share
//  surface vocabulary ("generative AI", "automation", "SaaS") from reading as a
//  domain match when they sell into completely different markets.
//
//  The demo does the same work with the deterministic engine in
//  src/matching/engine.ts. No model is called and nothing leaves the browser,
//  so the same applicant and the same pool always produce the same ranking.
//  The interface below is unchanged, which is why every caller downstream —
//  the cache key, the score breakdown, the caveat badges — still works.
// ============================================================================
async function aiRerank(app, cands, emphasis, opts) {
  return ENGINE.rerank(app, cands, emphasis, { limit: opts?.limit ?? 14 });
}

/* ============================ gauge ============================ */
function scoreBand(pct){
  if(pct>=70) return {k:"strong", label:"Strong"};
  if(pct>=55) return {k:"good",   label:"Good"};
  if(pct>=40) return {k:"fair",   label:"Fair"};
  return {k:"weak", label:"Weak"};
}
function Gauge({pct}){
  const band=scoreBand(pct);
  return (
    <div className={"mc-gauge "+band.k}>
      <div className="mc-gauge-n">{pct}</div>
      <div className="mc-gauge-track"><i style={{width:Math.max(4,Math.min(100,pct))+'%'}}/></div>
      <Hint text={MINI_TOPICS.aiScore.description}>
        <div className="mc-gband hintable">{band.label}</div>
      </Hint>
    </div>
  );
}

/* provenance dot */
const PROVC={real:'var(--green)',web:'var(--blue)',inferred:'var(--purple)',mock:'var(--gray)'};
const PROVL={real:'Verified',web:'Web-sourced',inferred:'Inferred',mock:'Placeholder'};
function Prov({k}){const t=k||'mock'; if(t!=='real'&&t!=='web') return null; return <span className="mc-prov"><span className="mc-dot" style={{background:PROVC[t],margin:0}}/>{PROVL[t]}</span>;}

const FREEMAIL=new Set(['gmail.com','naver.com','daum.net','hanmail.net','nate.com','kakao.com','outlook.com','hotmail.com','yahoo.com','yahoo.co.kr','icloud.com','me.com','protonmail.com','hotmail.co.kr']);
function copyToClipboard(text,label){
  if(!text) return;
  (navigator.clipboard?navigator.clipboard.writeText(text):Promise.reject())
    .then(()=>toast(`${label||'Value'} copied · ${text}`,"success"))
    .catch(()=>toast("Copy failed","error"));
}
function EmptyHint({icon,children}){
  return <div className="mc-emptyhint"><span className="ic">{icon||''}</span><span>{children}</span></div>;
}
function MailStatusBadge({m}){
  if(m.sendOk===false) return <Hint text={"Send failed — "+(m.sendError||"unknown cause")}><span className="mc-mailstatus fail">{"Send failed"}</span></Hint>;
  if(m.sendOk===true) return <Hint text={"It actually arrived in the recipient's mailbox."}><span className="mc-mailstatus ok">{"Sent"}</span></Hint>;
  return null;
}
const MAIL_PREVIEW_SAMPLE = { menteeCompany:"Kestrel Studio", mentorCompany:"Northgate Signal", menteeIntro:"Kestrel Studio — generative AI for marketing video", mentorRep:"Priya Raman of Northgate Signal", previousSlot:"Mon 14 Apr, 10:00" };
function fillPreviewTokens(text){ return String(text||"").replace(/\{\{(.+?)\}\}/g,(_,k)=>MAIL_PREVIEW_SAMPLE[k.trim()]??`{{${k.trim()}}}`); }
function stripHtml(html){ return String(html||"").replace(/<style[\s\S]*?<\/style>/gi,"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim(); }
function siteFromEmail(email){ if(!email||email.indexOf('@')<0)return ""; const d=email.split('@').pop().toLowerCase().trim(); if(!d||FREEMAIL.has(d))return ""; return "https://"+d; }

const WHY_DIM_ORDER = ENGINE.DIMS.map((k) => [k, ""]);
function WhyBullets({why}){
  const rows=WHY_DIM_ORDER.filter(([k])=>why&&why[k]);
  if(!rows.length&&!(why&&why.watch)) return <p style={{margin:0,fontSize:12.5,color:'var(--faint)'}}>{"(Could not find a reason for the fit.)"}</p>;
  return (
    <ul className="mc-whybullets">
      {rows.map(([k,ic])=><li key={k}><span className="ic">{ic}</span><b>{k}</b><span>{why[k]}</span></li>)}
      {why&&why.watch&&<li className="watch"><span className="ic">!</span><b>{"Caution"}</b><span>{why.watch}</span></li>}
    </ul>
  );
}
function ResultCard({r,pct,rank,ai,app,onMore,reqStatus,confirmedCount,experienceCount,investInfo,sameIndustry,nearIndustry,crossIndustry,crossByTaxonomy,industryUnknown,industryInferred,notes,onRequest,whyCache,onWhySaved}){
  const [tab,setTab]=useState('insight');
  const [why,setWhy]=useState(false);
  const [whyAI,setWhyAI]=useState(null);
  const [whyState,setWhyState]=useState("idle"); // idle|loading|done|error
  const a=r.a;
  const whyKey=(app&&a)?(app.id+"::"+a.id):null;
  const reason = {pros:ai.pros,watch:ai.watch};
  const dims=(ai.bars?ENGINE.DIMS.map(k=>({k,v:Math.max(0,Math.min(100,Math.round(Number(ai.bars[k])||0)))})):r.dims);
  const dimsSorted=dims.filter(d=>d.v>0).slice().sort((x,y)=>y.v-x.v);
  // Per-card reasoning. The original asked a model to write one line per axis;
  // the demo derives the same five lines from the records themselves, so an
  // explanation can never assert something the profiles do not contain. Results
  // are still cached per applicant/candidate pair so the panel opens instantly
  // the second time.
  const genWhy = () => {
    if (whyKey && whyCache && whyCache[whyKey]) {
      setWhyAI(whyCache[whyKey]);
      setWhyState("done");
      return;
    }
    setWhyState("loading");
    try {
      const j = ENGINE.insightsFor(app || {}, a, ai.bars || {});
      setWhyAI(j);
      setWhyState("done");
      if (whyKey && onWhySaved) onWhySaved(whyKey, j);
    } catch (e) {
      console.error("[insights]", e);
      setWhyState("error");
    }
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- run once when the panel opens
  useEffect(()=>{ if(why && whyState==="idle" && !whyAI) genWhy(); },[why]);
  return (
    <div className="mc-card">
      <div className="mc-cardhead">
        <div className="mc-scorecol">
          <div className={"mc-rank mc-disp"+(rank<=3?" top":"")}>{rank}</div>
          <Gauge pct={pct}/>
        </div>
        <div style={{minWidth:0}}>
          <div className="mc-co">{a.company}{a.batch!=null&&<span className="batch">B{a.batch}</span>}</div>
          <div className="mc-cardmeta">
            {(()=>{const st=alumStatus(a); return st&&(
              <span className={"mc-tag mc-alumst "+st.kind} title={st.title||st.label}>{st.label}</span>
            );})()}
            {a._kind==='alum'&&!a.isMentor&&typeof a.batch==='number'&&a.batch<15&&(
              <span className="mc-tag neutral" title={"Team policy limits candidates to Batch 15+, but this team had no usable candidate there, so the search was widened to all batches. This is an early cohort, so verify that its situation still applies."}>{"Widened batch"}</span>
            )}
            {sameIndustry&&<span className="mc-tag same-ind" title={industryInferred
              ? "Same industry as the applicant — but this was inferred from industry tags because a verified classification is missing. A bonus is applied; fill in the classification in the directory to make it certain."
              : "Same industry category as the applicant — a bonus is applied to the score, and checking only \"Industry\" lists these candidates first."}>{"Same industry"}{industryInferred&&"(inferred)"}</span>}
            {nearIndustry&&<span className="mc-tag same-ind" title={"The major category differs but the narrower industry tags overlap — treated as an adjacent industry with a small bonus applied."}>{"Adjacent industry"}</span>}
            {crossIndustry&&<span className="mc-tag neutral" title={crossByTaxonomy
              ? "Industry differs from the applicant — the score is already halved as a penalty, so a high rank here means it scored strongly on other dimensions."
              : "The caveat flags a different industry. By our own classification the industries overlap or could not be compared, so no extra penalty was applied — it is reflected only in the AI's industry score."}>{"Different industry · reference only"}</span>}
            {industryUnknown&&<span className="mc-tag neutral" title={"Neither a verified classification nor industry tags allowed a comparison with the applicant — the industry may genuinely differ, so check the score and reasoning yourself. A small penalty is applied because no comparison was possible."}>{"Industry unclassified"}</span>}
            {(notes||[]).map(n=><span key={n} className="mc-tag neutral" title={"This candidate is present because the exclusion was turned off; a penalty is applied to its score."}>{n}</span>)}
            {a.noProfile&&<span className="mc-tag neutral">{"Profile not collected"}</span>}
            {!a.noProfile&&a.isMockProfile&&<span className="mc-tag neutral" title={"Problem/solution/target here are generic placeholder text, not this company's real profile — treat as reference only."}>{"Unverified info"}</span>}
            {a._kind==='team'
              ? <span className="mc-tag" style={divisionColorStyle(a._division)} title={"Division / project"}>{a._division}{a._division&&a._project?' · ':''}{a._project}</span>
              : a._kind==='alum'&&<span className="mc-tag">{"Portfolio company"}</span>}
            {a._kind==='alum'&&<InvestStatusBadge invest={investInfo}/>}
            <span className="mc-cardmeta-txt" title={"Total mentoring meetings this mentor has done so far (including other mentees)"}>
              {`Mentoring ×${experienceCount||0}`}{experienceCount>=5?" · Experienced":experienceCount===0?" · First match":""}
            </span>
          </div>
          <div className="mc-cardtabs">
            {[['insight','Insights'],['scores','Score details']].map(([k,l])=>(
              <button key={k} className={"mc-cardtabs-b"+(tab===k?" on":"")} onClick={()=>setTab(k)}>{l}</button>
            ))}
          </div>
          {tab==='insight'&&(
            <div className="mc-reasons">
              <div className="mc-secrow">
                {displaySector(a).length
                  ? displaySector(a).slice(0,3).map(s=><span key={s} className="mc-chip sec" style={{fontSize:11,padding:'1px 7px'}}>{s}</span>)
                  : <span className="mc-chip sec" style={{fontSize:11,padding:'1px 7px',color:'var(--faint)'}}>{"Industry unknown"}</span>}
                {recTech(a).map(s=><span key={s} className="mc-chip tech" style={{fontSize:11,padding:'1px 7px'}} title={"Technology used"}>{s}</span>)}
                <Prov k={a.prov.sector}/>
              </div>
              <div className="mc-pro"><Icon name="check" size={13} /><span>{reason.pros}</span></div>
              {reason.watch&&<div className="mc-watch"><Icon name="warn" size={13} /><span>{reason.watch}</span></div>}
            </div>
          )}
          {tab==='scores'&&(
            <div className="mc-field" style={{marginTop:0}}>
              <div className="lab">{ai&&ai.bars?'Semantic evaluation (AI)':'Preliminary ranking · keyword overlap basis (before AI precision matching)'}</div>
              <div className={"mc-bd mc-bd-big"+(ai&&ai.bars?'':' pending')}>
                {dimsSorted.map(d=>(
                  <div className="mc-bd-i" key={d.k}>
                    <div className="mc-bd-k"><span>{d.k}</span><b>{ai&&ai.bars?d.v:(d.v>0?d.v:'—')}{ai&&ai.bars?'pts':''}</b></div>
                    <span className="mc-bd-bar"><i style={{width:Math.max(3,d.v)+'%',background:d.k==='Experience'?'var(--purple)':'var(--spark)'}}/></span>
                  </div>
                ))}
              </div>
              {ai&&ai.reason&&<div className="mc-airs"><span className="ic"></span><span>{ai.reason}</span></div>}
            </div>
          )}
        </div>
        <div className="mc-reqwrap" onClick={e=>e.stopPropagation()}>
          {confirmedCount>0&&<Hint text={"Confirmed meeting count"}><span className="mc-matchcnt">✓{confirmedCount}{""}</span></Hint>}
          {reqStatus
            ? <span style={{display:'inline-flex',alignItems:'center',gap:4}}>
                <span className={"mc-reqstate"+(reqStatus==="Times proposed"?" mid":reqStatus==="Stuck"?" stuck":"")}>{reqStatus==="Requested"?"Requested · Awaiting schedule":reqStatus==="Stuck"?"Stuck · needs coordination":"Time proposed · Awaiting confirmation"}</span>
                <MiniHelp topic={{title:reqStatus||"Status",brief:true,description:STATUS_EXPLAIN[reqStatus]||"Scheduling in progress"}}/>
              </span>
            : <span><button className="mc-matchbtn req" onClick={()=>onRequest&&onRequest()}>{confirmedCount>0?t("req.rematch"):"REQUEST MATCH"}</button><MiniHelp topic={MINI_TOPICS.requestMatch}/></span>}
        </div>
      </div>
      <div className="mc-cardbtns">
        <button className="mc-abtn" onClick={()=>setWhy(true)}><><Icon name="insight" size={15} />{"Why this match"}</></button>
        <button className="mc-abtn" onClick={onMore}><>{"More in directory"}<Icon name="external" size={14} /></></button>
      </div>
      {why&&createPortal((
        <div className="mc-noteoverlay" onClick={()=>setWhy(false)}>
          <div className="mc-notebox" onClick={e=>e.stopPropagation()} style={{maxWidth:'480px',width:'94vw',maxHeight:'82vh',overflowY:'auto'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
              <div className="mc-notehd" style={{marginBottom:0}}>{a.company} — {"why they're a fit"}<MiniHelp topic={MINI_TOPICS.insight}/></div>
              <button className="mc-x" onClick={()=>setWhy(false)}>×</button>
            </div>
            {whyState==="loading"&&<div className="mc-whyloading">{"Working out the fit…"}</div>}
            {whyState==="done"&&whyAI&&<WhyBullets why={whyAI}/>}
            
            {whyState==="error"&&<div style={{color:'var(--spark2)',fontSize:12}}>{"Failed to load analysis."} <button className="mc-reveal" onClick={genWhy}><><Icon name="refresh" size={14} />{"Retry"}</></button></div>}
          </div>
        </div>
      ),document.body)}
    </div>
  );
}

/* ===== help-area editor with auto-classification ===== */
const TOPICS = DEMO_TOPICS;
const TOPIC_SYN=[
  [["fund","funding","raise","raising","investor","investors","round","seed","series","valuation","ir","deck","runway"],"Fundraising"],
  [["marketing","gtm","growth","ads","advertising","performance","brand","branding","acquisition","funnel","seo","demand"],"GTM & Marketing"],
  [["hire","hiring","recruit","recruiting","people","hr","org","team","culture","onboarding","comp"],"Hiring & Org"],
  [["sales","selling","b2b","partnership","bd","enterprise","contract","lead","outbound","pipeline","quota"],"B2B Sales"],
  [["global","overseas","export","international","abroad","localization","expansion","market entry","territory"],"Global Expansion"],
  [["product","pmf","mvp","roadmap","ux","retention","onboarding","discovery","positioning"],"Product & PMF"],
  [["regulation","regulatory","legal","compliance","certification","patent","licence","license","approval","clearance","gmp"],"Regulatory"],
  [["data","ai","ml","machine learning","analytics","model","models","llm","mlops","evaluation"],"Data & AI"],
];
function normalizeTopic(raw){
  const s=(raw||"").trim(); if(!s) return null;
  const low=s.toLowerCase();
  for(const t of TOPICS) if(t.toLowerCase()===low) return t;
  for(const [kws,t] of TOPIC_SYN){ if(kws.some(k=>low.includes(k))) return t; }
  return s;
}
function HelpEditor({value,onChange}){
  const [txt,setTxt]=useState("");
  const add=(raw)=>{ const n=normalizeTopic(raw); if(n&&!value.includes(n)) onChange([...value,n]); setTxt(""); };
  const remaining=TOPICS.filter(t=>!value.includes(t));
  return (
    <div className="mc-cell">
      <div className="lab">{"Help wanted"} <span style={{textTransform:'none',letterSpacing:0,color:'var(--faint)',fontWeight:400}}>{"· optional · auto-classified as you type"}</span><MiniHelp topic={MINI_TOPICS.helpWanted}/></div>
      <div className="mc-chips" style={{marginTop:7}}>
        {value.map(h=>(
          <span key={h} className="mc-chip removable">{h}<button onClick={()=>onChange(value.filter(x=>x!==h))} aria-label={"Remove"}>×</button></span>
        ))}
        <input className="mc-helpinput" value={txt} onChange={e=>setTxt(e.target.value)}
          placeholder={value.length?"Add more…":"e.g. Marketing, fundraising (Enter)"}
          onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();add(txt);}}}/>
      </div>
      {remaining.length>0&&(
        <div className="mc-suggest">
          {remaining.map(t=><button key={t} className="mc-sgchip" onClick={()=>add(t)}>+ {t}</button>)}
        </div>
      )}
    </div>
  );
}
function FormField({label,required,children}){
  return (
    <div className="mc-formfield">
      <div className="mc-formfield-lab">{label}{required&&<span className="req">*</span>}</div>
      {children}
    </div>
  );
}

function TeamDetailModal({applicant,onSave,onDelete,onClose,canEdit}){
  const [f,setF]=useState({
    company:applicant.company||"", ceo:applicant.ceo||"", email:applicant.email||"", phone:applicant.phone||"",
    sector:(applicant.sector||[]).join(", "),
    problem:applicant.problemLong||applicant.problemFull||applicant.problem||"",
    solution:applicant.solutionLong||applicant.solutionFull||applicant.solution||"",
    target:applicant.targetLong||applicant.targetFull||applicant.target||"",
    history:applicant.historyFull||applicant.history||"", helpWanted:applicant.helpWanted||[],
  });
  const [confirmDel,setConfirmDel]=useState(false);
  const set=(k,v)=>setF(s=>({...s,[k]:v}));
  const save=()=>{
    if(!f.company.trim()) return;
    const prob=f.problem.trim(), sol=f.solution.trim(), tar=f.target.trim(), his=f.history.trim();
    onSave({
      company:f.company.trim(), ceo:f.ceo.trim(), email:f.email.trim(), phone:f.phone.trim(),
      sector:f.sector.split(/[,·]/).map(s=>s.trim()).filter(Boolean),
      problem:prob, problemFull:prob, problemLong:"",
      solution:sol, solutionFull:sol, solutionLong:"",
      target:tar, targetFull:tar, targetLong:"",
      history:his, historyFull:his, helpWanted:f.helpWanted,
    });
  };
  return createPortal((
    <div className="mc-noteoverlay" onClick={onClose}>
      <div className="mc-notebox" onClick={e=>e.stopPropagation()} style={{maxWidth:'720px',width:'94vw',maxHeight:'88vh',overflowY:'auto'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
          <div className="mc-notehd" style={{marginBottom:0}}>{canEdit?"Edit team info":(applicant.nameEn||applicant.company)}</div>
        {!canEdit&&(applicant.foundedDate||applicant.traction)&&(
          <div style={{fontSize:12,color:'var(--muted)',marginTop:2,display:'flex',flexDirection:'column',gap:2}}>
            {applicant.foundedDate&&<span>{"Founded"}: {applicant.foundedDate}</span>}
            {applicant.traction&&<span style={{whiteSpace:'pre-line'}}>{applicant.traction}</span>}
          </div>
        )}
          <button className="mc-x" onClick={onClose}>×</button>
        </div>
        {canEdit&&<p style={{fontSize:12,color:'var(--muted)',marginTop:0,marginBottom:14}}>{"What you enter here also shows up on the Directory page, and is used as the basis for AI matching."}</p>}
        {!canEdit&&<p style={{fontSize:12,color:'var(--faint)',marginTop:0}}>{"Only the partner or the batch team can edit or delete."}</p>}
        <fieldset disabled={!canEdit} style={{border:0,padding:0,margin:0,display:'flex',flexDirection:'column',gap:14}}>
          <FormField label={"Company name"} required>
            <input className="mc-in" placeholder={"e.g. Northgate Signal"} value={f.company} onChange={e=>set("company",e.target.value)}/>
          </FormField>
          <div className="mc-in2">
            <FormField label={"CEO name"}>
              <input className="mc-in" value={f.ceo} onChange={e=>set("ceo",e.target.value)}/>
            </FormField>
            <FormField label={"CEO email"}>
              <input className="mc-in" value={f.email} onChange={e=>set("email",e.target.value)}/>
            </FormField>
          </div>
          <div className="mc-in2">
            <FormField label={"CEO phone number"}>
              <input className="mc-in" value={f.phone} onChange={e=>set("phone",e.target.value)}/>
            </FormField>
            <FormField label={"Industry"}>
              <input className="mc-in" value={f.sector} onChange={e=>set("sector",e.target.value)}/>
            </FormField>
          </div>
          <FormField label={"Problem being solved"}>
            <textarea className="mc-in" rows="4" value={f.problem} onChange={e=>set("problem",e.target.value)}/>
          </FormField>
          <FormField label={"Solution description"}>
            <textarea className="mc-in" rows="4" value={f.solution} onChange={e=>set("solution",e.target.value)}/>
          </FormField>
          <FormField label={"Target customer"}>
            <textarea className="mc-in" rows="3" value={f.target} onChange={e=>set("target",e.target.value)}/>
          </FormField>
          <FormField label={"Team history / background"}>
            <textarea className="mc-in" rows="4" value={f.history} onChange={e=>set("history",e.target.value)}/>
          </FormField>
          <FormField label={"Areas they want help with"}>
            <HelpEditor value={f.helpWanted} onChange={v=>set("helpWanted",v)}/>
          </FormField>
        </fieldset>
        {canEdit&&(
          <div style={{display:'flex',gap:8,marginTop:16,justifyContent:'space-between'}}>
            {!confirmDel ? (
              <button className="mc-btn sm danger" onClick={()=>setConfirmDel(true)}>{"Delete"}</button>
            ) : (
              <div style={{display:'flex',gap:8,alignItems:'center',fontSize:12}}>
                <span style={{color:'var(--spark2)'}}>{"Are you sure you want to delete?"}</span>
                <button className="mc-btn sm danger" onClick={onDelete}>{"Confirm delete"}</button>
                <button className="mc-btn sm" onClick={()=>setConfirmDel(false)}>{t("act.cancel")}</button>
              </div>
            )}
            <button className="mc-btn sm" style={{borderColor:'var(--spark)',color:'#fff',background:'var(--spark)'}}
              disabled={!f.company.trim()} onClick={save}>{t("act.save")}</button>
          </div>
        )}
      </div>
    </div>
  ), document.body);
}

function AddApplicant({onAdd,onClose}){
  const [f,setF]=useState({company:"",ceo:"",email:"",phone:"",sector:"",problem:"",solution:"",target:"",history:"",
    taxMajor:"",taxSub:"",taxTech:"",vertical:""});
  const [help,setHelp]=useState([]);
  const [drag,setDrag]=useState(false);
  const [fromFile,setFromFile]=useState(false);   // help-areas came from an uploaded application file
  const [uploadedText,setUploadedText]=useState("");  // full text of the uploaded file → feeds meaning-based matching
  const [submitting,setSubmitting]=useState(false);
  const set=(k,v)=>setF(s=>({...s,[k]:v}));
  const submit=async()=>{
    if(!f.company.trim()||submitting)return;
    setSubmitting(true);
    const stub={company:f.company.trim(),problem:f.problem.trim(),solution:f.solution.trim(),target:f.target.trim(),history:f.history.trim(),
      sector:f.sector.split(/[,·]/).map(x=>x.trim()).filter(Boolean)};
    const manualTax=f.taxMajor.trim()
      ? normalizeIndustryTax({ major:f.taxMajor.trim(),
          sub:f.taxSub.split(/[,/]/).map(x=>x.trim()).filter(Boolean),
          tech:f.taxTech.split(/[,/]/).map(x=>x.trim()).filter(Boolean) })
      : null;
    const [summary,auto]=await Promise.all([
      genCompleteSummary(stub),
      manualTax ? Promise.resolve(null) : classifyIndustryTax(stub),
    ]);
    onAdd({
      id:"cust-"+Date.now(),
      company:f.company.trim(), ceo:f.ceo.trim(), email:f.email.trim(), phone:f.phone.trim(),
      sector:f.sector.split(/[,·]/).map(s=>s.trim()).filter(Boolean),
      problem:f.problem.trim()||"(not entered)", solution:f.solution.trim()||"(not entered)",
      target:f.target.trim()||"(not entered)", history:f.history.trim()||"Added manually",
      helpWanted:help, custom:true,
      industryTax: manualTax || (auto&&auto.industryTax) || null,
      vertical: f.vertical.split(/[,;]/).map(x=>x.trim()).filter(Boolean).length
        ? f.vertical.split(/[,;]/).map(x=>x.trim()).filter(Boolean)
        : ((auto&&auto.vertical)||[]),
      ...(auto ? {customerType:auto.customerType, problemFn:auto.problemFn, stage:auto.stage} : {}),
      helpVerified: fromFile && help.length>0,   // only file-sourced help counts in matching
      uploadedText: uploadedText||"",
      ...deriveNameKoEn(f.company),
      ...(summary||{}),
    });
    setSubmitting(false);
  };
  const onDrop=async(e)=>{
    e.preventDefault(); setDrag(false);
    const file=e.dataTransfer.files&&e.dataTransfer.files[0];
    let txt=""; try{ txt=file? await file.text() : e.dataTransfer.getData("text"); }catch(_){}
    if(!txt)return;
    setFromFile(true);
    setUploadedText(txt);
    try{
      const j=JSON.parse(txt);
      setF(s=>({...s,
        company:j.company||s.company, ceo:j.ceo||s.ceo, email:j.email||s.email, phone:j.phone||s.phone,
        sector:Array.isArray(j.sector)?j.sector.join(", "):(j.sector||s.sector),
        problem:j.problem||s.problem, solution:j.solution||s.solution,
        target:j.target||s.target, history:j.history||s.history,
        taxMajor:(j.industryTax&&j.industryTax.major)||s.taxMajor,
        taxSub:((j.industryTax&&j.industryTax.sub)||[]).join(", ")||s.taxSub,
        taxTech:((j.industryTax&&j.industryTax.tech)||[]).join(", ")||s.taxTech,
        vertical:(Array.isArray(j.vertical)?j.vertical.join(", "):"")||s.vertical}));
      if(Array.isArray(j.helpWanted)) setHelp(j.helpWanted.map(normalizeTopic).filter(Boolean));
    }catch(_){ set("problem",(f.problem?f.problem+" ":"")+txt.slice(0,400)); }
  };
  return (
    <div className="mc-form" onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)} onDrop={onDrop}>
      <div className="mc-formhead">{"Add new applicant"}<button className="mc-x" onClick={onClose}>×</button></div>
      <div className="mc-bulksteps" style={{marginBottom:16}}>
        <div className="mc-bulkstep"><b>1</b><span>{"Please fill in the "}<span style={{color:'var(--spark2)'}}>{"fields marked with a red asterisk (*) (company name, CEO name, email, phone, industry)"}</span>{" — they're required."}</span></div>
        <div className="mc-bulkstep"><b>2</b><span>{"For the rest (problem, solution, target customer, team history, help wanted), fill in what you know — leave blank if unknown."}</span></div>
        <div className="mc-bulkstep"><b>3</b><span>{"Once filled in, click "}<b>{"\"Add applicant\""}</b>{"at the bottom to register right away. (If you have several teams, \"Add multiple at once\" is much faster.)"}</span></div>
      </div>
      <div className={"mc-drop"+(drag?" on":"")}>{"Drag an application JSON/text file to auto-fill — or enter it manually below"}<MiniHelp topic={MINI_TOPICS.dropFile}/></div>
      <input className="mc-in" placeholder={"Company name * (required)"} value={f.company} onChange={e=>set("company",e.target.value)}/>
      <div className="mc-in2">
        <input className="mc-in" placeholder={"CEO name * (required)"} value={f.ceo} onChange={e=>set("ceo",e.target.value)}/>
        <input className="mc-in" placeholder={"CEO email * (required)"} value={f.email} onChange={e=>set("email",e.target.value)}/>
      </div>
      <div className="mc-in2">
        <input className="mc-in" placeholder={"CEO phone number * (required)"} value={f.phone} onChange={e=>set("phone",e.target.value)}/>
        <input className="mc-in" placeholder={"Industry * (comma-separated: AI, SaaS)"} value={f.sector} onChange={e=>set("sector",e.target.value)}/>
      </div>
      <div className="mc-in2">
        <select className="mc-in" value={f.taxMajor} onChange={e=>set("taxMajor",e.target.value)}>
          <option value="">{"Industry category (leave blank to classify automatically)"}</option>
          {INDUSTRY_MAJORS.map(m=><option key={m} value={m}>{m}</option>)}
        </select>
        <input className="mc-in" list="mc-addsub-list" placeholder={"Sub-category (comma-separated)"}
          value={f.taxSub} onChange={e=>set("taxSub",e.target.value)}/>
        <datalist id="mc-addsub-list">{(INDUSTRY_TAX[f.taxMajor]||[]).map(x=><option key={x} value={x}/>)}</datalist>
      </div>
      <div className="mc-in2">
        <input className="mc-in" list="mc-addtech-list" placeholder={"Technology used (the means, not the industry)"}
          value={f.taxTech} onChange={e=>set("taxTech",e.target.value)}/>
        <datalist id="mc-addtech-list">{INDUSTRY_TECH.map(x=><option key={x} value={x}/>)}</datalist>
        <input className="mc-in" placeholder={"What they actually do (e.g. jewelry design automation)"}
          value={f.vertical} onChange={e=>set("vertical",e.target.value)}/>
      </div>
      <textarea className="mc-in" rows="2" placeholder={"Problem being solved"} value={f.problem} onChange={e=>set("problem",e.target.value)}/>
      <textarea className="mc-in" rows="2" placeholder={"Solution description"} value={f.solution} onChange={e=>set("solution",e.target.value)}/>
      <input className="mc-in" placeholder={"Target customer"} value={f.target} onChange={e=>set("target",e.target.value)}/>
      <input className="mc-in" placeholder={"Team history / background"} value={f.history} onChange={e=>set("history",e.target.value)}/>
      <HelpEditor value={help} onChange={setHelp}/>
      <div style={{display:'flex',gap:8,marginTop:12}}>
        <button className="mc-btn" style={{borderColor:'var(--spark)',color:'var(--spark)',background:'rgba(255,92,92,.08)'}} onClick={submit} disabled={!f.company.trim()||submitting}>{submitting?"Adding…(generating Summary)":"Add applicant"}</button>
        <button className="mc-btn" onClick={onClose}>{t("act.cancel")}</button>
      </div>
    </div>
  );
}

function TlBreadcrumb({parts,onJump}){
  return (
    <div className="mc-crumbs">
      {parts.map((p,i)=>(
        <span key={i}>
          {i>0&&<span className="mc-crumbs-sep">›</span>}
          {i===parts.length-1
            ? <span className="mc-crumbs-cur">{p.label}</span>
            : <button className="mc-crumbs-b" onClick={p.onClick}>{p.label}</button>}
        </span>
      ))}
    </div>
  );
}

function DivisionGrid({cohorts,onSelect,heading,sub,metaFn,allOption,allMeta,allLabel,extraCard,extraCards}){
  const extras=extraCards||(extraCard?[extraCard]:[]);
  const stats=DIVISIONS.map(d=>{
    const cs=cohorts.filter(c=>normDiv(c.division)===normDiv(d));
    const projectCount=cs.length, teamCount=cs.reduce((n,c)=>n+c.applicants.length,0);
    const empty=projectCount===0;
    return {division:d, projectCount, teamCount, empty,
      meta: metaFn ? metaFn(d,{projectCount,teamCount}) : (empty ? t("drill.divNoProject") : t("drill.projectTeamMeta").replace("{p}",projectCount).replace("{t}",teamCount))};
  });
  return (
    <div className="mc-drillpage">
      <h1 className="mc-drillhead">{heading}</h1>
      {sub&&<p className="mc-drillsub">{sub}</p>}
      <div className="mc-divgrid">
        {allOption&&(
          <button className="mc-divcard all" onClick={()=>onSelect(ALL_DIVISIONS)}>
            <div className="mc-divcard-name">{allLabel||t("drill.all")}</div>
            <div className="mc-divcard-meta">{allMeta||t("drill.allMeta")}</div>
          </button>
        )}
        {extras.map((ec,i)=>(
          <button key={"extra"+i} className="mc-divcard all" onClick={ec.onClick}>
            <div className="mc-divcard-name">{ec.label}</div>
            <div className="mc-divcard-meta">{ec.meta}</div>
          </button>
        ))}
        {stats.map(s=>(
          <button key={s.division} className={"mc-divcard"+(s.empty?" empty":"")} onClick={()=>onSelect(s.division)}>
            <div className="mc-divcard-name">{s.division}</div>
            <div className="mc-divcard-meta">{s.empty&&"＋ "}{s.meta}</div>
          </button>
        ))}
      </div>
    </div>
  );
}



function DivisionOnlyList({cohorts, alumni, tlDivision, cohortId, onPickDivision, onPortfolio, onSearchAll, onAll, allLabel}){
  return (
    <nav className="mc-divonly">
      {onSearchAll&&(
        <button className="mc-divonly-item" onClick={onSearchAll}>
          <span>{"Search entire pool"}</span>
        </button>
      )}
      {onAll&&(
        <button className={"mc-divonly-item"+(tlDivision===ALL_DIVISIONS?" on":"")} onClick={onAll}>
          <span>{allLabel||"All"}</span>
        </button>
      )}
      <button className={"mc-divonly-item"+((tlDivision===PORTFOLIO_LABEL||tlDivision===PORTFOLIO_DIVISION)?" on":"")} onClick={onPortfolio}>
        <span>{"Portfolio companies"}</span><span className="ct">{alumni.filter(a=>!a.isMentor).length}</span>
      </button>
      <div className="mc-divonly-sep"/>
      {DIVISIONS.map(d=>{
        const teamCount=cohorts.filter(c=>normDiv(c.division)===normDiv(d)).reduce((n,c)=>n+c.applicants.length,0);
        return (
          <button key={d} className={"mc-divonly-item"+(tlDivision===d?" on":"")} onClick={()=>onPickDivision(d)}>
            <span>{d}</span><span className="ct">{teamCount}</span>
          </button>
        );
      })}
      {(()=>{
        const known=new Set(DIVISIONS.map(normDiv));
        const orphans=cohorts.filter(c=>c.id!=='portfolio'&&c.id!=='mentor'&&!known.has(normDiv(c.division)));
        const teamCount=orphans.reduce((n,c)=>n+c.applicants.length,0);
        if(!orphans.length) return null;
        return (
          <button className={"mc-divonly-item"+(tlDivision===UNASSIGNED_DIVISION?" on":"")} onClick={()=>onPickDivision(UNASSIGNED_DIVISION)}>
            <span>{UNASSIGNED_DIVISION}</span><span className="ct">{teamCount}</span>
          </button>
        );
      })()}
    </nav>
  );
}

function ProjectSubSidebar({cohorts, tlDivision, cohortId, onPick, canAdd, onNewProject}){
  const [q,setQ]=useState("");
  useEffect(()=>{ setQ(""); },[tlDivision]);
  const qn=q.trim().toLowerCase();
  const known=new Set(DIVISIONS.map(normDiv));
  const inDivision=(c)=> tlDivision===UNASSIGNED_DIVISION
    ? (c.id!=='portfolio'&&c.id!=='mentor'&&!known.has(normDiv(c.division)))
    : normDiv(c.division)===normDiv(tlDivision);
  const projects=sortCohorts(cohorts.filter(inDivision))
    .filter(c=>!qn || (c.project||c.name||"").toLowerCase().includes(qn));
  return (
    <aside className="mc-subsidebar">
      <div className="mc-subsidebar-hd">{tlDivision}</div>
      <div className="mc-teamnav-search">
        <span></span>
        <input value={q} onChange={e=>setQ(e.target.value)} placeholder={"Search projects"}/>
        {q&&<button onClick={()=>setQ("")}>×</button>}
      </div>
      <div className="mc-subsidebar-list">
        {projects.map(c=>(
          <button key={c.id} className={"mc-subsidebar-item"+(cohortId===c.id?" on":"")} onClick={()=>onPick(c.id)}>
            <span>{c.project||c.name}</span><span className="ct">{c.applicants.length}</span>
          </button>
        ))}
        {!projects.length&&<div className="mc-teamnav-empty">{"No projects"}</div>}
        {canAdd&&!qn&&(
          <button className="mc-teamnav-add" onClick={onNewProject}>{"＋ New project"}</button>
        )}
      </div>
    </aside>
  );
}

function FinalistsImport({ existing, onApply }) {
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState("");
  const [result,setResult]=useState(null);      // {finalists, stats, problems}
  const [dragOver,setDragOver]=useState(false);
  const [fileNames,setFileNames]=useState([]);
  const [removeMissing,setRemoveMissing]=useState(false);
  const [backedUp,setBackedUp]=useState(false);

  const handleFiles=async(fileList)=>{
    const files=Array.from(fileList||[]).filter(Boolean);
    if(!files.length) return;
    setBusy(true); setErr(""); setResult(null); setFileNames(files.map(f=>f.name));
    try{
      const srcs=await readSources(XLSX, files);
      const out=extractFinalists(XLSX, srcs);
      if(!out.finalists.length){ setErr(out.problems.join("\n")||"No teams to read."); }
      else setResult(out);
    }catch(e){ setErr(String(e&&e.message||e)); }
    finally{ setBusy(false); }
  };

  const plan=useMemo(()=>result?buildFinalistPlan(result.finalists, existing):null,[result,existing]);

  const downloadMissing=()=>{
    if(!plan||!plan.missing.length) return;
    const cols=["company","ceo","email","phone","oneliner","website","interviewGrade",
      "problem","solution","target","history","traction","interviewSummary","interviewNotable","uploadedText"];
    const esc=(v)=>{ const t=Array.isArray(v)?v.join(" / "):String(v??""); return /[",\n]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t; };
    const csv="\uFEFF"+[cols.join(","), ...plan.missing.map(a=>cols.map(c=>esc(a[c])).join(","))].join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");
    a.href=url; a.download="removed_teams_backup.csv"; a.style.display="none";
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    setBackedUp(true);
  };

  const apply=()=>{
    if(!plan) return;
    onApply(plan, removeMissing);
    setResult(null); setFileNames([]); setRemoveMissing(false); setBackedUp(false);
  };

  return (
    <div className="mc-form">
      <div className="mc-formhead">{"Import finalists sheet"}</div>
      <div className="mc-bulksteps" style={{marginBottom:16}}>
        <div className="mc-bulkstep"><b>1</b><span>{<>Upload the <b>application CSV</b> (review status, solution description, target market and customer problem, …). At ~10k characters per team it is the <b>richest source</b> - problem, solution, target, history, and traction come from here.</>}</span></div>
        <div className="mc-bulkstep"><b>2</b><span>{<>Also upload the <b>final roster</b> (classification, team, one-liner, website) and the <b>interview evaluation sheet</b> (grade, summary, notes) to fill in the confirmed names, classifications, and grades.</>}</span></div>
        <div className="mc-bulkstep"><b>3</b><span>{<>You can select all three <b>at once</b>; they are identified by columns, regardless of order or filename. The evaluation sheet includes rejected teams but <b>only finalists</b> are imported, and the three sources are joined <b>by email</b>.</>}</span></div>
      </div>

      <label className={"mc-bulkdrop"+(dragOver?" over":"")} style={{cursor:busy?'default':'pointer'}}
        onDragOver={e=>{e.preventDefault(); if(!busy) setDragOver(true);}}
        onDragLeave={()=>setDragOver(false)}
        onDrop={e=>{e.preventDefault(); setDragOver(false); if(!busy) handleFiles(e.dataTransfer.files);}}>
        <input type="file" accept=".xlsx,.xls,.csv" multiple style={{display:'none'}} disabled={busy}
          onChange={e=>{handleFiles(e.target.files); e.target.value="";}}/>
        {busy
          ? <><div className="mc-bulkdrop-title">{"Reading…"}</div>
              <div className="mc-bulkdrop-sub">{fileNames.join(" · ")}</div></>
          : <><div className="mc-bulkdrop-title">{"Drop the Excel files here, or click to choose"}</div>
              <div className="mc-bulkdrop-sub">{"You can select all three at once (.xlsx, .csv)"}</div></>}
      </label>

      {err&&<div className="mc-inlineerr" style={{whiteSpace:'pre-line',marginTop:12}}>{err}</div>}

      {result&&plan&&(
        <div style={{marginTop:18}}>
          <div className="mc-mailstatline">
            <div className="stat"><b>{result.stats.total}</b><span>{'finalists on roster'}</span></div>
            <div className="stat"><b>{result.stats.withApp}</b><span>{'applications linked'}</span></div>
            <div className="stat"><b>{result.stats.withInterview}</b><span>{'interviews linked'}</span></div>
            <div className="stat"><b>{result.stats.avgTextLen.toLocaleString()}</b><span>{'avg chars per team'}</span></div>
            <div className="stat"><b>{plan.newN}</b><span>{'to add'}</span></div>
            <div className="stat"><b>{plan.updN}</b><span>{'to update'}</span></div>
          </div>
          {!result.stats.hasApplication&&(
            <div className="mc-inlineerr" style={{marginTop:12}}>
              {"No application CSV was found, so problem, solution, target, and history will be nearly empty - the information matching relies on most. Please include that file."}
            </div>
          )}
          {!result.stats.hasInterviewSheet&&(
            <div className="mc-inlineerr" style={{marginTop:12}}>
              {"No interview evaluation sheet was found, so grade, interview summary, and notes will be empty."}
            </div>
          )}
          {result.problems.length>0&&(
            <details style={{marginTop:12,fontSize:12,color:'var(--muted)'}}>
              <summary style={{cursor:'pointer'}}>{`Show ${result.problems.length} teams with no interview data`}</summary>
              <div style={{marginTop:6,lineHeight:1.8}}>{result.problems.map((p,i)=><div key={i}>· {p}</div>)}</div>
            </details>
          )}
          {plan.missing.length>0&&(
            <div style={{marginTop:14,padding:'12px 14px',borderRadius:10,background:'var(--amber-soft)',fontSize:12.5,lineHeight:1.7,color:'var(--tx)'}}>
              {<><b>{plan.missing.length}</b> teams currently in this project are not on the roster: {plan.missing.slice(0,8).map(a=>a.company).join(', ')}{plan.missing.length>8?' …':''}</>}
              <div style={{marginTop:8}}>
                <button className="mc-btn" onClick={downloadMissing}>
                  {backedUp?"Backup downloaded ✓":`Back up these ${plan.missing.length} as CSV`}
                </button>
              </div>
              <label style={{display:'flex',alignItems:'center',gap:6,marginTop:8,cursor:backedUp?'pointer':'not-allowed',fontWeight:600,opacity:backedUp?1:.55}}>
                <input type="checkbox" checked={removeMissing} disabled={!backedUp}
                  onChange={e=>setRemoveMissing(e.target.checked)}/>
                {"Remove these teams from the project (cannot be undone)"}
              </label>
              {!backedUp&&<div style={{marginTop:4,fontSize:11.5,color:'var(--faint)'}}>
                {"Removal cannot be undone — download the backup first to enable this."}
              </div>}
            </div>
          )}
          <div style={{marginTop:16,maxHeight:340,overflowY:'auto',border:'1px solid var(--line)',borderRadius:10}}>
            {plan.incoming.slice(0,80).map(({f,prev})=>(
              <div key={f.id} style={{padding:'10px 13px',borderBottom:'1px solid var(--line)'}}>
                <div style={{fontSize:13,fontWeight:700}}>
                  {f.company}
                  {f.interviewGrade&&<span className="mc-webtag" style={{marginLeft:6}}>Grade {f.interviewGrade}</span>}
                  <span className="mc-tag neutral" style={{marginLeft:6}}>{prev?"update":"new"}</span>
                </div>
                <div style={{fontSize:11.5,color:'var(--faint)',marginTop:2}}>
                  {[f.ceo,f.email,f.productType.join(' · '),f.sector.join(' / ')].filter(Boolean).join(' · ')}
                  {' · '}{`${f.uploadedText.length.toLocaleString()} chars`}
                  {' · '}<span style={{color:f.sourceOf.includes('application')?'var(--green)':'var(--amber)'}}>{f.sourceOf}</span>
                </div>
                {f.oneliner&&<div style={{fontSize:12,color:'var(--muted)',marginTop:3,lineHeight:1.6}}>{f.oneliner}</div>}
              </div>
            ))}
            {plan.incoming.length>80&&<div style={{padding:'8px 13px',fontSize:11.5,color:'var(--faint)'}}>{`… check the remaining ${plan.incoming.length-80} in the list after applying`}</div>}
          </div>
          <div className="mc-formactions" style={{marginTop:14}}>
            <button className="mc-btn primary" onClick={apply}>
              {`Add ${plan.newN} · update ${plan.updN}`}
            </button>
            <button className="mc-btn" onClick={()=>{setResult(null);setFileNames([]);}}>{"Cancel"}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function BulkAddApplicants({ onAddMany, onClose, existingCompanies, division, project, cohortId, uploaderEmail, uploaderName }) {
  const [, setText] = useState("");
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState("");
  const [parsed, setParsed] = useState(null);     // [{company,ceo,sector,problem,solution,target,history,helpWanted,_include}]
  const [dupReviewed, setDupReviewed] = useState(false);
  const [adding, setAdding] = useState(false);
  const existingSet = useMemo(()=>new Set((existingCompanies||[]).map(c=>String(c||"").trim().toLowerCase()).filter(Boolean)),[existingCompanies]);
  const isDup = (name)=>existingSet.has(String(name||"").trim().toLowerCase());

  const [tplBusy, setTplBusy] = useState(false);
  // The original served a prepared spreadsheet from the CDN. Building it here
  // instead keeps the demo self-contained and guarantees the template columns
  // always match the parser's aliases, which is what actually caused support
  // requests when the two were maintained separately.
  const downloadTemplate = () => {
    setTplBusy(true);
    try {
      const headers = ["Company", "Founder", "Email", "Phone", "Sector", "Problem", "Solution", "Target", "History", "Help wanted"];
      const example = [
        "Arden Supply",
        "Maya Okafor",
        "maya@ardensupply.example.test",
        "+1 555 0134",
        "AI, Commerce",
        "Sellers forecast stock by hand and run out of best sellers",
        "SaaS that recommends when to reorder",
        "Sellers doing $30k+ per month",
        "5 years as a marketplace category lead",
        "Fundraising, GTM & Marketing",
      ];
      const ws = XLSX.utils.aoa_to_sheet([headers, example]);
      ws["!cols"] = headers.map((h, i) => ({ wch: Math.max(14, Math.min(46, String(example[i] || h).length + 2)) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Teams");
      XLSX.writeFile(wb, "team-import-template.xlsx");
    } catch {
      toast("Could not build the template file. Please try again.", "error");
    }
    setTplBusy(false);
  };

  const [fileErr, setFileErr] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState("");
  const handleFile = async (file) => {
    if (!file) return;
    setFileErr(""); setFileName(file.name);
    try {
      const ext = (file.name.split(".").pop() || "").toLowerCase();
      let asText;
      if (ext === "csv" || ext === "tsv" || ext === "txt") {
        asText = await file.text();
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const guideNames = new Set(["readme", "guide", "instructions", "how to use", "notes"]);
        asText = wb.SheetNames.filter(name=>!guideNames.has(name.trim().toLowerCase())&&!guideNames.has(name.trim())).map((name) => {
          const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: "" });
          return rows.map((row) => row.join("\t")).join("\n");
        }).join("\n\n");
      }
      if (!asText.trim()) { setFileErr("There is no content to read in this file."); return; }
      setText(asText);
      parseText(asText);
      if (SUPA.storageReady) {
        SUPA.uploadOriginalFile(file, { division, project, cohortId, uploadedBy: uploaderEmail, uploadedByName: uploaderName })
          .catch(e => { console.error("[file archive failed]", e?.status, e?.message, e); setFileErr(prev => (prev ? prev + " " : "") + `(Note: the original file could not be kept — ${e?.message || e}. The teams were still added.)`); });
      }
    } catch (e) {
      console.error("[file read failed]", e);
      setFileErr("Could not read the file. Please check that it's a CSV or Excel (.xlsx) file.");
    }
  };

  const parseText = async (t) => {
    if (!t.trim() || parsing) return;
    setParsing(true); setError(""); setParsed(null); setDupReviewed(false);
    try {
      const d = parseBulkText(t);
      const items = (d.items || []).filter(x => x && x.company && x.company.trim());
      if (!items.length) throw new Error("No company information was found. Please check that the file includes company names.");
      const seenInBatch = new Set();
      const withBatchDup = items.map(x => {
        const key = String(x.company || "").trim().toLowerCase();
        const dupInBatch = key && seenInBatch.has(key);
        if (key) seenInBatch.add(key);
        return { ...x, _dupInBatch: dupInBatch };
      });
      setParsed(withBatchDup.map(x => ({ ...x, _include: !(x.missingRequired&&x.missingRequired.length) && !isDup(x.company) && !x._dupInBatch })));
    } catch (e) {
      setError(String(e.message || e));
    } finally {
      setParsing(false);
    }
  };

  const toggle = (i) => setParsed(list => list.map((x, j) => j === i ? { ...x, _include: !x._include } : x));

  const confirmingRef = useRef(false);
  const confirm = async () => {
    if (confirmingRef.current) return;
    const chosen = (parsed || []).filter(x => x._include);
    if (!chosen.length) return;
    confirmingRef.current = true;
    setAdding(true);
    const base = chosen.map((x, i) => ({
      id: "cust-" + Date.now() + "-" + i,
      ...deriveNameKoEn(x.company),
      company: String(x.company || "").trim(),
      ceo: String(x.ceo || "").trim(),
      email: String(x.email || "").trim(),
      phone: String(x.phone || "").trim(),
      sector: Array.isArray(x.sector) ? x.sector.filter(Boolean) : String(x.sector || "").split(/[,·]/).map(s => s.trim()).filter(Boolean),
      problem: String(x.problem || "").trim() || "(not provided)",
      solution: String(x.solution || "").trim() || "(not provided)",
      target: String(x.target || "").trim() || "(not provided)",
      history: String(x.history || "").trim() || "Added in bulk",
      helpWanted: (Array.isArray(x.helpWanted) ? x.helpWanted : []).map(normalizeTopic).filter(Boolean),
      custom: true,
      helpVerified: Array.isArray(x.helpWanted) && x.helpWanted.length > 0,
      uploadedText: "",
      industryTax: normalizeIndustryTax(x.industryTax),
      vertical: Array.isArray(x.vertical) ? x.vertical.filter(Boolean) : [],
      customerType: x.customerType || null,
      problemFn: x.problemFn || null,
      stage: x.stage || null,
    }));
    const [summaries, taxes] = await Promise.all([
      Promise.all(base.map(a => genCompleteSummary(a))),
      Promise.all(base.map(a => a.industryTax ? Promise.resolve(null) : classifyIndustryTax(a))),
    ]);
    const list = base.map((a, i) => {
      const tx = taxes[i];
      return { ...a, ...(summaries[i] || {}),
        ...(tx ? { industryTax:tx.industryTax,
                   vertical:(a.vertical&&a.vertical.length)?a.vertical:tx.vertical,
                   customerType:a.customerType||tx.customerType,
                   problemFn:a.problemFn||tx.problemFn,
                   stage:a.stage||tx.stage } : {}) };
    });
    onAddMany(list);
  };

  const includedCount = (parsed || []).filter(x => x._include).length;

  return (
    <div className="mc-form">
      <div className="mc-formhead">{"Add multiple at once"}<button className="mc-x" onClick={onClose}>×</button></div>

      {!parsed && (
        <>
          <div className="mc-bulksteps">
            <div className="mc-bulkstep"><b>1</b><span>{"Click "}<b>{"\"Download this template\""}</b>{"below to get the template file."}</span></div>
            <div className="mc-bulkstep"><b>2</b><span>{"Fill in the team information in the template. "}<span style={{color:'var(--spark2)'}}>{"The red columns (company name, CEO, email, phone, industry)"}</span>{"are required — the rest can be left blank if unknown."}</span></div>
            <div className="mc-bulkstep"><b>3</b><span>{"Once filled in, "}<b>{"take the Excel file as-is"}</b>{" and "}<b>{"drag it or click to attach it"}</b>{"in the gray box below. (No need to convert it to CSV.)"}</span></div>
            <div className="mc-bulkstep"><b>4</b><span>{"Once uploaded, the file is split into individual teams. Review the recognised list, and if it looks right, click "}<b>{"\"Add\""}</b>{"to finish."}</span></div>
          </div>

          <div style={{marginBottom:24}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8,marginBottom:10}}>
              <div style={{fontWeight:700,color:'var(--tx)',fontSize:16}}>{"This is the most accurate way to fill it in (recommended format) — "}<span style={{color:'var(--spark2)',fontWeight:700}}>{"the red columns"}</span>{"are required, the rest can be left blank if unknown"}</div>
              <button onClick={downloadTemplate} disabled={tplBusy} className="mc-btn sm" style={{borderColor:'var(--c-green)',color:'var(--green)',background:'var(--green-soft)'}}>{tplBusy?"Downloading…":"Download this template"}</button>
            </div>
            <div style={{border:'1px solid var(--line)',borderRadius:12}}>
              <table style={{borderCollapse:'collapse',fontSize:14,width:'100%',tableLayout:'fixed'}}>
                <colgroup>
                  {[8.5,8,11,10,8.5,14,14,10,8.5,14].map((w,i)=><col key={i} style={{width:w+'%'}}/>)}
                </colgroup>
                <thead>
                  <tr>
                    {[["Company name",1],["CEO name",1],["CEO email",1],["CEO phone",1],["Industry",1],["Problem being solved",0],["Solution description",0],["Target customer",0],["Team history/background",0],["Help wanted",0]].map(([h,req])=>(
                      <th key={h} style={{background:req?'var(--c-red)':'var(--c-blue)',color:'#fff',padding:'12px 8px',textAlign:'left',fontWeight:700,wordBreak:'keep-all',borderRight:'1px solid rgba(255,255,255,.25)'}}>{h}{req?" *":""}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr style={{color:'var(--faint)',fontStyle:'italic'}}>
                    {["Arden Supply","Maya Okafor","maya@ardensupply.example.test","+1 555 0134","AI, Commerce","Sellers forecast stock by hand and run out of best sellers","SaaS that recommends when to reorder","Sellers doing $30k+ per month","5 years as a marketplace category lead","Fundraising, GTM & Marketing"].map((v,i)=>(
                      <td key={i} style={{padding:'12px 8px',borderTop:'1px solid var(--line)',borderRight:'1px solid var(--line)',wordBreak:'break-word'}}>{v}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <div style={{fontSize:13,color:'var(--faint)',marginTop:8}}>{"For fields with multiple values, like industry or help wanted, separate them with commas. The AI can still recognize freely written data that doesn't follow this format, but using this template guarantees required fields won't be missed."}</div>
          </div>

          <label className={"mc-bulkdrop"+(dragOver?" over":"")} style={{cursor: parsing?'default':'pointer'}}
            onDragOver={e=>{e.preventDefault(); if(!parsing) setDragOver(true);}}
            onDragLeave={()=>setDragOver(false)}
            onDrop={e=>{e.preventDefault(); setDragOver(false); if(!parsing) handleFile(e.dataTransfer.files?.[0]);}}>
            <input type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" style={{display:'none'}} disabled={parsing}
              onChange={e=>{handleFile(e.target.files?.[0]); e.target.value="";}}/>
            {parsing ? (
              <>
                <div className="mc-bulkdrop-icon"></div>
                <div className="mc-bulkdrop-title">{"Recognizing…"}</div>
                <div className="mc-bulkdrop-sub">{`Reading company information from ${fileName}, please wait…`}</div>
              </>
            ) : (
              <>
                <div className="mc-bulkdrop-icon"></div>
                <div className="mc-bulkdrop-title">{"Drag and drop your completed Excel sheet here"}</div>
                <div className="mc-bulkdrop-sub">{"Or click to choose a file. It is split into individual teams automatically."}</div>
              </>
            )}
          </label>
          {fileErr && <p style={{ color: "var(--spark2)", fontSize: 13, marginTop: 8 }}>{fileErr}</p>}
          {error && <p style={{ color: "var(--spark2)", fontSize: 13, marginTop: 8 }}>{error}</p>}

          <div style={{ display: "flex", gap: 8, marginTop: 20 }}>
            <button className="mc-btn" onClick={onClose}>{t("act.cancel")}</button>
          </div>
        </>
      )}

      {parsed && !dupReviewed && parsed.some(x=>isDup(x.company)||x._dupInBatch) && (
        <>
          <div className="mc-formhead" style={{fontSize:15}}>{"There are duplicate applicants"}</div>
          <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.6, marginTop: 0 }}>
            {"The companies below were not automatically excluded — "}<b>{"they're already in this project, or their name appeared more than once in the file you uploaded."}</b> {"Please review and choose whether to add them anyway. (Unchecked by default.)"}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 360, overflowY: "auto" }}>
            {parsed.map((x, i) => (isDup(x.company)||x._dupInBatch) && (
              <label key={i} style={{
                display: "flex", gap: 10, alignItems: "flex-start", padding: "9px 11px",
                border: "1px solid rgba(255,92,92,.3)", borderRadius: 9, cursor: "pointer",
                background: x._include ? "rgba(255,92,92,.05)" : "var(--panel)", opacity: x._include ? 1 : .6,
              }}>
                <input type="checkbox" checked={x._include} onChange={() => toggle(i)} style={{ marginTop: 3 }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{x.company || "(No company name)"}{x.ceo ? ` · ${x.ceo}` : ""}
                    {isDup(x.company)&&<span className="mc-tag danger" style={{marginLeft:6}}>{"Already in this project"}</span>}
                    {x._dupInBatch&&<span className="mc-tag danger" style={{marginLeft:6}}>{"Duplicate within this file"}</span>}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 2 }}>
                    {(Array.isArray(x.sector) ? x.sector.join(", ") : x.sector) || "Industry unknown"}
                    {(x.email||x.phone) && <span> · {x.email||"No email"}{x.phone?` · ${x.phone}`:""}</span>}
                  </div>
                  <div style={{ fontSize: 11.5, marginTop: 3 }}>
                    {x.industryTax&&x.industryTax.major ? (
                      <>
                        <span className="mc-chip sec" style={{fontSize:11,padding:'1px 7px'}}>{x.industryTax.major}</span>
                        {(x.industryTax.sub||[]).map(sb=><span key={sb} className="mc-chip sec" style={{fontSize:11,padding:'1px 7px',marginLeft:4}}>{sb}</span>)}
                        {(x.industryTax.tech||[]).map(tc=><span key={tc} className="mc-chip tech" style={{fontSize:11,padding:'1px 7px',marginLeft:4}}>{tc}</span>)}
                      </>
                    ) : <span style={{color:'var(--faint)'}}>{"No industry category — it will be classified after adding"}</span>}
                  </div>
                </div>
              </label>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button className="mc-btn" style={{ borderColor: "var(--spark)", color: "#fff", background: "var(--spark)" }} onClick={()=>setDupReviewed(true)}>
              {"Reviewed, continue →"}
            </button>
            <button className="mc-btn" onClick={onClose}>{t("act.cancel")}</button>
          </div>
        </>
      )}

      {parsed && (dupReviewed || !parsed.some(x=>isDup(x.company)||x._dupInBatch)) && (
        <>
          <p style={{ fontSize: 12.5, color: "var(--muted)", lineHeight: 1.6, marginTop: 0 }}>
            <b>{`${parsed.length} teams`}</b>{"were recognized. Uncheck any incorrectly recognized items to exclude them."}
            {(parsed.some(x=>isDup(x.company))||parsed.some(x=>x._dupInBatch))&&<> <span style={{color:'var(--spark2)',fontWeight:600}}>{"The 'duplicate' label"}</span>{"means the company already exists in this division (Duplicate (existing)) or appeared more than once in this file (Duplicate (in this file)) — you can still add it."}</>}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 360, overflowY: "auto" }}>
            {parsed.map((x, i) => (
              <label key={i} style={{
                display: "flex", gap: 10, alignItems: "flex-start", padding: "9px 11px",
                border: "1px solid var(--line)", borderRadius: 9, cursor: "pointer",
                background: x._include ? "#fff" : "var(--panel)", opacity: x._include ? 1 : .55,
              }}>
                <input type="checkbox" checked={x._include} onChange={() => toggle(i)} style={{ marginTop: 3 }} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{x.company || "(No company name)"}{x.ceo ? ` · ${x.ceo}` : ""}
                    {isDup(x.company)&&<span className="mc-tag danger" style={{marginLeft:6}}>{"Duplicate (existing)"}</span>}
                    {x._dupInBatch&&<span className="mc-tag danger" style={{marginLeft:6}}>{"Duplicate (in this file)"}</span>}
                    {x.missingRequired&&x.missingRequired.length>0&&<span className="mc-tag warn" style={{marginLeft:6}}>{"Missing required"}: {x.missingRequired.join(", ")}</span>}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--faint)", marginTop: 2 }}>
                    {(Array.isArray(x.sector) ? x.sector.join(", ") : x.sector) || "Industry unknown"}
                    {(x.email||x.phone) && <span> · {x.email||"No email"}{x.phone?` · ${x.phone}`:""}</span>}
                  </div>
                  {x.problem && <div style={{ fontSize: 12, color: "var(--tx)", marginTop: 4, lineHeight: 1.5 }}>{String(x.problem).slice(0, 120)}</div>}
                </div>
              </label>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            <button className="mc-btn" style={{ borderColor: "var(--green)", color: "var(--green)", background: "var(--green-soft)" }}
              disabled={!includedCount || adding} onClick={confirm}>
              {adding ? "Adding…" : `Add these ${includedCount} teams`}
            </button>
            <button className="mc-btn" onClick={() => setParsed(null)}>{"Paste again"}</button>
            <button className="mc-btn" onClick={onClose}>{t("act.cancel")}</button>
          </div>
        </>
      )}
    </div>
  );
}


const ONBOARD_STEPS = {
  home: [
    { icon:"", title:"This is the Home screen", text:"A dashboard that shows registration status and what needs attention right now, all at a glance. Use the left sidebar menu to move between screens, and click the cards below to jump straight into the related screen." },
    { icon:"", title:"START MATCHING", text:"Takes you to the Matching screen. Pick Division → Project → Team step by step to start matching. (If you just want to browse mentors and applicants without matching, use the DIRECTORY menu in the left sidebar instead.)" },
    { icon:"", title:"Tasks for the team", text:"Flags cases that need coordination, delayed mentor replies, overdue time confirmations, or missing meeting notes — along with the responsible person and exactly how many days it's been. Click an item to jump straight to that request in MEETINGS." },
    { icon:"", title:"The four status cards", text:"Matches in progress, completed matches, upcoming meetings, and registrations by division. Click any card to jump to the related screen in MEETINGS or TEAM LIST." },
  ],
  teamlist: [
    { icon:"", title:"This is the Team List screen", text:"Register and manage teams by drilling down: Division → Project → Team." },
    { icon:"", title:"Click a division", text:"Click a division in the left sidebar to open that division's list of projects alongside it." },
    { icon:"", title:"Create or open a project", text:"In that project list, use \"+ Add new project\" to create one (any signed-in team member can), or click an existing project to open it." },
    { icon:"", title:"Add or edit teams", text:"Use \"+ Add new team\" → \"Add multiple at once\" to bulk-register teams from an Excel file, or click an existing team to edit its details." },
  ],
  matching: [
    { icon:"", title:"This is the Matching screen", text:"Like TEAM LIST, first choose Division → Project, then match that project's teams with mentors." },
    { icon:"", title:"Click Division → Project", text:"Pick a division, then click into a project, to reach the screen with the team list and matching results." },
    { icon:"", title:"Click a team", text:"Click a team in the left list to see the top 10 best-fit mentors on the right. Each card shows investment status (Active/Write-off) and an experience badge under the name, with \"Insights / Score details\" tabs to see the fit reasoning and per-dimension scores separately. Use the \"recent N batches only\" option to exclude older cohorts from the candidates." },
    { icon:"", title:"Choose which criteria to weigh", text:"Only the checked items among Industry / Solution / Problem / Target / Experience count toward the final score. The AI always scores all five; only the checked ones enter the average — so changing the checkboxes re-ranks instantly without another AI call." },
    { icon:"", title:"Ranked results", text:"There is no pre-filtering step: everything that clears the hard filters (investment status, batch, exclusions) gets scored, because a bad shortlist hides good candidates. Each result carries a reason, a caveat and a per-axis breakdown." },
    { icon:"", title:"The REQUEST MATCH button", text:"Clicking it doesn't send an email right away. Check or enter the mentor/mentee emails and the PIC (person to contact if something goes wrong) in the popup, then click \"Send request to mentor\" to actually send it." },
  ],
  scheduling: [
    { icon:"", title:"This is the Meetings screen", text:"Shows the whole process of the mentor and mentee agreeing on a meeting time after the match request email goes out. Like TEAM LIST and MATCHING, this screen also starts with picking a division." },
    { icon:"", title:"How status flows", text:"It moves through Requested → Time proposed → Matched → Done. When the mentor or mentee proposes or confirms a time, they type in the actual attendee names themselves (the PIC doesn't pre-set them). If scheduling drags on past 2 days, it's flagged \"Stuck\" and a reminder email goes to the PIC." },
    { icon:"", title:"After a match is confirmed", text:"You can cancel the meeting or reschedule it, and write meeting notes on the request once it has happened. transcript. Required and optional PIC emails are always shown on screen so you can reach someone right away if an issue comes up." },
  ],
  directory: [
    { icon:"", title:"This is the Directory screen", text:"Search, view, and edit the lists of portfolio companies (mentors) and applicants (mentees)." },
    { icon:"", title:"Opening an entry", text:"Shows details like problem/solution/target/track record, that company's matching and meeting-note history, and investment status such as Active/Write-off." },
    { icon:"", title:"What the colored dots mean", text:"Green (verified data) and blue (collected from the web) show you where that piece of data came from." },
    { icon:"", title:"Opens from other screens too", text:"Whenever you need to check a company's info from MATCHING or the mail inbox, DIRECTORY opens as an overlay. Click \"← Back\" when you're done to return to where you were." },
  ],
  mail: [
    { icon:"", title:"This is the Mail inbox", text:"Collects the emails the console sends automatically. No human writes these — the system sends them using preset templates whenever something happens, like a match, a time proposal, a confirmation, or a cancellation." },
    { icon:"", title:"Mentor / mentee / PIC tabs", text:"Pick a recipient role from the underline tabs up top to see just that role's emails. Below the search box you'll also find a quick link to Google and a smart search box with frequently asked questions." },
    { icon:"", title:"Show only failed sends", text:"Turn on the \"Failed only\" toggle up top to filter down to emails that didn't send successfully. The stat cards also show total/sent/failed counts at a glance." },
    { icon:"", title:"Clicking an email", text:"Shows the exact original email that was sent, on the right — not a re-creation, but the actual content as of when it was sent." },
    { icon:"", title:"View the related meeting request", text:"This button below the email detail takes you straight to the connected request in MEETINGS. Click \"Back\" when you're done to return to the inbox." },
  ],
  admin: [
    { icon:"", title:"This is the Admin screen", text:"Backups, the activity log and the editable email copy live here. In the internal product this screen was restricted to named admins; the demo leaves it open because it only manages demo state." },
    { icon:"", title:"Backup and restore", text:"Every time cohort or applicant data is saved, the previous state is automatically kept. If something goes wrong, you can pick a point in time and roll back to it." },
    { icon:"", title:"Uploaded files and team usage", text:"Re-download the original Excel files uploaded via \"Add multiple at once\", and see how much each team member has used features like search and match requests." },
    { icon:"", title:"Manage email copy", text:"Edit the subject and body of any notification without touching any code. {{tags like this}} get auto-filled with real values when sending — don't delete them." },
  ],
};

function stripMd(s) {
  return String(s || "")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/`{1,3}([^`]*)`{1,3}/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "· ")
    .replace(/^\s*\d+\.\s+/gm, "");
}

const HelpPanelCtx = createContext(() => {});


function HelpSidePanel({ topic, onClose }) {
  const title = resolveI18nField(topic.title);
  const body = resolveI18nField(topic.description) || resolveI18nField(topic.text) || "";
  const paragraphs = String(body).split(/\n\s*\n/).filter((x) => x.trim());

  return (
    <aside className="mc-sidehelp">
      <div className="mc-sidehd">
        <span>{title}</span>
        <button className="mc-helpx" onClick={onClose} aria-label="Close help">✕</button>
      </div>
      <div className="mc-sidebody">
        {paragraphs.length ? (
          paragraphs.map((p, i) => (
            <div key={i} className="mc-helpmsg ai">
              {stripMd(p)}
            </div>
          ))
        ) : (
          <div className="mc-helpmsg ai">No explanation has been written for this yet.</div>
        )}
        <div className="mc-helpmsg ai" style={{ opacity: 0.72 }}>
          This is a public demo. All companies, people and matching results shown in the
          console are synthetic, and matching runs on a deterministic local engine rather
          than a language model.
        </div>
      </div>
    </aside>
  );
}

function MockHi({ on, children, style, label = "Click here" }) {
  return (
    <div style={style}>
      <div style={{ outline: on ? "3px solid var(--c-red)" : "3px solid transparent", outlineOffset: 3, borderRadius: 8,
        boxShadow: on ? "0 0 0 5px rgba(255,92,92,.14)" : "none", transition: "outline-color .2s, box-shadow .2s" }}>
        {children}
      </div>
      {on && <div className="mc-mockptr">{label}</div>}
    </div>
  );
}
const MOCK_NAV = ["HOME", "TEAM LIST", "MATCHING", "MEETINGS", "MAIL", "DIRECTORY"];
function MockChrome({ active, hiNav, subItems, children }) {
  return (
    <div style={{ display: "flex", background: "#fff", border: "1px solid #E7E7EE", borderRadius: 12, overflow: "visible", boxShadow: "0 6px 20px rgba(22,23,42,.1)", fontFamily: "'Space Grotesk',system-ui,sans-serif" }}>
      <div style={{ width: 100, flexShrink: 0, padding: "12px 8px", background: "#FAFAFC", borderRight: "1px solid #E7E7EE", borderRadius: "12px 0 0 12px" }}>
        <MockHi on={hiNav} label={"Menu lives in the left sidebar"}>
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            {MOCK_NAV.map(n => (
              <div key={n}>
                <div style={{ fontSize: 8.5, fontWeight: 700, padding: "5px 7px", borderRadius: 6, background: n === active ? "#16172A" : "transparent", color: n === active ? "#fff" : "#9A9DAD" }}>{n}</div>
                {n === active && subItems && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 2, margin: "3px 0 2px 8px" }}>
                    {subItems.map((s, i) => (
                      <MockHi key={i} on={s.hi} label={s.hiLabel || "Click"}>
                        <div style={{ fontSize: 7, fontWeight: s.on ? 700 : 500, padding: "3px 5px", borderRadius: 4, background: s.on ? "var(--c-red)" : "transparent", color: s.on ? "#fff" : "#585B70", opacity: s.dim ? .5 : 1, whiteSpace: "normal" }}>{s.label}</div>
                      </MockHi>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </MockHi>
      </div>
      <div style={{ flex: 1, minWidth: 0, padding: 16 }}>{children}</div>
    </div>
  );
}
function MockCard({ children, style }) { return <div style={{ border: "1px solid #E7E7EE", borderRadius: 9, padding: 10, background: "#FAFAFC", ...style }}>{children}</div>; }
const T = { ink: "#16172A", muted: "#585B70", faint: "#9A9DAD", spark: "var(--c-red)" };

function MiniMock({ view, step }) {
  if (view === "home") {
    return (
      <MockChrome active="HOME" hiNav={false}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: T.ink }}>MENTOR MATCHING CONSOLE</div>
            <div style={{ flex: 1 }} />
            <MockHi on={step === 1} label={"Click to start matching"}>
              <div style={{ background: "linear-gradient(135deg,var(--c-red),var(--c-orange))", color: "#fff", fontSize: 10.5, fontWeight: 700, textAlign: "center", padding: "7px 12px", borderRadius: 8, whiteSpace: "nowrap" }}>START MATCHING →</div>
            </MockHi>
          </div>
          <div style={{ display: "flex", gap: 8, width: "100%" }}>
            <MockCard style={{ flex: 1, textAlign: "center" }}><div style={{ fontSize: 15, fontWeight: 800, color: T.spark }}>226</div><div style={{ fontSize: 8.5, color: T.muted }}>{"Portfolio companies"}</div></MockCard>
            <MockCard style={{ flex: 1, textAlign: "center" }}><div style={{ fontSize: 15, fontWeight: 800, color: T.spark }}>295</div><div style={{ fontSize: 8.5, color: T.muted }}>{"Registered teams"}</div></MockCard>
          </div>
          <MockHi on={step === 2} label={"Click to go to MEETINGS"}>
            <MockCard style={{ padding: 9 }}>
              <div style={{ fontSize: 9.5, fontWeight: 800, color: T.ink, marginBottom: 5 }}>{"Tasks for the team"} <span style={{ fontSize: 8, fontWeight: 700, color: "var(--c-yellow)", background: "var(--amber-soft)", borderRadius: 6, padding: "1px 5px", marginLeft: 3 }}>{"2"}</span></div>
              <div style={{ fontSize: 8.5, background: "#F6F6F9", borderRadius: 6, padding: "5px 7px", marginBottom: 4 }}><span style={{ fontWeight: 700 }}>{"Mentor reply delayed"}</span> · {"day 6 since request"}</div>
              <div style={{ fontSize: 8.5, background: "#F6F6F9", borderRadius: 6, padding: "5px 7px" }}><span style={{ fontWeight: 700 }}>{"Time confirmation delayed"}</span> · {"day 6 since proposal"}</div>
            </MockCard>
          </MockHi>
          <MockHi on={step === 3} label={"Click a card to navigate"}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <MockCard style={{ padding: 8 }}><div style={{ fontSize: 8, color: T.faint, fontWeight: 700 }}>{"Matches in progress"}</div><div style={{ fontSize: 14, fontWeight: 800, color: T.ink }}>6</div></MockCard>
              <MockCard style={{ padding: 8 }}><div style={{ fontSize: 8, color: T.faint, fontWeight: 700 }}>{"Completed matches"}</div><div style={{ fontSize: 14, fontWeight: 800, color: T.ink }}>3</div></MockCard>
              <MockCard style={{ padding: 8 }}><div style={{ fontSize: 8, color: T.faint, fontWeight: 700 }}>{"Upcoming meetings"}</div><div style={{ fontSize: 14, fontWeight: 800, color: T.ink }}>2</div></MockCard>
              <MockCard style={{ padding: 8 }}><div style={{ fontSize: 8, color: T.faint, fontWeight: 700 }}>{"Registrations by division"}</div><div style={{ fontSize: 9, color: T.muted, marginTop: 2 }}>{"Placement team · 75"}</div></MockCard>
            </div>
          </MockHi>
        </div>
      </MockChrome>
    );
  }
  if (view === "teamlist") {
    if (step === 0 || step === 1) {
      return (
        <MockChrome active="TEAM LIST" hiNav={false}
          subItems={[
            { label: "Portfolio companies" },
            { label: "Accelerator — Batch Ops", on: step === 1, hi: step === 1, hiLabel: "Click a division" },
            { label: "Venture Division 1", dim: true },
            { label: "Communication Division", dim: true },
          ]}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 110, color: T.faint, fontSize: 10.5, textAlign: "center" }}>
            {"Expand a division in the left sidebar and pick a project"}
          </div>
        </MockChrome>
      );
    }
    if (step === 2) {
      return (
        <MockChrome active="TEAM LIST" hiNav={false}
          subItems={[{ label: "Portfolio companies" }, { label: "Accelerator — Batch Ops", on: true }]}>
          <div style={{ display: "flex", gap: 12 }}>
            <div style={{ width: 118, flexShrink: 0 }}>
              <div style={{ fontSize: 7.5, fontWeight: 800, color: T.faint, marginBottom: 6, textTransform: "uppercase", letterSpacing: ".03em" }}>{"Project list"}</div>
              <MockHi on label={"Click for a new project"}>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#fff", background: "linear-gradient(135deg,var(--c-red),var(--c-orange))", textAlign: "center", padding: "7px 0", borderRadius: 7 }}>{"+ Add new project"}</div>
              </MockHi>
              <MockHi on label={"Click a project"} style={{ marginTop: 6 }}>
                <MockCard style={{ padding: 7 }}><div style={{ fontSize: 9.5, fontWeight: 700 }}>2026 Northwind Forge</div><div style={{ fontSize: 8, color: T.faint }}>{"45 teams"}</div></MockCard>
              </MockHi>
              <MockCard style={{ marginTop: 6, padding: 7, opacity: .5 }}><div style={{ fontSize: 9.5, fontWeight: 700 }}>2027 Northwind Forge</div></MockCard>
            </div>
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: T.faint, fontSize: 10, textAlign: "center" }}>
              {"Pick a project to see its team list here"}
            </div>
          </div>
        </MockChrome>
      );
    }
    return (
      <MockChrome active="TEAM LIST" hiNav={false}>
        <div style={{ fontSize: 10, color: "var(--c-blue)", marginBottom: 6 }}>{"← Back to divisions"}</div>
        <div style={{ fontSize: 10.5, color: T.faint, marginBottom: 10 }}>{"Division"} <span style={{ color: "var(--c-blue)" }}>›</span> Batch Ops <span style={{ color: "var(--c-blue)" }}>›</span> 2026 Northwind Forge</div>
        <div style={{ display: "flex", gap: 12 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 8.5, fontWeight: 800, color: T.faint, marginBottom: 6, textTransform: "uppercase", letterSpacing: ".03em" }}>{"Add multiple at once"}</div>
            <MockHi on label={"Click this tab"}>
              <div style={{ fontSize: 8.5, fontWeight: 700, padding: "5px 8px", borderRadius: 6, background: "#16172A", color: "#fff", display: "inline-block" }}>{"Add multiple"}</div>
            </MockHi>
            <MockCard style={{ marginTop: 8, borderStyle: "dashed", textAlign: "center", padding: 10 }}>
              <div style={{ fontSize: 14 }}></div>
              <div style={{ fontSize: 8, color: T.faint, marginTop: 2 }}>{"Drop in an Excel/CSV file and"}<br />{"it is parsed automatically"}</div>
            </MockCard>
          </div>
          <div style={{ width: 1, background: "#E7E7EE" }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 8.5, fontWeight: 800, color: T.faint, marginBottom: 6, textTransform: "uppercase", letterSpacing: ".03em" }}>{"Click to edit"}</div>
            <MockHi on label={"Click a team"}>
              <MockCard style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div><div style={{ fontSize: 10, fontWeight: 700 }}>Northgate Signal</div><div style={{ fontSize: 8.5, color: T.faint }}>P. Raman</div></div>
                <span style={{ fontSize: 12, color: T.faint }}></span>
              </MockCard>
            </MockHi>
            <MockCard style={{ marginTop: 8, opacity: .5, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div><div style={{ fontSize: 10, fontWeight: 700 }}>Harborline Data</div><div style={{ fontSize: 8.5, color: T.faint }}>I. Solberg</div></div>
              <span style={{ fontSize: 12, color: T.faint }}></span>
            </MockCard>
          </div>
        </div>
      </MockChrome>
    );
  }
  if (view === "matching") {
    if (step === 0 || step === 1) {
      return (
        <MockChrome active="MATCHING" hiNav={false}
          subItems={[
            { label: "Search entire pool" },
            { label: "Portfolio companies" },
            { label: "Accelerator — Batch Ops", on: step === 1, hi: step === 1, hiLabel: "Click Division → Project" },
            { label: "Venture Division 1", dim: true },
          ]}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 110, color: T.faint, fontSize: 10.5, textAlign: "center" }}>
            {"Expand a division in the left sidebar and pick a project"}
          </div>
        </MockChrome>
      );
    }
    const stage = step;
    return (
      <MockChrome active="MATCHING" hiNav={false}>
        <div style={{ fontSize: 10, color: "var(--c-blue)", marginBottom: 8 }}>{"Division"} <span style={{ color: T.faint }}>›</span> Batch Ops <span style={{ color: T.faint }}>›</span> 2026 Northwind Forge</div>
        <div style={{ display: "flex", gap: 10 }}>
          <div style={{ width: "34%", display: "flex", flexDirection: "column", gap: 5 }}>
            <MockHi on={stage === 2} label={"Click a team"}><MockCard style={{ padding: 7 }}><div style={{ fontSize: 10, fontWeight: 700 }}>PulseAd</div></MockCard></MockHi>
            <MockCard style={{ padding: 7, opacity: stage === 2 ? .5 : 1 }}><div style={{ fontSize: 10, color: T.muted }}>Storika</div></MockCard>
            <MockCard style={{ padding: 7, opacity: stage === 2 ? .5 : 1 }}><div style={{ fontSize: 10, color: T.muted }}>Callva AI</div></MockCard>
          </div>
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
            <MockHi on={stage === 3} label={"Choose which criteria to weigh"}>
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {["✓Industry","✓Solution","Problem"].map(t => <span key={t} style={{ fontSize: 9, padding: "3px 7px", borderRadius: 5, background: t[0] === "✓" ? "#16172A" : "#EFEFF4", color: t[0] === "✓" ? "#fff" : T.muted, fontWeight: 600 }}>{t}</span>)}
              </div>
            </MockHi>
            <MockHi on={stage === 4} label={"Ranked results with reasoning"}>
              <MockCard style={{ padding: 7 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontSize: 10.5, fontWeight: 700 }}>Harborline Data</div><span style={{ fontSize: 9.5, fontWeight: 800, color: "var(--c-blue)" }}>92%</span>
                </div>
                <div style={{ fontSize: 8.5, color: T.faint, marginTop: 3 }}>{"Key insight: same Data Analytics sector…"}</div>
              </MockCard>
            </MockHi>
            <MockHi on={stage === 5} label={"Confirm in the popup to send"}><div style={{ fontSize: 10.5, fontWeight: 700, color: "#fff", background: "var(--c-green)", textAlign: "center", padding: "8px 0", borderRadius: 7 }}>REQUEST MATCH</div></MockHi>
          </div>
        </div>
      </MockChrome>
    );
  }
  if (view === "scheduling") {
    const pills = [["Requested", "3"], ["Time proposed", "2"], ["Matched", "0"], ["Done", "0"]];
    if (step === 0) {
      return (
        <MockChrome active="MEETINGS" hiNav={false}
          subItems={[
            { label: "All" },
            { label: "Portfolio companies" },
            { label: "Accelerator — Batch Ops", on: true, hi: true, hiLabel: "Click a division" },
            { label: "Venture Division 1", dim: true },
          ]}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: 110, color: T.faint, fontSize: 10.5, textAlign: "center" }}>
            {"Pick Division → Project in the left sidebar"}
          </div>
        </MockChrome>
      );
    }
    return (
      <MockChrome active="MEETINGS" hiNav={false}>
        <MockHi on={step === 1} label={"Request status"}>
          <div>
            <div style={{ display: "flex", gap: 12, marginBottom: 8 }}>
              {pills.map(([l, n]) => <div key={l} style={{ textAlign: "center" }}><div style={{ fontSize: 15, fontWeight: 800, color: T.ink }}>{n}</div><div style={{ fontSize: 7, color: T.faint, marginTop: 1 }}>{l}</div></div>)}
            </div>
            <div style={{ display: "flex", gap: 10, borderTop: "1px solid #E7E7EE", paddingTop: 6 }}>
              {pills.map(([l], idx) => <span key={l} style={{ fontSize: 8, fontWeight: 700, color: idx === 0 ? "var(--c-red)" : T.faint, borderBottom: idx === 0 ? "2px solid var(--c-red)" : "2px solid transparent", paddingBottom: 4 }}>{l}</span>)}
            </div>
          </div>
        </MockHi>
        <MockHi on={step === 2} label={"Open a request to proceed"}>
          <MockCard style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div><div style={{ fontSize: 10.5, fontWeight: 700 }}>WantedLab ↔ Storika</div><div style={{ fontSize: 9, color: T.faint }}>{"Pending"}</div></div>
            <span style={{ fontSize: 10, color: "var(--c-blue)", fontWeight: 700 }}>{"Open →"}</span>
          </MockCard>
        </MockHi>
      </MockChrome>
    );
  }
  if (view === "directory") {
    return (
      <MockChrome active="DIRECTORY" hiNav={false}>
        <MockHi on={step === 0} label={"Search by name or industry"}><MockCard style={{ padding: 8, marginBottom: 8 }}><div style={{ fontSize: 10, color: T.faint }}>{"Name · CEO · Industry · Problem · Solution"}</div></MockCard></MockHi>
        <MockHi on={step === 1} label={"Click to expand details"}>
          <MockCard style={{ marginBottom: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><div style={{ fontSize: 11, fontWeight: 700 }}>MemeBox <span style={{ fontSize: 8, color: "var(--green)", background: "#e6f6ef", padding: "1px 5px", borderRadius: 4, marginLeft: 4 }}>{"Verified"}</span></div><span style={{ fontSize: 11 }}></span></div>
          </MockCard>
        </MockHi>
        <MockHi on={step === 2} label={"Data source indicator"}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {[["var(--c-green)", "Verified"], ["var(--c-blue)", "Web-collected"]].map(([c, l]) => (
              <span key={c} style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 8.5, color: T.muted }}><span style={{ width: 7, height: 7, borderRadius: 2, background: c, display: "inline-block" }} />{l}</span>
            ))}
          </div>
        </MockHi>
      </MockChrome>
    );
  }
  if (view === "mail") {
    if (step === 1) {
      return (
        <MockChrome active="MAIL" hiNav={false}>
          <MockHi on label={"Pick a role from the tabs"}>
            <div style={{ display: "flex", gap: 14, borderBottom: "1px solid #E7E7EE", paddingBottom: 6 }}>
              {[["Mentors", true], ["Mentees", false], ["Staff", false]].map(([l, on]) => (
                <span key={l} style={{ fontSize: 9, fontWeight: 700, color: on ? "var(--c-red)" : T.faint, paddingBottom: 6, borderBottom: on ? "2px solid var(--c-red)" : "2px solid transparent" }}>{l}</span>
              ))}
            </div>
          </MockHi>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 8 }}>
            <MockCard style={{ padding: 7 }}><div style={{ fontSize: 8.5, fontWeight: 700 }}>{"PulseAd meeting request"}</div><div style={{ fontSize: 7.5, color: T.faint }}>Quillbank Studio</div></MockCard>
            <MockCard style={{ padding: 7 }}><div style={{ fontSize: 8.5, fontWeight: 700 }}>{"Topolog time confirmed"}</div><div style={{ fontSize: 7.5, color: T.faint }}>Meridian Chart</div></MockCard>
          </div>
        </MockChrome>
      );
    }
    if (step === 2) {
      return (
        <MockChrome active="MAIL" hiNav={false}>
          <MockHi on label={"Click to show failed only"}>
            <div style={{ fontSize: 9.5, fontWeight: 700, color: "var(--c-red)", background: "#FEF2F2", borderRadius: 999, padding: "6px 12px", display: "inline-block" }}>{"Failed only"}</div>
          </MockHi>
        </MockChrome>
      );
    }
    return (
      <MockChrome active="MAIL" hiNav={false}>
        <MockHi on={step === 3 || step === 4} label={step === 4 ? "Go to the related meeting" : "Click to see the original"}>
          <MockCard style={{ padding: 9 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: T.ink, marginBottom: 4 }}>{"[Northwind Labs] Meeting request — please choose an available time"}</div>
            <div style={{ fontSize: 8.5, color: T.faint }}>{"From Northwind Labs · To mentor@example.test"}</div>
            {step === 4 && <div style={{ fontSize: 9, color: "var(--c-blue)", fontWeight: 700, marginTop: 6 }}>{"View related meeting request →"}</div>}
          </MockCard>
        </MockHi>
      </MockChrome>
    );
  }
  if (view === "admin") {
    const items = ["Backup & restore", "Uploaded files", "Team usage", "Recent activity", "Manage email copy", "External DB matching"];
    const activeIdx = step === 1 ? 0 : step === 2 ? 1 : step === 3 ? 4 : step === 4 ? 5 : -1;
    return (
      <MockChrome active="ADMIN" hiNav={step === 0}>
        <div style={{ display: "flex", gap: 8 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, width: 92 }}>
            {items.map((it, idx) => (
              <div key={it} style={{ fontSize: 8, fontWeight: 700, padding: "5px 7px", borderRadius: 6, background: idx === activeIdx ? "var(--c-red)" : "#F6F6F9", color: idx === activeIdx ? "#fff" : T.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{it}</div>
            ))}
          </div>
          <MockCard style={{ flex: 1, padding: 8 }}>
            <div style={{ fontSize: 8.5, color: T.faint }}>{items[activeIdx] ? items[activeIdx].replace(/^\S+\s/, "") + "content shows here" : "Pick an item on the left"}</div>
          </MockCard>
        </div>
      </MockChrome>
    );
  }
  return null;
}

function OnboardingModal({ view, steps, onClose }) {
  const [dontShow, setDontShow] = useState(false);
  const close = () => onClose(dontShow);
  return (
    <div className="mc-onbwrap" onClick={close}>
      <div className="mc-onbbox wide" onClick={e => e.stopPropagation()}>
        <button className="mc-onbskip" onClick={close}>{"Close ✕"}</button>
        <div className="mc-onbhd" style={{marginBottom:16}}>{"How to use this screen"}</div>
        <div className="mc-onballsteps">
          {steps.map((s, i) => {
            const mock = MiniMock({ view, step: i });
            return (
              <div className="mc-onbstepall" key={i}>
                <div className="mc-onbstepall-num">{i + 1}</div>
                <div className="mc-onbstepall-body">
                  {mock ? <div className="mc-onbmock">{mock}</div> : <div className="mc-onbicon" style={{margin:"0 0 10px"}}>{s.icon}</div>}
                  <div className="mc-onbstepall-title">{typeof s.title==="object"?s.title.en:s.title}</div>
                  <div className="mc-onbstepall-text">{typeof s.text==="object"?s.text.en:s.text}</div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="mc-onbrow">
          <button className="mc-onbbtn" onClick={close}>{"Got it →"}</button>
        </div>
        <label className="mc-onbdontshow">
          <input type="checkbox" checked={dontShow} onChange={e=>setDontShow(e.target.checked)}/>
          {"Don't show this again for this screen"}
        </label>
      </div>
    </div>
  );
}

const HEADER_TOUR_STEPS = [
  { sel:'.mc-sidebar-nav', shape:"rect", title:"Menu",
    list:[
      {k:"HOME",      en:"Today's tasks and overall status"},
      {k:"TEAM LIST", en:"Manage applicant teams by division and project"},
      {k:"MATCHING",  en:"Pick a team and rank its mentors"},
      {k:"MEETINGS",  en:"Scheduling and meeting notes after a match"},
      {k:"MAIL",      en:"Auto-sent emails and delivery failures"},
      {k:"DIRECTORY", en:"Search portfolio company and team info"},
      {k:"ADMIN",     en:"Backup, activity log, mail copy (admins)"},
    ] },
  { sel:'[data-tour="search"]', shape:"rect", title:"Global search (K)", text:"Type a company or screen name to jump straight there." },
  { sel:'[data-tour="dbstatus"]', shape:"rect", title:"Storage", text:"Green means your edits are being saved to this browser. They never leave it." },
  { sel:'[data-tour="legend"]', shape:"rect", title:"Data source legend", text:"Green means a person verified that field; blue means it was collected automatically. Every record in this demo is synthetic — the dots show how the provenance display works." },
];
function HeaderTour({ onClose }) {
  const [dontShow, setDontShow] = useState(false);
  const [boxes, setBoxes] = useState(null);
  useEffect(() => {
    const compute = () => {
      const W = window.innerWidth, H = window.innerHeight;
      const found = HEADER_TOUR_STEPS.map(s => {
        const el = document.querySelector(s.sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const circle = s.shape !== "rect";
        const pad = circle ? 10 : 12;
        const ring = circle
          ? { left: r.left - (Math.max(r.width, r.height) / 2 + pad - r.width / 2), top: r.top - (Math.max(r.width, r.height) / 2 + pad - r.height / 2), width: Math.max(r.width, r.height) + pad * 2, height: Math.max(r.width, r.height) + pad * 2, radius: "50%" }
          : { left: r.left - pad, top: r.top - pad / 1.5, width: r.width + pad * 2, height: r.height + pad, radius: 14 };
        return { s, ring };
      }).filter(Boolean);
      if (!found.length) { setBoxes(null); return; }
      const labelW = Math.min(300, Math.max(230, W - 340));
      const charsPerLine = Math.floor((labelW - 26) / 11.2);
      const heightOf = (st) => {
        if (st.list) return 30 + st.list.length * 20 + 8;
        const t = resolveI18nField(st.text) || "";
        return 30 + Math.max(1, Math.ceil(t.length / charsPerLine)) * 17 + 8;
      };
      const minGap = 12;
      const withPos = found.map(f => {
        const h = heightOf(f.s);
        const cx = f.ring.left + f.ring.width, cy = f.ring.top + f.ring.height / 2;
        const labelX = Math.min(cx + 20, W - labelW - 16);
        const natural = Math.max(12, Math.min(cy - h / 2, H - h - 88));
        return { ...f, cx, cy, labelX, natural, labelH: h };
      });
      withPos.sort((a, b) => a.natural - b.natural);
      let prevBottom = -Infinity;
      const tops = withPos.map(f => {
        const t = Math.max(f.natural, prevBottom + minGap);
        prevBottom = t + f.labelH;
        return t;
      });
      let limit = H - 92;
      for (let i = withPos.length - 1; i >= 0; i--) {
        tops[i] = Math.max(12, Math.min(tops[i], limit - withPos[i].labelH));
        limit = tops[i] - minGap;
      }
      const boxes = withPos.map((f, i) => ({
        ...f, labelLeft: f.labelX, labelTop: tops[i], labelW,
        lineX1: f.cx, lineY1: f.cy, lineX2: f.labelX, lineY2: tops[i] + f.labelH / 2,
      }));
      setBoxes(boxes);
    };
    compute();
    window.addEventListener("resize", compute);
    return () => window.removeEventListener("resize", compute);
  }, []);
  const finish = () => onClose(dontShow);
  if (!boxes) return null;
  return (
    <>
      <div className="mc-tourdim" onClick={finish} />
      <svg className="mc-tourlines">
        {boxes.map((b, i) => (
          <line key={i} x1={b.lineX1} y1={b.lineY1} x2={b.lineX2} y2={b.lineY2}
            stroke="rgba(255,138,61,.6)" strokeWidth="2" strokeDasharray="4 3" />
        ))}
      </svg>
      {boxes.map((b, i) => (
        <div key={"r"+i} className="mc-touring" style={{ left: b.ring.left, top: b.ring.top, width: b.ring.width, height: b.ring.height, borderRadius: b.ring.radius }} />
      ))}
      {boxes.map((b, i) => (
        <div key={"l"+i} className="mc-tourlabel" style={{ left: b.labelLeft, top: b.labelTop, width: b.labelW }}>
          <b>{resolveI18nField(b.s.title)}</b>
          {b.s.list
            ? <ul className="mc-tourmenu">{b.s.list.map(it=>(
                <li key={it.k}><em>{it.k}</em>{it.en}</li>
              ))}</ul>
            : <span>{resolveI18nField(b.s.text)}</span>}
        </div>
      ))}
      <div className="mc-tourbar">
        <label className="mc-tourchk">
          <input type="checkbox" checked={dontShow} onChange={e => setDontShow(e.target.checked)} />{"Don't show again"}
        </label>
        <button className="mc-tourclose" onClick={finish}>{"Got it →"}</button>
      </div>
    </>
  );
}

const SEARCH_FAQ=[
  { keys:["backup","restore","rollback"], q:"How many cohort backups are kept?",
    a:"One restore point plus the state from just before the last restore. Older ones are pruned automatically. Roll back from the ADMIN screen." },
  { keys:["match","matching","score","rank","ranking"], q:"How does matching work?",
    a:"Hard filters first (batch, investment status, exclusions), then every surviving candidate is scored on five axes and reranked. Industry alignment carries the most weight, and candidates in a different industry are penalised even when they share vocabulary." },
  { keys:["ai","model","llm","gpt"], q:"Does this call a language model?",
    a:"No. This demo scores entirely locally with deterministic TypeScript, so the same team always produces the same ranking. The original internal product used a model for this step." },
  { keys:["pic","contact","owner"], q:"Who gets contacted when something goes wrong?",
    a:"Only the point of contact registered on that match request. You can register more than one." },
  { keys:["mail","email","outbox","sent"], q:"Is the inbox showing real sent mail?",
    a:"It shows the exact message that was generated. In this demo nothing is delivered — messages are written to a local outbox instead." },
  { keys:["data","real","synthetic","fake","demo"], q:"Is any of this real data?",
    a:"No. Every company, person, email address and meeting here is invented, and all addresses use the reserved example.test domain." },
];
function searchFaqMatch(q){
  const s=(q||"").trim().toLowerCase();
  if(s.length<2) return null;
  return SEARCH_FAQ.find(f=>f.keys.some(k=>s.includes(k.toLowerCase())))||null;
}
function SmartSearchTray({q}){
  const query=(q||"").trim();
  if(!query) return null;
  const faq=searchFaqMatch(query);
  return (
    <div className="mc-smartsearch">
      {faq&&(
        <div className="mc-smartsearch-faq">
          <div className="mc-smartsearch-faq-q">{faq.q}</div>
          <div className="mc-smartsearch-faq-a">{faq.a}</div>
        </div>
      )}
      <div className="mc-smartsearch-row">
        <a className="mc-smartsearch-link" href={`https://duckduckgo.com/?q=${encodeURIComponent(query)}`} target="_blank" rel="noreferrer">
          Search the web for <b>"{query}"</b> →
        </a>
      </div>
    </div>
  );
}

const MINI_TOPICS = {
  homeStartMatching: { title: "START MATCHING", brief: true, description: "Opens the matching screen: pick one applicant team and the console ranks the ten mentors that fit it best. You drill down division → project → team." },
  homeDirectory: { title: "Browse the directory", brief: true, description: "Opens DIRECTORY, where you can search and read portfolio-company and applicant profiles without running a match." },
  cohort: { title: "Cohorts", brief: true, description: "A cohort groups applicant teams by programme. The division comes from a fixed list; the project name is typed in each time. Creating a cohort does not add teams — add them afterwards." },
  matchingCohortPicker: { title: "Cohort filter", brief: true, description: "Narrows the applicant list to one programme so the team you want is easier to find. Cohorts are grouped by division and sorted by project name. Choose \"All\" to see every applicant at once." },
  mode: { title: "Matching criterion", brief: true, description: "This version ranks on industry alone. Mentors whose major industry category matches the applicant's are surfaced first; the other four axes are still scored and visible, they just do not drive the order." },
  topicSector: { title: "Industry", brief: true, description: "Prefers mentors in the applicant's industry category. This is the axis that carries the cross-industry penalty." },
  topicSolution: { title: "Solution", brief: true, description: "Prefers mentors who solve their problem in a comparable way." },
  topicProblem: { title: "Problem", brief: true, description: "Prefers mentors who have worked on the same underlying problem." },
  topicTarget: { title: "Target customer", brief: true, description: "Prefers mentors who sell to a similar customer through a similar motion." },
  topicExp: { title: "Experience", brief: true, description: "Prefers mentors whose verified experience covers what the applicant asked for help with." },
  weights: { title: "Exclusions", brief: true, description: "Anything checked here is removed from the candidate pool before scoring, so it cannot appear in the results at all." },
  exclCompetitor: { title: "Exclude direct competitors", brief: true, description: "Drops candidates whose problem and industry similarity are both above a threshold — a direct competitor is rarely a useful mentor." },
  exclWriteOff: { title: "Exclude written-off companies", brief: true, description: "Drops companies the fund has written off." },
  exclExited: { title: "Exclude exited companies", brief: true, description: "Drops companies that have exited. Their teams have usually moved on." },
  exclMock: { title: "Exclude unverified profiles", brief: true, description: "Drops companies whose problem/solution/target are still placeholder text. Scoring them is guesswork." },
  exclNoSlab: { title: "Exclude companies with no investment record", brief: true, description: "Drops companies that do not appear in the fund tracker at all. Left on, they stay in the list but carry a small penalty." },
  aiRank: { title: "Ranking", brief: true, description: "Everything that clears the hard filters is scored — there is no pre-selection step, because a bad shortlist hides good candidates from the ranker. Each candidate gets a written rationale before a score, which you can read under \"Score details\"." },
  aiScore: { title: "What the score means", brief: true, description: "A 0-100 fit score built from five axes (industry, solution, problem, target, experience), weighted by the criteria you selected, blended 70:30 with the overall judgement. Candidates in a different industry, or with no classification at all, carry a penalty — which is why a top match scoring in the 50s can still be the best available." },
  matchQuery: { title: "What matters here", brief: true, description: "Free text describing what this team actually needs. It is compared against every candidate's own description and nudges the ranking toward matches on that specific point." },
  insight: { title: "Insights", brief: true, description: "One line per axis explaining where these two companies meet and where they diverge, derived from both profiles. Where there is nothing honest to say, the line is left out rather than filled in." },
  requestMatch: { title: "REQUEST MATCH", brief: true, description: "This does not send anything on its own. A dialog opens showing both email addresses; the request only goes out after you confirm there. Check the addresses first." },
  addApplicant: { title: "Add a team", brief: true, description: "Adds one team to the selected cohort, with the full form. For several teams at once use \"Add multiple\" instead. Duplicate company names within a division are flagged before saving." },
  bulkAdd: { title: "Add multiple at once", brief: true, description: "Paste a table copied from a spreadsheet, or upload a CSV/XLSX directly, and it is split into individual teams. Columns are matched by header, so order does not matter. Everything is previewed — with duplicates and missing required fields marked — before anything is saved." },
  dropFile: { title: "Fill from a file", brief: true, description: "Drop an application file here and the company, problem and solution fields are filled in. If you have no file, type into the fields below instead." },
  helpWanted: { title: "Areas they want help with", brief: true, description: "These tags feed the matching score directly: mentors who can advise on the selected topics rank higher." },
  schedStatus: { title: "Request status", brief: true, description: "Where this request sits in the flow, from the first email through to the meeting notes. Hover the badge for what each state means." },
  cancelReschedule: { title: "Cancel or reschedule", brief: true, description: "Cancelling ends the match. Rescheduling only releases the confirmed time and asks for a new one. Both notify the mentor and the mentee." },
  meetingNotes: { title: "Meeting notes", brief: true, description: "Notes for each meeting are written and edited by hand on the request. The original product also imported them automatically from a transcription service; that integration is not part of this demo." },
  provenance: { title: "Data source dots", brief: true, description: "Green means a human verified the field; blue means it was collected automatically. In this demo every record is synthetic, and the dots show how the provenance display works." },
  resetAll: { title: "Reset", brief: true, description: "Clears every edit, match result and cached summary and returns the demo to its seeded state. There is no undo." },
  addNote: { title: "Add meeting notes", brief: true, description: "Attach a dated note to a mentor-mentee pair — follow-ups, commitments, anything worth remembering before the next session." },
  companyResearch: { title: "Profile enrichment", brief: true, description: "The original could fill thin profiles from live web research. That is an external API, so it is not part of this demo; the synthetic profiles ship complete." },
  bulkTax: { title: "Classify applicants", brief: true, description: "Classifies every unclassified team in one pass. This matters: an unclassified team can never earn the same-industry bonus and always carries the unknown-industry penalty." },
  embBackfill: { title: "Prepare for matching", brief: true, description: "Precomputes the summaries and vectors the scorer reads. Companies that have not been prepared get ranked on keywords alone and fall down the list when wording differs." },
  sheetsSync: { title: "Spreadsheet sync", brief: true, description: "The original synced cohorts from per-division Google Sheets. That integration is not part of this demo — use \"Add multiple\" to upload the same spreadsheet directly." },
  irDeck: { title: "IR deck", brief: true, description: "The company's investor deck. When the text is on file it is also read as matching evidence." },
  contactReveal: { title: "Contact details", brief: true, description: "Founder email and phone, with a copy button. Every address in this demo is fictional and uses the reserved example.test domain." },
  searchHistory: { title: "Meeting history", brief: true, description: "Search a mentor or mentee by name to see every meeting that company has been part of, not just one request. Click any meeting to open it, and its notes if there are any." },
  applicantList: { title: "Applicant list and search", brief: true, description: "Every team in the selected cohort. The search box filters on company, founder or industry within that cohort — if a team is missing it may sit in another one, so try \"All\"." },
  mailPage: { title: "What the inbox is", brief: false, description: "The console sends every coordination email itself — requests, confirmations, reminders, cancellations. This screen collects them all so you can see exactly what went out and to whom. In this demo nothing is actually delivered; messages are written to a local outbox instead." },
  mailRoleBadge: { title: "The coloured badges", brief: true, description: "Who received the message. Blue \"Mentor\" is the portfolio company, red \"Mentee\" is the applicant team, green \"PIC\" is the internal notice to the programme team." },
  mailStatusBadge: { title: "Sent vs failed", brief: true, description: "Green means the message was accepted for delivery; red means it was not, and hovering shows why. This demo simulates one failure so the failure state is visible." },
};

const HINT_BUBBLE_W = 260;
function useHoverTip() {
  const [pos, setPos] = useState(null);
  const ref = useRef(null);
  const show = () => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    let left = r.left + r.width / 2 - HINT_BUBBLE_W / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - HINT_BUBBLE_W - 8));
    const spaceBelow = window.innerHeight - r.bottom;
    const flip = spaceBelow < 140 && r.top > spaceBelow;
    setPos({ top: flip ? r.top - 8 : r.bottom + 8, left, flip });
  };
  const hide = () => setPos(null);
  return { ref, pos, show, hide };
}
function HoverBubble({ pos, children }) {
  if (!pos) return null;
  const bubble = (
    <span className="mc-hhbubble-fx" style={ pos.flip
      ? { bottom: window.innerHeight - pos.top, left: pos.left, width: HINT_BUBBLE_W }
      : { top: pos.top, left: pos.left, width: HINT_BUBBLE_W } }>
      {children}
    </span>
  );
  return typeof document !== "undefined" ? createPortal(bubble, document.body) : bubble;
}
// Some help topics still carry the old {ko, en} shape; take the English side.
function resolveI18nField(v) {
  if (v && typeof v === "object" && ("ko" in v || "en" in v)) return v.en;
  return v;
}
function MiniHelp({ topic }) {
  const { ref, pos, show, hide } = useHoverTip();
  const text = resolveI18nField(topic?.description) || resolveI18nField(topic?.title) || "";
  return (
    <span style={{ display: "inline-flex", verticalAlign: "middle" }}>
      <span ref={ref} className="mc-minibtn" role="button" tabIndex={0}
        onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>?</span>
      <HoverBubble pos={pos}>{text}</HoverBubble>
    </span>
  );
}
function Hint({ text, children }) {
  const { ref, pos, show, hide } = useHoverTip();
  return (
    <span ref={ref} style={{ display: "inline-flex" }} tabIndex={0}
      onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
      {children}
      <HoverBubble pos={pos}>{text}</HoverBubble>
    </span>
  );
}

const ACTION_LABEL = {
  login: "Sign in",
  search_console: "Console search",
  search_directory: "Directory search",
  search_scheduling: "Meetings search",
  request_match: "Match requested",
};
const ACTION_TONE = {
  login: "neutral",
  search_console: "info",
  search_directory: "info",
  search_scheduling: "info",
  request_match: "ok",
};
const SEOUL_PARTS_FMT = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Seoul", year:"numeric", month:"2-digit", day:"2-digit", hour:"2-digit", minute:"2-digit", hourCycle:"h23",
});
function seoulParts(d) {
  const o = {};
  SEOUL_PARTS_FMT.formatToParts(d).forEach(p => { if (p.type !== "literal") o[p.type] = p.value; });
  return o;
}
function fmtWhen(iso) {
  try {
    const d = new Date(iso);
    const now = new Date();
    const dp = seoulParts(d), np = seoulParts(now);
    const dKey = `${dp.year}-${dp.month}-${dp.day}`;
    const nKey = `${np.year}-${np.month}-${np.day}`;
    if (dKey === nKey) return `Today ${dp.hour}:${dp.minute}`;
    const yp = seoulParts(new Date(now.getTime() - 86400000));
    if (dKey === `${yp.year}-${yp.month}-${yp.day}`) return "Yesterday";
    return `${dp.year}.${dp.month}.${dp.day}`;
  } catch { return iso; }
}
function fmtWhenFull(iso) {
  try {
    const p = seoulParts(new Date(iso));
    return `${p.year}.${p.month}.${p.day} ${p.hour}:${p.minute}`;
  } catch { return iso; }
}

let adminPageCache = { logs: null, members: [], backups: null, fileUploads: null };
function AdminPage({updatedBy,adminSection,setAdminSection,onSectionsMeta}) {
  const [logs, setLogs] = useState(adminPageCache.logs);
  const [members, setMembers] = useState(adminPageCache.members);
  const [focusEmail, setFocusEmail] = useState(null);
  const [backups, setBackups] = useState(adminPageCache.backups);
  const [restoring, setRestoring] = useState(null);
  const [fileUploads, setFileUploads] = useState(adminPageCache.fileUploads);
  const [staffQuery, setStaffQuery] = useState("");
  const [mailTplMap, setMailTplMap] = useState(null);
  const [mailTplKey, setMailTplKey] = useState(EDITABLE_MAIL_TEMPLATES[0].key);
  const [mailTplSubject, setMailTplSubject] = useState("");
  const [mailTplBody, setMailTplBody] = useState("");
  const [mailTplBusy, setMailTplBusy] = useState(false);
  const [mailTplDirty, setMailTplDirty] = useState(false);
  // The original also reconciled console company names against an internal fund
  // tracker here, with a review step for ambiguous matches. There is no second
  // system in the demo, so that section is gone.

  useEffect(() => {
    let go = true;
    SUPA.fetchMailTemplates().then(m => { if (go) setMailTplMap(m); });
    return () => { go = false; };
  }, []);
  useEffect(() => {
    if (mailTplMap === null) return;
    const meta = EDITABLE_MAIL_TEMPLATES.find(t => t.key === mailTplKey);
    const ov = mailTplMap[mailTplKey];
    setMailTplSubject(ov?.subject || meta.subject);
    setMailTplBody(ov?.body || meta.body);
    setMailTplDirty(false);
  }, [mailTplKey, mailTplMap]);

  const saveMailTpl = async () => {
    setMailTplBusy(true);
    const ok = await SUPA.saveMailTemplate(mailTplKey, mailTplSubject, mailTplBody, updatedBy);
    if (ok) {
      const fresh = { ...mailTplMap, [mailTplKey]: { subject: mailTplSubject, body: mailTplBody, updatedBy, updatedAt: new Date().toISOString() } };
      setMailTplMap(fresh);
      setMailTemplateOverrides(fresh);
      setMailTplDirty(false);
      alertDialog("Saved. This wording will be used from now on.");
    } else {
      alertDialog("Save failed. Please try again shortly.");
    }
    setMailTplBusy(false);
  };
  const resetMailTpl = async () => {
    if (!(await confirmDialog("Reset this template to the default wording? Your current edits will be lost.", { danger: true, okLabel: "Reset to default" }))) return;
    setMailTplBusy(true);
    const ok = await SUPA.resetMailTemplate(mailTplKey);
    if (ok) {
      const fresh = { ...mailTplMap }; delete fresh[mailTplKey];
      setMailTplMap(fresh);
      setMailTemplateOverrides(fresh);
    } else {
      alertDialog("Reset failed. Please try again shortly.");
    }
    setMailTplBusy(false);
  };

  useEffect(() => {
    let go = true;
    (async () => {
      const [l, m, b, f] = await Promise.all([SUPA.fetchActivityLog(3000), SUPA.fetchAllMembers(), SUPA.fetchCohortBackups(20), SUPA.fetchFileUploads()]);
      if (go) {
        setLogs(l); setMembers(m); setBackups(b); setFileUploads(f);
        adminPageCache = { logs: l, members: m, backups: b, fileUploads: f };
      }
    })();
    return () => { go = false; };
  }, []);

  const restoreBackup = async (b) => {
    if (!(await confirmDialog(`Revert to the state at ${new Date(b.created_at).toLocaleString("en-GB")} (${b.cohortCount} cohorts, ${b.applicantCount} applicants)?\n\nThe current state will also be backed up before reverting, so you can always recover if you click by mistake.`, {danger:true,okLabel:'Revert'}))) return;
    setRestoring(b.id);
    try {
      await SUPA.restoreCohortBackup(b.id);
      alertDialog("Restored. Refresh the console screen to see the changes.");
      const fresh = await SUPA.fetchCohortBackups(20);
      setBackups(fresh);
    } catch (e) {
      alertDialog("Restore failed: " + (e.message || e));
    }
    setRestoring(null);
  };

  const downloadUploadedFile = async (row) => {
    const url = await SUPA.getFileDownloadUrl(row.storage_path);
    if (url) window.open(url, "_blank");
    else alertDialog("Could not create a download link.");
  };

  const nameOf = (email) => (members.find(m => m.email?.toLowerCase() === email?.toLowerCase())?.name) || email;

  const summary = useMemo(() => {
    if (!logs) return [];
    const byUser = {};
    for (const row of logs) {
      const email = row.user_email;
      if (!byUser[email]) byUser[email] = { email, total: 0, search: 0, lastAt: row.created_at, byAction: {} };
      const u = byUser[email];
      u.total++;
      if (String(row.action || "").startsWith("search_")) u.search++;
      u.byAction[row.action] = (u.byAction[row.action] || 0) + 1;
      if (new Date(row.created_at) > new Date(u.lastAt)) u.lastAt = row.created_at;
    }
    return Object.values(byUser).sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  }, [logs]);

  const filteredSummary = useMemo(() => {
    const q = staffQuery.trim().toLowerCase();
    if (!q) return summary;
    return summary.filter(u => (nameOf(u.email) || "").toLowerCase().includes(q));
  }, [summary, staffQuery, members]);

  const feed = useMemo(() => {
    if (!logs) return [];
    const rows = focusEmail ? logs.filter(r => r.user_email === focusEmail) : logs;
    return rows.slice(0, 200);
  }, [logs, focusEmail]);

  const SECTIONS = [
    { key: "backup", icon: "", label: t("admin.sec.backup"), count: backups?.length },
    { key: "uploads", icon: "", label: t("admin.sec.uploads"), count: fileUploads?.length },
    { key: "staff", icon: "", label: t("admin.sec.staff"), count: summary.length },
    { key: "activity", icon: "", label: t("admin.sec.activity"), count: feed.length },
    { key: "mail", icon: "", label: t("admin.sec.mail"), count: mailTplMap ? Object.keys(mailTplMap).length : null },
    { key: "demo", icon: "", label: t("admin.sec.demo"), count: null },
  ];
  useEffect(()=>{ onSectionsMeta?.(SECTIONS); },[backups?.length,fileUploads?.length,summary.length,feed.length,mailTplMap]);

  if (logs === null) return <main className="mc-main"><div className="mc-loadmatches mc-loadtxt">{"Loading..."}</div></main>;

  return (
    <main className="mc-main">
      <div className="mc-admhead">
        <span className="mc-admhead-eyebrow">ADMIN</span>
        <h1 className="mc-drillhead">{SECTIONS.find(s=>s.key===adminSection)?.label||"ADMIN"}</h1>
        <p className="mc-drillsub">{t("admin.desc."+adminSection)}</p>
      </div>

      <div className="mc-admwrap">
        <div className="mc-admbody">
          {adminSection === "demo" && (
            <div className="mc-admsection">
              <p style={{fontSize:13,lineHeight:1.7,color:"var(--muted)",maxWidth:640,marginTop:0}}>
                This build has no server and no database. Everything you add, edit, match or schedule is
                kept in this browser only, and every record it starts from is invented — the companies,
                the founders, the email addresses and the meetings.
              </p>
              <p style={{fontSize:13,lineHeight:1.7,color:"var(--muted)",maxWidth:640}}>
                Matching runs on a deterministic local engine rather than a language model, so the same
                team against the same candidate pool always produces the same ranking.
              </p>
              <p style={{fontSize:13,lineHeight:1.7,color:"var(--muted)",maxWidth:640}}>
                Resetting clears everything saved here and reloads the original demo data. There is no undo,
                but nothing of value can be lost.
              </p>
              <button className="mc-btn sm" style={{borderColor:"var(--spark)",color:"var(--spark)"}}
                onClick={async()=>{ if(await confirmDialog("Clear everything saved in this browser and reload the original demo data?",{okLabel:"Reset",danger:true})){ SUPA.resetDemoData(); window.location.reload(); } }}>
                Reset demo data
              </button>
            </div>
          )}
          {adminSection === "backup" && (
            <div className="mc-admsection">
              {backups===null ? (
                <div className="mc-obx-empty mc-loadtxt">{"Loading..."}</div>
              ) : backups.length===0 ? (
                <div className="mc-obx-empty">{"No backups yet."}</div>
              ) : (
                <div className="mc-admlist">
                  {backups.map(b=>(
                    <div key={b.id} className="mc-admlistrow">
                      <div style={{flex:1,minWidth:0}}>
                        <b>{new Date(b.created_at).toLocaleString("en-GB")}</b>
                        <span style={{color:'var(--faint)',marginLeft:8}}>{b.reason||"Save"} · {"Cohorts"} {b.cohortCount}{""} · {"Applicants"} {b.applicantCount}{""}</span>
                      </div>
                      <button className="mc-btn sm" disabled={restoring===b.id} onClick={()=>restoreBackup(b)}>
                        {restoring===b.id?"Restoring…":"Restore to this point"}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {adminSection === "uploads" && (
            <div className="mc-admsection">
              {fileUploads===null ? (
                <div className="mc-obx-empty mc-loadtxt">{"Loading..."}</div>
              ) : fileUploads.length===0 ? (
                <div className="mc-obx-empty">{"No files uploaded yet."}</div>
              ) : (
                <div className="mc-admlist">
                  {fileUploads.map(f=>(
                    <div key={f.id} className="mc-admlistrow">
                      <div style={{flex:1,minWidth:0}}>
                        <b>{f.filename}</b>
                        <span style={{color:'var(--faint)',marginLeft:8}}>
                          {f.division||"Unknown division"} / {f.project||"Unknown project"} · {nameOf(f.uploaded_by)||f.uploaded_by_name||"Unknown uploader"} · {new Date(f.created_at).toLocaleString("en-GB")}
                          {f.parsed_count!=null?` · ${"Recognized"} ${f.parsed_count}${""}`:""}
                        </span>
                      </div>
                      <button className="mc-btn sm" onClick={()=>downloadUploadedFile(f)}>{"Download"}</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {adminSection === "staff" && (
            <div className="mc-admsection">
              {summary.length === 0 ? (
                <div className="mc-obx-empty">{"No activity recorded yet."}</div>
              ) : (
                <>
                <input className="mc-in" style={{maxWidth:360,marginBottom:14}} placeholder={"Search staff by name"}
                  value={staffQuery} onChange={e=>setStaffQuery(e.target.value)}/>
                {filteredSummary.length === 0 ? (
                  <div className="mc-obx-empty">{`No staff matching "${staffQuery}".`}</div>
                ) : (
                <div className="mc-admtable">
                  <div className="mc-admrow mc-admhd">
                    <span>{"Name / Email"}</span><span>{"Total activity"}</span><span>{"Searches"}</span><span>{"Match requests"}</span><span>{"Last activity"}</span>
                  </div>
                  {filteredSummary.map(u => (
                    <div key={u.email} className={"mc-admrow" + (focusEmail === u.email ? " on" : "")}
                      onClick={() => { setFocusEmail(focusEmail === u.email ? null : u.email); setAdminSection("activity"); }}>
                      <span><b>{nameOf(u.email)}</b><br /><span style={{ color: "var(--faint)", fontSize: 11 }}>{u.email}</span></span>
                      <span>{u.total}</span>
                      <span>{u.search}</span>
                      <span>{u.byAction.request_match || 0}</span>
                      <span>{fmtWhen(u.lastAt)}</span>
                    </div>
                  ))}
                </div>
                )}
                </>
              )}
            </div>
          )}

          {adminSection === "activity" && (
            <div className="mc-admsection" style={{marginBottom:0}}>
              {focusEmail && (
                <div className="mc-admfilter">
                  <span>{"Showing only this person's activity"}: <b>{nameOf(focusEmail)}</b></span>
                  <button className="mc-btn sm" onClick={() => setFocusEmail(null)}>{"View all"}</button>
                </div>
              )}
              {feed.length === 0 ? (
                <div className="mc-obx-empty">{"No records."}</div>
              ) : (
                <div className="mc-admfeed">
                  <div className="mc-admfeedrow mc-admfeedhd">
                    <span>{"Time"}</span>
                    <span>{"Type"}</span>
                    <span>{"Who"}</span>
                    <span>{"Detail"}</span>
                  </div>
                  {feed.map((r, i) => (
                    <div key={i} className="mc-admfeedrow">
                      <span className="mc-admfeed-ts">{fmtWhenFull(r.created_at)}</span>
                      <span><span className={"mc-tag "+(ACTION_TONE[r.action]||"neutral")}>{ACTION_LABEL[r.action] || r.action}</span></span>
                      <span className="mc-admfeed-who">{nameOf(r.user_email)}</span>
                      <span className="mc-admfeed-detail">{r.detail ? `“${r.detail}”` : ""}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {adminSection === "mail" && (
            <div className="mc-admsection" style={{marginBottom:0}}>
              {mailTplMap === null ? (
                <div className="mc-obx-empty mc-loadtxt">{"Loading..."}</div>
              ) : (
                <div className="mc-mailtpl-grid">
                  <div className="mc-mailtpl-list">
                    {EDITABLE_MAIL_TEMPLATES.map(t => (
                      <button key={t.key} className={"mc-mailrow"+(mailTplKey===t.key?" on":"")} onClick={()=>setMailTplKey(t.key)}>
                        <div className="mc-mail-subj">{t.label}</div>
                        {mailTplMap[t.key]&&<div className="mc-mail-to"><span className="mc-tag warn">{"Edited"}</span></div>}
                      </button>
                    ))}
                  </div>
                  <div className="mc-mailtpl-edit">
                    <label className="mc-mailtpl-lbl">{"Subject"}</label>
                    <input className="mc-in" value={mailTplSubject}
                      onChange={e=>{setMailTplSubject(e.target.value);setMailTplDirty(true);}}/>
                    <label className="mc-mailtpl-lbl">{"Body (use a blank line to separate paragraphs)"}</label>
                    <textarea className="mc-in mc-mailtpl-textarea" rows={12} value={mailTplBody}
                      onChange={e=>{setMailTplBody(e.target.value);setMailTplDirty(true);}}/>
                    {EDITABLE_MAIL_TEMPLATES.find(t=>t.key===mailTplKey)?.tokens?.length>0 && (
                      <div className="mc-mailtpl-tokens">
                        {"Available tags:"} {EDITABLE_MAIL_TEMPLATES.find(t=>t.key===mailTplKey).tokens.map(t=>`{{${t}}}`).join(" · ")}
                      </div>
                    )}
                    <div className="mc-mailtpl-actions">
                      <button className="mc-btn primary sm" disabled={mailTplBusy||!mailTplDirty} onClick={saveMailTpl}>{t("act.save")}</button>
                      <button className="mc-btn sm" disabled={mailTplBusy||!mailTplMap[mailTplKey]} onClick={resetMailTpl}>{"Reset to default"}</button>
                    </div>
                    <div className="mc-mailtpl-previewlbl">{"Preview (shown with sample values)"}</div>
                    <div className="mc-maildetail-body mc-mailtpl-preview">
                      <p style={{fontWeight:700,marginBottom:10}}>{fillPreviewTokens(mailTplSubject)}</p>
                      {fillPreviewTokens(mailTplBody).split(/\n\s*\n/).map((p,i)=><p key={i}>{p}</p>)}
                      {(()=>{ const m=mailTplBody.match(/"([^"]+)"\s*button/); const ctaLabel=m?m[1]+" →":"View →";
                        return (
                          <div style={{marginTop:22}}>
                            <a href="#" onClick={e=>e.preventDefault()} style={{display:'inline-block',background:'#FF5C5C',color:'#fff',textDecoration:'none',fontWeight:700,fontSize:14,padding:'12px 22px',borderRadius:8}}>{ctaLabel}</a>
                            <div style={{fontSize:11,color:'#9AA0AA',marginTop:10,wordBreak:'break-all'}}>{"If the button doesn't open, copy this address:"}<br/>{window.location.origin}/schedule/&lt;token&gt;</div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

const STATUS_EXPLAIN = {
  "Requested": "A matching request email has been sent to the mentor, and we're waiting for the mentor to propose available times.",
  "Times proposed": "One side has proposed available times, and we're waiting for the other side to confirm one of them.",
  "Stuck": "The proposed times don't line up, so the programme team needs to coordinate directly.",
  "Scheduled": "The meeting time is confirmed and the meeting hasn't happened yet.",
  "Completed": "The meeting has finished and meeting notes have been added.",
  "Missed": "The meeting time was confirmed, but it's marked as not having actually happened (no-show, etc). This is set manually by an admin and can be reverted anytime.",
  "Cancelled": "This request has been cancelled.",
};

function onboardSeen(id){ try{ return localStorage.getItem("mc_onboard_"+id)==="1"; }catch(e){ return true; } }
function onboardMarkSeen(id){ try{ localStorage.setItem("mc_onboard_"+id,"1"); }catch(e){} }
const TourActiveContext = createContext(false);
function FirstVisitSpotlight({id,text,children}){
  const [seen,setSeen]=useState(()=>onboardSeen(id));
  const tourActive=useContext(TourActiveContext);
  if(seen||tourActive) return children;
  const dismiss=()=>{ onboardMarkSeen(id); setSeen(true); };
  return (
    <span className="mc-spotlight-wrap" onClickCapture={dismiss}>
      <span className="mc-spotlight-ring">{children}</span>
      <span className="mc-spotlight-bubble" onClick={e=>e.stopPropagation()}>
        <span>{text}</span>
        <button type="button" className="mc-spotlight-x" onClick={dismiss}>{"Got it"}</button>
      </span>
    </span>
  );
}
function OnboardChecklist({items,onDismiss}){
  return (
    <div className="mc-checklist">
      <div className="mc-checklist-h">New here? Try this order<button type="button" className="mc-checklist-close" onClick={onDismiss}>×</button></div>
      {items.map((it,i)=>(
        <div key={i} className={"mc-checklist-item"+(it.done?" done":"")}>
          <span className="mc-checklist-box">{it.done?"":i+1}</span>
          <span>{it.label}</span>
        </div>
      ))}
    </div>
  );
}
function useIdleNudge(enabled,seconds){
  const [show,setShow]=useState(false);
  useEffect(()=>{
    if(!enabled){ setShow(false); return; }
    let timer=null;
    const isBusy=()=>{
      if(document.hidden) return true;
      const el=document.activeElement;
      if(el&&(el.tagName==="INPUT"||el.tagName==="TEXTAREA"||el.isContentEditable)) return true;
      if(document.querySelector(".mc-dragover")) return true;
      return false;
    };
    const reset=()=>{
      setShow(false);
      if(timer) clearTimeout(timer);
      timer=setTimeout(()=>{ if(!isBusy()) setShow(true); },seconds*1000);
    };
    reset();
    const evs=["mousedown","keydown","scroll","touchstart","visibilitychange"];
    evs.forEach(ev=>window.addEventListener(ev,reset));
    return ()=>{ if(timer) clearTimeout(timer); evs.forEach(ev=>window.removeEventListener(ev,reset)); };
  },[enabled,seconds]);
  return [show,()=>setShow(false)];
}

function Home({alumni,cohorts,requests=[],matches=[],go,onOpenTodo}){
  const [checklistDismissed,setChecklistDismissed]=useState(()=>onboardSeen("home-checklist"));
  const tourActive=useContext(TourActiveContext);
  const totalApps=cohorts.reduce((n,c)=>n+c.applicants.length,0);
  const stats=[
    {n:alumni.length,l:t("home.stat.portfolio"),s:t("home.stat.portfolioSub")},
    {n:totalApps,l:t("home.stat.teams"),s:t("home.stat.teamsSub")},
  ];

  const needsAttn=requests.filter(r=>r.status==="Stuck").length;
  const waitingMentor=requests.filter(r=>r.status==="Requested").length;
  const waitingConfirm=requests.filter(r=>r.status==="Times proposed").length;
  const confirmed=requests.filter(r=>r.status==="Scheduled").length;
  const doneCount=requests.filter(r=>r.status==="Completed").length;
  const inProgress=needsAttn+waitingMentor+waitingConfirm;

  const known=new Set(DIVISIONS.map(normDiv));
  const orphanCs=cohorts.filter(c=>c.id!=='portfolio'&&c.id!=='mentor'&&!known.has(normDiv(c.division)));
  const divStats=[
    ...DIVISIONS.map(d=>{
      const cs=cohorts.filter(c=>normDiv(c.division)===normDiv(d));
      const teamCount=cs.reduce((n,c)=>n+c.applicants.length,0);
      return {division:d,teamCount,projectCount:cs.length};
    }),
    {division:UNASSIGNED_DIVISION,teamCount:orphanCs.reduce((n,c)=>n+c.applicants.length,0),projectCount:orphanCs.length},
  ].filter(s=>s.teamCount>0).sort((a,b)=>b.teamCount-a.teamCount);

  const now=Date.now();
  const upcoming=requests
    .filter(r=>r.status==="Scheduled"&&r.finalSlot)
    .map(r=>({...r,ts:new Date(String(r.finalSlot).replace(" ","T")+"+09:00").getTime()}))
    .filter(r=>r.ts>=now)
    .sort((a,b)=>a.ts-b.ts);
  const weekMs=7*24*60*60*1000;
  const upcomingThisWeek=upcoming.filter(r=>r.ts<=now+weekMs).length;

  const dayMs=24*60*60*1000;
  const daysSince=r=>Math.floor((now-new Date(r.updatedTs||r.createdTs||now).getTime())/dayMs);
  const STALE_DAYS=4;
  const staleMentor=requests.filter(r=>r.status==="Requested"&&daysSince(r)>=STALE_DAYS)
    .map(r=>({...r,days:daysSince(r)})).sort((a,b)=>b.days-a.days);
  const staleConfirm=requests.filter(r=>r.status==="Times proposed"&&daysSince(r)>=STALE_DAYS)
    .map(r=>({...r,days:daysSince(r)})).sort((a,b)=>b.days-a.days);
  const overdueMeetings=requests.filter(r=>r.status==="Scheduled"&&r.finalSlot
    &&new Date(String(r.finalSlot).replace(" ","T")+"+09:00").getTime()<now)
    .map(r=>({...r,days:Math.floor((now-new Date(String(r.finalSlot).replace(" ","T")+"+09:00").getTime())/dayMs)}))
    .sort((a,b)=>b.days-a.days);
  const actionItems=[
    ...requests.filter(r=>r.status==="Stuck").map(r=>({r,kind:'Needs coordination',emoji:'',detail:'The programme team has to arrange this one directly',urgent:true})),
    ...overdueMeetings.map(r=>({r,kind:'Notes missing',emoji:'',detail:`${r.days} days since the meeting, still no notes`,urgent:r.days>=7})),
    ...staleMentor.map(r=>({r,kind:'Mentor not responding',emoji:'',detail:`${r.days} days since the request, no reply`,urgent:r.days>=7})),
    ...staleConfirm.map(r=>({r,kind:'Time not confirmed',emoji:'',detail:`${r.days} days since times were proposed, nothing confirmed`,urgent:r.days>=7})),
  ].sort((a,b)=>(b.urgent?1:0)-(a.urgent?1:0));

  return (
    <div className="mc-home">
      <div className="mc-hero">
        <img src={LOGO} className="mc-herologo" alt=""/>
        <div className="mc-hero-row">
          <h1>{t("home.heroTitle")}</h1>
          <div className="mc-hero-sub">{t("home.heroSub")}</div>
          <div className="mc-demobar mc-herodemo">
            <span className="mc-demopill">DEMO</span>
            <span>
              <b>Every company, person, email address and meeting in this console is invented.</b>{" "}
              Matching runs on a deterministic local engine — no language model is called, and nothing
              leaves your browser. Emails are written to a local outbox rather than sent.
            </span>
          </div>
        </div>
        <div className="mc-hero-cta">
          <FirstVisitSpotlight id="home-start-matching" text="Start here. Pick one applicant team and the console ranks the ten mentors that fit it best.">
            <button className="mc-cta" onClick={()=>go('matching')}>START MATCHING →</button>
          </FirstVisitSpotlight>
          <MiniHelp topic={MINI_TOPICS.homeStartMatching}/>
        </div>
      </div>
      {requests.length===0&&matches.length===0&&!checklistDismissed&&!tourActive&&(
        <OnboardChecklist onDismiss={()=>{onboardMarkSeen("home-checklist");setChecklistDismissed(true);}} items={[
          {label:"Press START MATCHING and pick a team",done:false},
          {label:"Open one of the ten ranked mentors",done:false},
          {label:"Send a meeting request (REQUEST MATCH)",done:requests.length>0},
        ]}/>
      )}
      <div className="mc-stats">
        {stats.map(s=>(
          <div className="mc-stat" key={s.l}>
            <div className="n">{s.n}</div>
            <div className="l">{s.l}</div>
            <div className="s">{s.s}</div>
          </div>
        ))}
      </div>

      {actionItems.length>0&&(()=>{
        const picList=actionItems.slice(0,8).map(a=>picContactsDisplay(a.r));
        const sharedPic=picList.every(p=>p===picList[0])?picList[0]:null;
        return (
        <div className="mc-actions">
          <div className="mc-actions-h">{t("home.actions.h")} <span className="mc-actions-count">{actionItems.length}{t("home.actions.count")}</span>
            {sharedPic&&<span className="mc-actions-sharedpic">{t("home.actions.pic")} {sharedPic}</span>}</div>
          <div className="mc-actions-list">
            {actionItems.slice(0,8).map((a,i)=>(
              <div key={a.r.id+':'+a.kind} className="mc-actions-item" onClick={()=>onOpenTodo?onOpenTodo(a.r.id):go('scheduling')}>
                <span className="mc-actions-emoji">{a.emoji}</span>
                <div className="mc-actions-body">
                  <div className="mc-actions-kind">{a.kind} · {a.r.menteeCompany}↔{a.r.mentorCompany}</div>
                  <div className="mc-actions-detail">{a.detail}</div>
                  {!sharedPic&&<div className="mc-actions-pic">{t("home.actions.pic")} {picContactsDisplay(a.r)}</div>}
                </div>
              </div>
            ))}
          </div>
          {actionItems.length>8&&(
            <button type="button" className="mc-actions-more" onClick={()=>go('scheduling')}>
              {`${actionItems.length-8} more — see all in MEETINGS →`}
            </button>
          )}
        </div>
        );
      })()}

      <div className="mc-homegrid">
        <div className="mc-homecard" onClick={()=>go('scheduling')}>
          <div className="mc-homecard-h">{t("home.card.inProgress")}</div>
          <div className="mc-homecard-n">{inProgress}</div>
          <div className="mc-homecard-b">
            <span>{t("home.card.waitMentor")} {waitingMentor}</span>
            <span>{t("home.card.waitConfirm")} {waitingConfirm}</span>
            {needsAttn>0&&<span className="warn">{t("home.card.needCoord")} {needsAttn}</span>}
          </div>
        </div>
        <div className="mc-homecard" onClick={()=>go('scheduling')}>
          <div className="mc-homecard-h">{t("home.card.done")}</div>
          <div className="mc-homecard-n">{confirmed+doneCount}</div>
          <div className="mc-homecard-b">
            <span>{t("home.card.timeConfirmed")} {confirmed}</span>
            <span>{t("home.card.meetingDone")} {doneCount}</span>
          </div>
        </div>
        <div className="mc-homecard" onClick={()=>go('scheduling')}>
          <div className="mc-homecard-h">{t("home.card.upcoming")}</div>
          <div className="mc-homecard-n">{upcoming.length}</div>
          <div className="mc-homecard-b" style={{marginTop:0,marginBottom:upcoming.length?8:0}}>
            <span>{t("home.card.thisWeek")} {upcomingThisWeek}{t("home.actions.count")}</span>
          </div>
          {upcoming.length===0
            ? <div className="mc-homecard-empty">{t("home.card.noUpcoming")}</div>
            : <div className="mc-homecard-divs">
                {upcoming.slice(0,5).map(r=>(
                  <div key={r.id} className="mc-homecard-divrow">
                    <span className="mc-homecard-divname">{r.menteeCompany}↔{r.mentorCompany}</span>
                    <span className="mc-homecard-divn">{slotLabel(r.finalSlot)}</span>
                  </div>
                ))}
              </div>}
        </div>
        <div className="mc-homecard" onClick={()=>go('teamlist')}>
          <div className="mc-homecard-h">{t("home.card.byDivision")}</div>
          {divStats.length===0
            ? <div className="mc-homecard-empty">{t("home.card.noTeams")}</div>
            : <div className="mc-homecard-divs">
                {divStats.slice(0,5).map(s=>(
                  <div key={s.division} className="mc-homecard-divrow">
                    <span className="mc-homecard-divname">{s.division}</span>
                    <span className="mc-homecard-divn">{s.projectCount} {s.projectCount===1?"project":"projects"} · {s.teamCount} {s.teamCount===1?"team":"teams"}</span>
                  </div>
                ))}
              </div>}
        </div>
      </div>
    </div>
  );
}

/* ============================ directory ============================ */
function LabeledText({ text }) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const parts = raw.split(/\n?\[([^\]\n]{1,40})\]\n/).filter(x => x !== undefined);
  if (parts.length <= 1) return <div className="mc-long" style={{whiteSpace:'pre-line'}}>{raw}</div>;
  const out = [];
  if (parts[0] && parts[0].trim()) out.push(<div key="__lead" className="mc-long" style={{whiteSpace:'pre-line'}}>{parts[0].trim()}</div>);
  for (let i = 1; i < parts.length; i += 2) {
    const label = (parts[i] || "").trim();
    const body = (parts[i + 1] || "").trim();
    if (!body) continue;
    out.push(
      <div key={label + i} className="mc-sublabelblock">
        <div className="mc-sublabel">{label}</div>
        <div className="mc-long" style={{whiteSpace:'pre-line'}}>{body}</div>
      </div>
    );
  }
  return <>{out}</>;
}

function DirDetail({rec,kind,onSave,sorted,sortState,onSort,alumMatches,appMatches,getEntries,addNote,deleteNote,summary}){
  const [dtab,setDtab]=useState('summary');
  useEffect(()=>{ setDtab('summary'); },[rec.id]);
  const [noteEdit,setNoteEdit]=useState(null);   // {appId,alumId,appCompany,alumCompany} | null
  const [noteDraft,setNoteDraft]=useState("");
  const openNote=(appId,alumId,appCompany,alumCompany)=>{ setNoteDraft(""); setNoteEdit({appId,alumId,appCompany,alumCompany}); };
  const addEntry=()=>{ if(noteEdit&&addNote&&noteDraft.trim()){ addNote(noteEdit.appId,noteEdit.alumId,noteDraft); setNoteDraft(""); } };
  const [edit,setEdit]=useState(false);
  const [f,setF]=useState(null);
  useEffect(()=>{ if(kind==='applicant'&&onSort&&!sorted&&sortState!=='loading'&&sortState!=='error') onSort(rec); },[rec.id]);   // verbatim re-bucket on expand
  const derivedSite=siteFromEmail(rec.email);
  const start=()=>{setF({company:rec.company||"",ceo:rec.ceo||"",sector:(rec.sector||[]).join(", "),detail:rec.detail||"",
    problem:rec.problemLong||rec.problemFull||rec.problem||"",
    solution:rec.solutionLong||rec.solutionFull||rec.solution||"",
    target:rec.targetLong||rec.targetFull||rec.target||"",
    history:rec.historyFull||rec.history||"",
    website:rec.website!=null?rec.website:derivedSite,helpWanted:(rec.helpWanted||[]).join(", "),tips:!!rec.tips,irDeck:rec.irDeck||"",
    taxMajor:(rec.industryTax&&rec.industryTax.major)||"", taxSub:((rec.industryTax&&rec.industryTax.sub)||[]).join(", "),
    taxTech:recTech(rec).join(", "), vertical:(rec.vertical||[]).join(", "),
    exited:!!rec.exited,writeOff:!!rec.writeOff,
    expReal:rec.expReal||"",adviseReal:(rec.adviseReal||[]).join(", "),irText:rec.irText||""});setEdit(true);};
  const set=(k,v)=>setF(s=>({...s,[k]:v}));
  const save=()=>{
    const prob=f.problem.trim(), sol=f.solution.trim(), tar=f.target.trim(), his=f.history.trim();
    const patch={company:f.company.trim()||rec.company, ceo:f.ceo.trim(),
      sector:f.sector.split(/[,·]/).map(s=>s.trim()).filter(Boolean),
      detail:f.detail.trim(),
      // write the edit to every field the display reads, so the change actually shows and matching uses it
      problem:prob, problemFull:prob, problemLong:"",
      solution:sol, solutionFull:sol, solutionLong:"",
      target:tar, targetFull:tar, targetLong:"",
      history:his, historyFull:his,
      website:f.website.trim()};
    const tm=(f.taxMajor||"").trim();
    const tsub=(f.taxSub||"").split(/[,·/]/).map(x=>x.trim()).filter(Boolean);
    const ttech=(f.taxTech||"").split(/[,/]/).map(x=>x.trim()).filter(Boolean);
    patch.industryTax = tm ? { ...(rec.industryTax||{}), major:tm, sub:tsub, tech:ttech } : null;
    patch.vertical = (f.vertical||"").split(/[,;]/).map(x=>x.trim()).filter(Boolean);
    if(kind==='alum'){
      patch.tips=f.tips; patch.irDeck=f.irDeck.trim();
      patch.exited=!!f.exited; patch.writeOff=!!f.writeOff;
      patch.expReal=(f.expReal||"").trim();
      patch.adviseReal=(f.adviseReal||"").split(/[,;]/).map(s=>s.trim()).filter(Boolean);
      patch.irText=(f.irText||"").trim();
    }
    else { patch.helpWanted=f.helpWanted.split(/[,·]/).map(s=>normalizeTopic(s.trim())).filter(Boolean); patch.helpVerified=patch.helpWanted.length>0; }
    onSave(patch); setEdit(false);
  };
  if(edit){
    return (
      <div className="mc-direct">
        <div className="mc-in2">
          <FormField label={"Company name"} required>
            <input className="mc-in" placeholder={"e.g. Northgate Signal"} value={f.company} onChange={e=>set('company',e.target.value)}/>
          </FormField>
          <FormField label={"CEO name"}>
            <input className="mc-in" value={f.ceo} onChange={e=>set('ceo',e.target.value)}/>
          </FormField>
        </div>
        <div className="mc-in2">
          <FormField label={"Industry category"}>
            <select className="mc-in" value={f.taxMajor} onChange={e=>set('taxMajor',e.target.value)}>
              <option value="">{"(unclassified)"}</option>
              {INDUSTRY_MAJORS.map(m=><option key={m} value={m}>{m}</option>)}
            </select>
          </FormField>
          <FormField label={"Sub-category"}>
            <input className="mc-in" list="mc-taxsub-list" placeholder={"Comma-separated"}
              value={f.taxSub} onChange={e=>set('taxSub',e.target.value)}/>
            <datalist id="mc-taxsub-list">
              {(INDUSTRY_TAX[f.taxMajor]||[]).map(x=><option key={x} value={x}/>)}
            </datalist>
          </FormField>
        </div>
        <div className="mc-in2">
          <FormField label={"Technology used"}>
            <input className="mc-in" list="mc-tech-list" placeholder={"e.g. AI agents — the means, not the industry"}
              value={f.taxTech} onChange={e=>set('taxTech',e.target.value)}/>
            <datalist id="mc-tech-list">{INDUSTRY_TECH.map(x=><option key={x} value={x}/>)}</datalist>
          </FormField>
          <FormField label={"What they actually do"}>
            <input className="mc-in" placeholder={"e.g. jewelry design automation — more specific than the category"}
              value={f.vertical} onChange={e=>set('vertical',e.target.value)}/>
          </FormField>
        </div>
        <FormField label={"Free tags"}>
          <input className="mc-in" placeholder={"Comma-separated · legacy tags collected from the web"} value={f.sector} onChange={e=>set('sector',e.target.value)}/>
        </FormField>
        <FormField label={"Website"}>
          <input className="mc-in" placeholder="https://..." value={f.website} onChange={e=>set('website',e.target.value)}/>
        </FormField>
        <FormField label={"Overview"}>
          <textarea className="mc-in" rows="4" placeholder={"Directory-only, detailed web-sourced description"} value={f.detail} onChange={e=>set('detail',e.target.value)}/>
        </FormField>
        <FormField label={"Problem being solved"}>
          <textarea className="mc-in" rows="3" value={f.problem} onChange={e=>set('problem',e.target.value)}/>
        </FormField>
        <FormField label={"Solution description"}>
          <textarea className="mc-in" rows="3" value={f.solution} onChange={e=>set('solution',e.target.value)}/>
        </FormField>
        <FormField label={"Target customer"}>
          <input className="mc-in" value={f.target} onChange={e=>set('target',e.target.value)}/>
        </FormField>
        <FormField label={"Experience / background"}>
          <textarea className="mc-in" rows="3" value={f.history} onChange={e=>set('history',e.target.value)}/>
        </FormField>
        {kind==='alum'?(<>
          <FormField label={"Status"}>
            <div className="mc-in2"><label className="mc-tg" style={{alignSelf:'center'}}><input type="checkbox" checked={f.tips} onChange={e=>set('tips',e.target.checked)}/>{"TIPS selected"}</label>
              <label className="mc-tg" style={{alignSelf:'center'}}><input type="checkbox" checked={f.exited} onChange={e=>set('exited',e.target.checked)}/>{"Exit/Acquired"}</label>
              <label className="mc-tg" style={{alignSelf:'center'}}><input type="checkbox" checked={f.writeOff} onChange={e=>set('writeOff',e.target.checked)}/>{"Write-off team"}</label></div>
          </FormField>
          <div className="mc-realhdr">{"Verified data · reflected in matching immediately"}</div>
          <FormField label={"Verified experience / track record"}>
            <textarea className="mc-in" rows="3" placeholder={"Founder/team's actual field, expertise, stages — used as the basis for the 'experience' score"} value={f.expReal} onChange={e=>set('expReal',e.target.value)}/>
          </FormField>
          <FormField label={"Verified topics they can advise on"}>
            <input className="mc-in" placeholder={"Comma-separated"} value={f.adviseReal} onChange={e=>set('adviseReal',e.target.value)}/>
          </FormField>
          <FormField label={"IR material text"}>
            <textarea className="mc-in" rows="4" placeholder={"Paste the actual problem/solution/target/traction content from the IR deck to use it as matching evidence"} value={f.irText} onChange={e=>set('irText',e.target.value)}/>
          </FormField>
        </>):(
          <FormField label={"Areas they want help with"}>
            <input className="mc-in" placeholder={"Comma-separated, auto-categorized"} value={f.helpWanted} onChange={e=>set('helpWanted',e.target.value)}/>
          </FormField>
        )}
        <div style={{display:'flex',gap:8,marginTop:4}}>
          <button className="mc-btn sm" style={{borderColor:'var(--spark)',color:'#fff',background:'var(--spark)'}} onClick={save}>{t("act.save")}</button>
          <button className="mc-btn sm" onClick={()=>setEdit(false)}>{t("act.cancel")}</button>
        </div>
      </div>
    );
  }
  const P=k=>kind==='alum'?<Prov k={(rec.prov||{})[k]}/>:null;
  const site=rec.website!=null&&rec.website!==""?rec.website:derivedSite;
  const siteLabel=site?site.replace(/^https?:\/\//,'').replace(/\/$/,''):"";
  return (
    <div className="mc-direct">
     <div className="mc-detailgrid">
      <div className="mc-detail-main">
      <div className="mc-dmeta">
        {kind==='alum'&&<span className="mc-dmeta-i">{BRAND} <b>Batch {rec.batch}</b></span>}
        {rec.tips&&<span className="mc-chip" style={{background:'rgba(63,182,139,.14)',borderColor:'rgba(63,182,139,.3)',color:'var(--green)',fontSize:11}}>{"TIPS selected"}</span>}
        {rec.exited&&<span className="mc-tag neutral">EXIT</span>}
        {rec.writeOff&&<span className="mc-tag danger">WRITE OFF</span>}
        {kind==='applicant'&&<span className="mc-dmeta-i">{"Cohort"} <b>{rec._cohort}</b></span>}
        {site?<a className="mc-weblink" href={site} target="_blank" rel="noreferrer">{siteLabel} </a>:<span className="mc-dmeta-i" style={{color:'var(--faint)'}}>{"No website"}</span>}
      </div>
      <div className="mc-chips">{(displaySector(rec).length?displaySector(rec):["Uncategorized"]).map(s=><span key={s} className="mc-chip sec">{s}</span>)}
        {recTech(rec).map(s=><span key={s} className="mc-chip tech" title={"Technology used"}>{s}</span>)} {P('sector')}</div>
      {(()=>{
        const matchesForStat = kind==='alum' ? alumMatches : appMatches;
        const noteCount = matchesForStat&&getEntries ? matchesForStat.reduce((n,m)=>n+getEntries(m.applicantId,m.alumId).length,0) : 0;
        return (
          <div className="mc-mailstatline" style={{margin:'2px 0 0'}}>
            <div className="stat"><b>{(matchesForStat||[]).length}</b><span>{kind==='alum'?'Mentoring matches':'Mentor matches'}</span></div>
            <div className="stat"><b>{noteCount}</b><span>{'Meeting notes'}</span></div>
            {kind==='alum'&&<div className="stat"><b>{rec.batch??'—'}</b><span>Batch</span></div>}
          </div>
        );
      })()}
      <div className="mc-mailtabs" style={{marginTop:14}}>
        {[['summary','Summary'],['probsol','Problem & Solution'],['target','Target Audience'],['exp','Experience & Advisory'],['contact','Contact']].map(([k,l])=>(
          <button key={k} className={"mc-mailtabs-b"+(dtab===k?" on":"")} onClick={()=>setDtab(k)}>{l}</button>
        ))}
      </div>
      {dtab==='summary'&&(()=>{
        const blocks=[];
        const push=(label,text,opts)=>{
          const t=(typeof text==='string')?text.trim():'';
          if(!t) return;
          blocks.push(
            <div className="mc-field" key={label}>
              <div className="lab">{label}{opts&&opts.tag?<span className="mc-webtag" style={{marginLeft:6}}>{opts.tag}</span>:null}</div>
              <LabeledText text={t}/>
            </div>
          );
        };
        const sm=summary||{};
        push("One-liner", rec.oneliner);
        push("Overview", rec.detail, {tag:"Web"});
        if(rec.detail&&Array.isArray(rec.researchSources)&&rec.researchSources.length>0){
          blocks.push(
            <div key="__sources" style={{marginTop:-6,marginBottom:10,fontSize:11,color:'var(--faint)',lineHeight:1.7}}>
              {"Sources"}{' · '}
              {rec.researchSources.map((u,i)=><span key={u+i}>{i>0&&' · '}<a href={u} target="_blank" rel="noreferrer" style={{color:'var(--blue)'}}>{String(u).replace(/^https?:\/\//,'').split('/')[0]}</a></span>)}
            </div>
          );
        }
        push("What they do", sm.head, {tag:"Summary"});
        push("Problem, summarised", sm.prob, {tag:"Summary"});
        push("Solution, summarised", sm.sol, {tag:"Summary"});
        push("Target, summarised", sm.tar, {tag:"Summary"});

        const noSummary=!sm.head&&!sm.prob&&!sm.sol&&!sm.tar;
        if(noSummary){
          const best=pickBest(rec.solutionLong,rec.solutionFull,rec.problemLong,rec.problemFull);
          if(best && best!==rec.detail && best.trim().length>60) push("Business description", best, {tag:"Source"});
        }
        const hasAny=blocks.length>0;
        const raws=[
          ["Application text", rec.uploadedText],
          ["IR material text", rec.irText],
          ["Meeting notes", rec.driveNoteText],
        ].filter(([,v])=>String(v||"").trim());

        return (
          <>
            {blocks}
            {noSummary&&(
              <div style={{marginTop:hasAny?12:0,fontSize:12,color:'var(--faint)',lineHeight:1.7}}>
                {"No summary yet — run \"Prepare matching data\" on the MATCHING screen to fill in the problem, solution and target summaries here."}
              </div>
            )}
            {raws.map(([label,text])=>(
              <details key={label} style={{marginTop:12}}>
                <summary style={{cursor:'pointer',fontSize:12,fontWeight:700,color:'var(--muted)'}}>
                  {label} {`(${String(text).length.toLocaleString()} chars)`}
                </summary>
                <div style={{marginTop:6}}><LabeledText text={text}/></div>
              </details>
            ))}
            {!hasAny&&!raws.length&&(
              <div className="mc-empty" style={{height:'auto',padding:'32px 0'}}>{"No information has been added yet."}</div>
            )}
          </>
        );
      })()}
      {kind==='applicant'&&sortState==='loading'&&<div style={{fontSize:11,color:'var(--ai)'}}>{"Sorting the original text into fields…"}</div>}
      {dtab==='probsol'&&(<>
      <div className="mc-field"><div className="lab">{"Problem"} {P('problem')} {rec.problemLong&&<span className="mc-webtag">{"Web detail"}</span>}{kind==='applicant'&&sorted&&<span className="mc-webtag" style={{color:'var(--ai)',borderColor:'rgba(59,142,240,.3)'}}>{"From original text"}</span>}</div><div className="mc-long">{pickBest(kind==='applicant'&&sorted&&sorted.problem,rec.problemLong,rec.problemFull,rec.problem)||'—'}</div></div>
      <div className="mc-field"><div className="lab">{"Solution"} {P('solution')} {rec.solutionLong&&<span className="mc-webtag">{"Web detail"}</span>}</div><div className="mc-long">{pickBest(kind==='applicant'&&sorted&&sorted.solution,rec.solutionLong,rec.solutionFull,rec.solution)||'—'}</div></div>
      </>)}
      {dtab==='target'&&(
      <div className="mc-field"><div className="lab">{"Target Audience"} {P('target')} {rec.targetLong&&<span className="mc-webtag">{"Web detail"}</span>}</div><div className="mc-long">{pickBest(kind==='applicant'&&sorted&&sorted.target,rec.targetLong,rec.targetFull,rec.target)||'—'}</div></div>
      )}
      {dtab==='exp'&&(
      <div className="mc-field"><div className="lab">{"Experience"} {kind==='alum'&&rec.expReal&&<span className="mc-webtag" style={{color:'var(--green)',borderColor:'color-mix(in srgb, var(--c-green) 36%, transparent)',background:'var(--green-soft)'}}>{"Verified"}</span>}</div>
        {(()=>{const v=pickBest(kind==='alum'&&rec.expReal,kind==='applicant'&&sorted&&sorted.history,rec.historyFull,rec.history); return v?<LabeledText text={v}/>:<div className="mc-long">—</div>;})()}
        {kind==='alum'&&((rec.adviseReal&&rec.adviseReal.length)?rec.adviseReal:(rec.adviseTopics||[])).length>0&&<div style={{marginTop:7}}><span style={{color:'var(--faint)',fontSize:11}}>{"Topics they can advise on"}{rec.adviseReal&&rec.adviseReal.length?' (verified)':''} · </span><div className="mc-chips" style={{display:'inline-flex',marginLeft:2}}>{((rec.adviseReal&&rec.adviseReal.length)?rec.adviseReal:rec.adviseTopics).map(t=><span key={t} className="mc-chip">{t}</span>)}</div></div>}
        {kind==='alum'&&rec.irText&&<div style={{marginTop:7,fontSize:11,color:'var(--green)'}}>{"IR material text entered — used as matching evidence"}</div>}
        {kind==='applicant'&&(
          <div style={{marginTop:7}}>
            <span style={{color:'var(--faint)',fontSize:11}}>{"Areas they want help with"} · </span>
            {(rec.helpWanted&&rec.helpWanted.length)
              ? <div className="mc-chips" style={{display:'inline-flex',marginLeft:2}}>{rec.helpWanted.map(h=><span key={h} className="mc-chip">{h}</span>)}</div>
              : <span style={{fontSize:12,color:'var(--faint)'}}>—</span>}
          </div>
        )}
        {kind==='applicant'&&rec.irDeckUrl&&<div style={{marginTop:7}}><a href={rec.irDeckUrl} target="_blank" rel="noreferrer" style={{fontSize:12,color:'var(--ai)',fontWeight:600}}>{"View original application PDF"} →</a></div>}
        {kind==='applicant'&&(rec.foundedDate||rec.traction)&&(
          <div style={{marginTop:9,paddingTop:9,borderTop:'1px solid var(--line)'}}>
            {rec.foundedDate&&<div style={{fontSize:12,color:'var(--faint)',marginBottom:4}}>{"Founded"}: {rec.foundedDate}</div>}
            {rec.traction&&<div><div className="lab">Traction</div><LabeledText text={rec.traction}/></div>}
          </div>
        )}
        {kind==='applicant'&&(rec.interviewGrade||rec.interviewSummary||rec.interviewNotable)&&(
          <div style={{marginTop:9,paddingTop:9,borderTop:'1px solid var(--line)'}}>
            <div className="lab">{"1st-round interview"} {rec.interviewGrade&&<span className="mc-webtag">Grade {rec.interviewGrade}</span>}</div>
            {rec.interviewSummary&&<LabeledText text={rec.interviewSummary}/>}
            {rec.interviewNotable&&<div style={{marginTop:6,fontSize:12,color:'var(--faint)'}}>{"Notable"}: {rec.interviewNotable}</div>}
            {(rec.sideJob||rec.weeklyHours)&&<div style={{marginTop:6,fontSize:12,color:'var(--faint)'}}>{"Side job"}: {rec.sideJob||'—'}{rec.weeklyHours?` · ${rec.weeklyHours}`:''}</div>}
          </div>
        )}
      </div>
      )}
      {dtab==='contact'&&(
      <div className="mc-field"><div className="lab">{"CEO / Contact"} {kind==='alum'&&<Prov k="real"/>}</div>
        <div>{rec.ceo||'—'}{rec.gender?` · ${rec.gender}`:''}</div>
        <div className="mc-contactrows">
          <div className="mc-contactrow">
            <span className="k">{"Email"}</span>
            <span className="mc-mono v">{rec.email||'—'}</span>
            {rec.email&&<button className="mc-copybtn" title={"Copy email"} onClick={()=>copyToClipboard(rec.email,"Email")}>⧉</button>}
          </div>
          <div className="mc-contactrow">
            <span className="k">{"Phone"}</span>
            <span className="mc-mono v">{rec.phone||'—'}</span>
            {rec.phone&&<button className="mc-copybtn" title={"Copy phone number"} onClick={()=>copyToClipboard(rec.phone,"Phone number")}>⧉</button>}
          </div>
        </div>
      </div>
      )}
      {(()=>{
        const matches = kind==='alum' ? alumMatches : appMatches;
        if(!matches||!matches.length) return null;
        return (
          <div className="mc-field">
            <div className="lab">{kind==='alum'?'Mentoring matches':'Mentor matches'} · {`${matches.length}`}</div>
            <ul className="mc-matchlist2">
              {matches.map((m,i)=>{
                const hasNotes = getEntries&&getEntries(m.applicantId,m.alumId).length>0;
                return (
                  <li key={i}>
                    <span className="nm">
                      {kind==='applicant'&&<span className="ok">✓</span>}
                      <b>{kind==='alum'?m.applicantCompany:m.alumCompany}</b>
                      {kind==='alum'&&m.applicantBatch!=null&&<span className="mc-mono"> · B{m.applicantBatch}</span>}
                      {kind==='applicant'&&' matched with a mentor'}
                    </span>
                    <span className="mc-matchwhen">{fmtTs(m.ts)}</span>
                    <button className="mc-notebtn" onClick={()=>openNote(m.applicantId,m.alumId,m.applicantCompany,m.alumCompany)}>Notes{hasNotes?' •':''}</button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })()}
      {noteEdit&&(()=>{
        const entries=getEntries?getEntries(noteEdit.appId,noteEdit.alumId):[];
        return (
        <div className="mc-noteoverlay" onClick={()=>setNoteEdit(null)}>
          <div className="mc-notebox" onClick={e=>e.stopPropagation()}>
            <div className="mc-notehd">{"Meeting notes"} · <b>{noteEdit.alumCompany}</b> <span style={{color:'var(--faint)'}}>↔</span> <b>{noteEdit.appCompany}</b></div>
            <div className="mc-notesub">{"This is the shared meeting notes for this mentor–mentee match. Each note is timestamped, and the same record shows up from either company's card."}</div>
            {entries.length===0
              ? <div className="mc-noteempty">{"No meeting notes yet. Leave the first one below."}</div>
              : <div className="mc-notelist">
                  {entries.map((en,i)=>(
                    <div key={i} className="mc-noteentry">
                      <div className="mc-noteentry-hd">
                        <span className="mc-noteentry-date">{en.ts?fmtTs(en.ts):'No date recorded'}</span>
                        {en.source==="auto"&&<span className="mc-nvbadge">Auto-generated</span>}
                      </div>
                      {en.audio ? <audio className="mc-noteaudio" controls src={en.audio}/> : <div className="mc-noteentry-body">{en.text}</div>}
                      {en.ffSummary&&(
                        <details className="mc-ffdet">
                          <summary>Show the full summary</summary>
                          <div className="mc-fftext">{en.ffSummary}</div>
                        </details>
                      )}
                      {en.ffUrl&&<a href={en.ffUrl} target="_blank" rel="noopener noreferrer" className="mc-fflink">Open the full transcript</a>}
                    </div>
                  ))}
                </div>}
            <div className="mc-notenew">
              <div className="mc-notenew-lbl">
                {entries.length>0 ? "Add a note" : "Write meeting notes"}
                <span className="mc-noteentry-date" style={{fontWeight:500}}>
                  {entries.length>0
                    ? " · existing notes are kept; this is appended as a new entry"
                    : " · once saved, a note cannot be deleted"}
                </span>
              </div>
              <textarea className="mc-in" rows="6" autoFocus
                placeholder={entries.length>0?"Anything to add — follow-ups, commitments, open questions…":"Date, what was discussed, what happens next…"}
                value={noteDraft} onChange={e=>setNoteDraft(e.target.value)}/>
            </div>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:4}}>
              <button className="mc-btn sm" onClick={()=>setNoteEdit(null)}>{t("act.close")}</button>
              <button className="mc-btn sm" disabled={!noteDraft.trim()} style={{borderColor:'var(--c-green)',color:'#fff',background:'var(--c-green)',opacity:noteDraft.trim()?1:.45,cursor:noteDraft.trim()?'pointer':'default'}} onClick={addEntry}>+ Add note</button>
              <MiniHelp topic={MINI_TOPICS.addNote}/>
            </div>
          </div>
        </div>
        );
      })()}
      <button className="mc-btn sm" style={{marginTop:4,alignSelf:'flex-start'}} onClick={start}>{t("act.edit")}</button>
      </div>
      {kind==='alum'&&rec.driveNoteText&&(
        <div className="mc-news" style={{marginTop:10}}>
          <div className="mc-news-head">
            <span className="mc-news-title">{"Meeting note (Google Drive)"}</span>
            {rec.driveNoteUrl&&<a href={rec.driveNoteUrl} target="_blank" rel="noreferrer" className="mc-news-all" style={{marginLeft:'auto'}}>{"Open doc "}</a>}
          </div>
          <div style={{fontSize:12,color:'var(--muted)',whiteSpace:'pre-wrap',maxHeight:220,overflowY:'auto',padding:'4px 2px'}}>{rec.driveNoteText}</div>
        </div>
      )}
     </div>
    </div>
  );
}
function normalizeCompanyKey(name){
  return String(name||"").replace(/\b(inc|llc|ltd|limited|corp|co)\b\.?/gi,"").replace(/[\s.,&·-]/g,"").toLowerCase().trim();
}
const INVEST_STATUS_LABEL={live:"Active",writeoff:"Written off"};
function InvestStatusBadge({invest}){
  if(!invest) return null;
  const off=invest.status==="writeoff";
  const title=`Investment status · ${invest.statusLabel||INVEST_STATUS_LABEL[invest.status]||invest.status}${invest.note?` (${invest.note})`:""}`;
  return off
    ? <span className="mc-tag danger" title={title}>Write-off</span>
    : <span className="mc-tag info" title={title}>{t("st.active")}</span>;
}
function Directory({alumni,cohorts,editAlum,updateApplicant,focus,clearFocus,matchesForAlum,matchesForApplicant,alumById,matches,resetAll,getEntries,addNote,deleteNote,userEmail,userName,isAdmin,investStatusFor,onBackToMatching,summaries}){
  const [confirmReset,setConfirmReset]=useState(false);
  const isGrounded=(a)=>!!(a.expReal||a.irText||(a.adviseReal&&a.adviseReal.length)||(a.prov&&a.prov.problem==='real'));
  const [q,setQ]=useState("");
  useEffect(()=>{
    if(!userEmail) return;
    const text=(q||"").trim();
    if(!text) return;
    const t=setTimeout(()=>SUPA.logActivity(userEmail,userName,"search_directory",text),1200);
    return ()=>clearTimeout(t);
    // eslint-disable-next-line
  },[q]);
  const [open,setOpen]=useState(null);
  const [sorted,setSorted]=useState({});              // {id:{problem,solution,target,history}} verbatim re-bucketed
  const [sortState,setSortState]=useState({});        // {id:'loading'|'error'|'done'}
  // Persist verbatim re-sort across reloads (per-viewer). Load on mount; save (debounced) on change.
  const [dirHydrated,setDirHydrated]=useState(false);
  useEffect(()=>{
    let go=true;
    (async()=>{
      try{
        if(SUPA.storageReady){
          const soShared=await SUPA.fetchSortedCache();
          if(go && Object.keys(soShared).length) setSorted(prev=>({...prev,...soShared}));
        }
      }catch(e){}
      if(go) setDirHydrated(true);
    })();
    return ()=>{go=false;};
  },[]);
  // "Reorganise fields". One question on the application form asked two things
  // at once — what problem customers have, and what market the team is going
  // after — so the answers arrive mixed together in the problem field. This
  // splits them back apart.
  //
  // The original used a model with one hard rule: move sentences, never rewrite
  // them. The local version keeps that rule literally — it only ever moves whole
  // sentences, so nothing can be paraphrased into something the team did not say.
  const sortFields = async (rec) => {
    if (sorted[rec.id] || sortState[rec.id] === "loading") return;
    setSortState((s) => ({ ...s, [rec.id]: "loading" }));
    try {
      const src = String(rec.problemFull || rec.problem || "");
      const sentences = src.split(/(?<=[.!?])\s+/).filter((x) => x.trim());
      const MARKET = /\bmarket\b|\bsegment\b|\btam\b|\bsam\b|\bsom\b|\bindustry size\b|\btarget(?:s|ing)?\b|\bcustomers? are\b|\bwe sell to\b/i;
      const market = sentences.filter((x) => MARKET.test(x));
      const problem = sentences.filter((x) => !MARKET.test(x));
      const sortedVal = {
        problem: problem.join(" ").trim(),
        solution: String(rec.solutionFull || rec.solution || "").trim(),
        target: market.join(" ").trim() || String(rec.targetFull || rec.target || "").trim(),
        history: String(rec.historyFull || rec.history || "").trim(),
      };
      setSorted((s) => ({ ...s, [rec.id]: sortedVal }));
      if (SUPA.storageReady) SUPA.saveSortedCache(rec.id, sortedVal).catch((e) => console.error("[reorganise cache]", e));
      setSortState((s) => ({ ...s, [rec.id]: "done" }));
    } catch {
      setSortState((s) => ({ ...s, [rec.id]: "error" }));
    }
  };
  useEffect(()=>{ if(focus){ setOpen(focus.id); setQ("");
    const id=focus.id; clearFocus();
    setTimeout(()=>{const el=document.getElementById("direntry-"+id); if(el){el.scrollIntoView({behavior:'smooth',block:'center'}); el.classList.add('flash'); setTimeout(()=>el.classList.remove('flash'),1400);}},90);
  } },[focus]);
  const apps=cohorts.filter(c=>c.id!=='portfolio').flatMap(c=>c.applicants.map(a=>({...a,_cohort:c.name,_kind:'applicant'})));
  const portfolioCohortName=(cohorts.find(c=>c.id==='portfolio')||{}).name||`${BRAND} Portfolio`;
  const alumTagged=alumni.map(a=>({...a,_kind:'alum',_cohort:a.isMentor?'Mentor':portfolioCohortName}));
  const base=[...alumTagged,...apps];

  const [secFilter,setSecFilter]=useState("");
  const [statusFilter,setStatusFilter]=useState("");   // ""|tips|exit|writeoff|grounded|unmatched
  const [sortKey,setSortKey]=useState("default");       // default|matches_desc|name_asc|batch_desc
  const UNCLASSIFIED_SECTOR="__NO_TAX__";
  const allSectors=useMemo(()=>{
    const s=new Set(); let hasNone=false;
    base.forEach(a=>{ const m=a.industryTax?.major; if(m) s.add(m); else hasNone=true; });
    const out=[...s].sort();
    if(hasNone) out.push(UNCLASSIFIED_SECTOR);
    return out;
  },[base]);
  const matchCountOf=(rec)=> rec._kind==='alum' ? (matchesForAlum?matchesForAlum(rec.id).length:0) : (matchesForApplicant?matchesForApplicant(rec.id).length:0);

  const topMentors=useMemo(()=>{
    return alumni.map(a=>({a,n:matchesForAlum?matchesForAlum(a.id).length:0})).filter(x=>x.n>0).sort((x,y)=>y.n-x.n).slice(0,5);
  },[alumni,matchesForAlum]);

  const ql=q.trim().toLowerCase();
  let list= !ql? base : base.filter(a=>(((a.company||"")+" "+(a.ceo||"")+" "+(a.sector||[]).join(" ")+" "+(a.problem||"")+" "+(a.solution||"")+" "+(a.history||"")).toLowerCase().includes(ql)));
  if(secFilter) list=list.filter(a=> secFilter===UNCLASSIFIED_SECTOR ? !a.industryTax?.major : a.industryTax?.major===secFilter);
  if(statusFilter==='tips') list=list.filter(a=>a.tips);
  else if(statusFilter==='exit') list=list.filter(a=>a.exited);
  else if(statusFilter==='writeoff') list=list.filter(a=>a.writeOff);
  else if(statusFilter==='grounded') list=list.filter(a=>a._kind==='alum'&&isGrounded(a));
  else if(statusFilter==='unmatched') list=list.filter(a=>matchCountOf(a)===0);
  list=list.slice();
  if(sortKey==='matches_desc') list.sort((a,b)=>matchCountOf(b)-matchCountOf(a));
  else if(sortKey==='batch_desc') list.sort((a,b)=>(Number(b.batch)||0)-(Number(a.batch)||0));
  else list.sort((a,b)=>String(a.company||"").localeCompare(String(b.company||"")));

  const lastMeetingLabel=(rec)=>{
    if(!getEntries) return null;
    try{
      const pairs= rec._kind==='alum'
        ? (matchesForAlum?matchesForAlum(rec.id):[]).map(m=>[m.applicantId,rec.id])
        : (matchesForApplicant?matchesForApplicant(rec.id):[]).map(m=>[rec.id,m.alumId]);
      let latestTs=null;
      pairs.forEach(([appId,alumId])=>{
        (getEntries(appId,alumId)||[]).forEach(e=>{ if(e&&e.ts&&(!latestTs||e.ts>latestTs)) latestTs=e.ts; });
      });
      if(!latestTs) return null;
      const d=new Date(latestTs); if(isNaN(d)) return null;
      return `${d.getMonth()+1}/${d.getDate()}`;
    }catch(e){ return null; }
  };

  return (
    <div className="mc-dir">
      {onBackToMatching&&<button className="mc-backfloat" onClick={onBackToMatching}>{t("dir.backToMatching")}</button>}
      <div className="mc-dirhead">
        <h1 className="mc-drillhead" style={{margin:'0 0 6px'}}>DIRECTORY</h1>
        <p className="mc-drillsub" style={{margin:'0 0 4px',maxWidth:720,fontSize:13}}>{t("dir.intro")}</p>
        {topMentors.length>0&&(
          <div className="mc-dirdash">
            <div className="mc-dashcard row">
              <div className="k">{t("dir.topMentors")}<br/>Top 5</div>
              <ol className="mc-topmentors">
                {topMentors.map((x,i)=><li key={x.a.id}><span className="rank">{i+1}</span>{x.a.company}<span className="n">{x.n}{t("dir.reqUnit")}</span></li>)}
              </ol>
            </div>
          </div>
        )}
        <div className="mc-dirbar">
          <div style={{position:'relative',flex:'1 1 140px',minWidth:140}}>
            <div className="mc-omni big">
              <span></span>
              <input value={q} onChange={e=>setQ(e.target.value)} placeholder={t("dir.searchPh")}/>
              {q&&<button className="mc-omnix" onClick={()=>setQ("")}>×</button>}
            </div>
            <SmartSearchTray q={q}/>
          </div>
          <select className="mc-select sm" value={secFilter} onChange={e=>setSecFilter(e.target.value)}>
            <option value="">{t("dir.allSectors")}</option>
            {allSectors.map(s=><option key={s} value={s}>{s===UNCLASSIFIED_SECTOR?"Unclassified":s}</option>)}
          </select>
          <select className="mc-select sm" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}>
            <option value="">{t("dir.allStatus")}</option>
            <option value="tips">TIPS</option>
            <option value="exit">EXIT</option>
            <option value="writeoff">WRITE OFF</option>
            <option value="grounded">{t("hdr.legend.real")}</option>
            <option value="unmatched">{t("dir.stUnmatched")}</option>
          </select>
          <select className="mc-select sm" value={sortKey} onChange={e=>setSortKey(e.target.value)}>
            <option value="default">{t("dir.sortDefault")}</option>
            <option value="matches_desc">{t("dir.sortMatches")}</option>
            <option value="batch_desc">{t("dir.sortBatch")}</option>
          </select>
          <span style={{color:'var(--faint)',fontSize:12,whiteSpace:'nowrap'}}>{list.length}{t("dir.countUnit")}</span>
          <span><button className="mc-btn sm" style={{borderColor:'var(--line2)',color:'var(--muted)'}} onClick={()=>setConfirmReset(true)}>{t("dir.reset")}</button><MiniHelp topic={MINI_TOPICS.resetAll}/></span>
        </div>
        {confirmReset&&(
          <div className="mc-resetbar">
            <span>{t("dir.resetWarn")}</span>
            <div style={{display:'flex',gap:8,whiteSpace:'nowrap'}}>
              <button className="mc-btn sm" style={{borderColor:'var(--spark)',color:'#fff',background:'var(--spark)'}} onClick={()=>{setConfirmReset(false);if(resetAll)resetAll();}}>{t("dir.resetGo")}</button>
              <button className="mc-btn sm" onClick={()=>setConfirmReset(false)}>{t("act.cancel")}</button>
            </div>
          </div>
        )}
      </div>
      <div className="mc-dirlist">
        {list.map(rec=>(
          <div key={rec._kind+rec.id} id={"direntry-"+rec.id} className={"mc-direntry"+(open===rec.id?" open":"")}>
            <button className="mc-direntryhead" onClick={()=>setOpen(o=>o===rec.id?null:rec.id)}>
              <div style={{minWidth:0}}>
                <div className="nm">{rec.company}
                  {rec._kind==='alum'&&typeof rec.batch!=='undefined'&&<span className="batch">B{rec.batch}</span>}
                  {rec.tips&&<span className="mc-chip" style={{background:'rgba(63,182,139,.14)',borderColor:'rgba(63,182,139,.3)',color:'var(--green)',fontSize:11}}>TIPS</span>}
                  {rec.exited&&<span className="mc-tag neutral">EXIT</span>}
                  {rec.writeOff&&<span className="mc-tag danger">WRITE OFF</span>}
                  {rec.noProfile&&<span className="mc-tag neutral">{'Not collected'}</span>}
                  {!rec.noProfile&&rec.isMockProfile&&<span className="mc-tag neutral" title={"Problem/solution/target here are generic placeholder text, not this company's real profile."}>{'Unverified'}</span>}
                  {rec._kind==='applicant'&&!rec.imported&&<span className={"mc-tag "+(rec.custom?"add":"demo")}>{rec.custom?"Added":"DEMO"}</span>}
                  {rec._kind==='alum'&&<span className="mc-tag outline">{'Portfolio'}</span>}
                  {rec._kind==='alum'&&<InvestStatusBadge invest={investStatusFor(rec.company)}/>}
                </div>
                <div className="sub">{rec._cohort?<><b className="proj">{rec._cohort}</b>{' · '}</>:null}{rec.ceo||'—'} · {displaySector(rec).slice(0,3).join(' / ')||'Unclassified'}
                  {recTech(rec).length>0&&<span style={{color:'var(--c-blue)',fontWeight:600}}>{' · '}{recTech(rec).join(' / ')}</span>}
                  {(()=>{const n=matchCountOf(rec); if(!n) return null; const lm=lastMeetingLabel(rec);
                    return ` · ${`${n} match(es)`}${lm?` · ${"Last meeting"} ${lm}`:''}`;})()}
                </div>
                {(()=>{
                  const short=(v,n)=>{ const t=String(v||"").replace(/\s+/g," ").trim(); return t&&t.length<=n?t:""; };
                  const head=(summaries&&summaries.head||{})[rec.id];
                  let blurb=short(head,120)||short(rec.oneliner,160)||short(rec.solution,160);
                  if(!blurb){
                    const long=pickBest(rec.oneliner,rec.solutionLong,rec.solutionFull,rec.solution,rec.problemLong,rec.problemFull,rec.problem,rec.detail);
                    const flat=String(long||"").replace(/\s+/g," ").trim();
                    if(flat){
                      const m=flat.match(/^.{20,150}?[.!?。](?=\s|$)/);
                      blurb=m?m[0]:(flat.length>150?flat.slice(0,150).replace(/\S*$/,"").trim()+"…":flat);
                    }
                  }
                  if(!blurb) return null;
                  return <div className="mc-dirblurb">{blurb}</div>;
                })()}
              </div>
              <span style={{color:'var(--faint)',fontSize:12}}>{open===rec.id?'':''}</span>
            </button>
            {open===rec.id&&<DirDetail summary={{head:(summaries&&summaries.head||{})[rec.id],prob:(summaries&&summaries.prob||{})[rec.id],sol:(summaries&&summaries.sol||{})[rec.id],tar:(summaries&&summaries.tar||{})[rec.id]}} rec={rec} kind={rec._kind} sorted={sorted[rec.id]} sortState={sortState[rec.id]} onSort={sortFields} alumMatches={rec._kind==='alum'?(matchesForAlum?matchesForAlum(rec.id):[]):null} appMatches={rec._kind==='applicant'?(matchesForApplicant?matchesForApplicant(rec.id):[]):null} getEntries={getEntries} addNote={addNote} deleteNote={deleteNote} onSave={patch=>{
              if(rec._kind==='alum'){const pp={};['sector','problem','solution','target'].forEach(k=>{const ov=Array.isArray(rec[k])?rec[k].join(', '):(rec[k]||'');const nv=Array.isArray(patch[k])?patch[k].join(', '):(patch[k]||'');if(nv!==ov&&nv)pp[k]='real';});editAlum(rec.id,patch,pp);}
              else updateApplicant(rec.id,patch);
            }}/>}
          </div>
        ))}
        {list.length===0&&<div style={{padding:'12px 4px'}}><EmptyHint>{"No search results."}</EmptyHint></div>}
      </div>
    </div>
  );
}

// ============================ demo config + scheduling helpers ============================
// All emails route to this one address during the test/draft phase. To launch for real,

// Fallback recipient for the program-team copy of a notification, used when a
// request predates per-request points of contact.
const RELACJA_EMAIL = SUPA.DEMO_USER.email;
// Each company carries its own address; this is the fallback when one is missing.
const emailFor = (company) => `contact@${String(company || "team").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.example.test`;
const picList=(req)=>(req&&Array.isArray(req.picEmails)&&req.picEmails.length)?req.picEmails:[RELACJA_EMAIL];
const picDisplay=(req)=>picList(req).join(", ");
const picContacts=(req)=>{
  const emails=picList(req);
  const names=(req&&Array.isArray(req.picNames))?req.picNames:[];
  return emails.map((email,i)=>{
    const name=(names[i]||"").trim();
    return name?`${name} <${email}>`:email;
  });
};
const picContactsDisplay=(req)=>picContacts(req).join(", ");
const genId=(p)=>p+"-"+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const WD=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
function slotLabel(s){
  if(!s) return ""; const [d,t]=s.split(" "); const dt=new Date(d+"T00:00");
  return `${dt.getMonth()+1}/${dt.getDate()}(${WD[dt.getDay()]}) ${t}`;
}
function slotISO(s){ try{ return new Date(s.replace(" ","T")).toISOString(); }catch(e){ return new Date().toISOString(); } }

const DURATIONS=[30,45,60,90,120];
function genSlots(win,duration){
  const out=[]; const [sh,sm]=String(win.start).split(":").map(Number); const [eh,em]=String(win.end).split(":").map(Number);
  let cur=sh*60+sm; const end=eh*60+em;
  while(cur+duration<=end){ out.push(`${win.date} ${String(Math.floor(cur/60)).padStart(2,"0")}:${String(cur%60).padStart(2,"0")}`); cur+=duration; }
  return out;
}
function slotsByDate(windows,duration){
  const map={};
  for(const w of windows||[]){ for(const s of genSlots(w,duration)){ const [d,t]=s.split(" "); (map[d]=map[d]||[]).push(t); } }
  Object.values(map).forEach(a=>a.sort());
  return map;
}
const GRID_STEP=30, GRID_START=7*60, GRID_END=23*60;
const GRID_ROWS=(()=>{ const r=[]; for(let m=GRID_START;m<GRID_END;m+=GRID_STEP) r.push(m); return r; })();
const minToHHMM=(m)=>`${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`;
const hhmmToMin=(s)=>{ const [h,m]=String(s).split(":").map(Number); return h*60+m; };
function windowsToCells(windows){
  const set=new Set();
  for(const w of windows||[]){ let cur=hhmmToMin(w.start); const end=hhmmToMin(w.end); while(cur<end){ set.add(w.date+"|"+cur); cur+=GRID_STEP; } }
  return set;
}
function cellsToWindows(cells){
  const byDate={};
  for(const key of cells){ const [date,m]=key.split("|"); (byDate[date]=byDate[date]||[]).push(Number(m)); }
  const out=[];
  for(const date of Object.keys(byDate)){
    const mins=byDate[date].sort((a,b)=>a-b);
    let segStart=mins[0], prev=mins[0];
    for(let i=1;i<=mins.length;i++){
      const cur=mins[i];
      if(cur===prev+GRID_STEP){ prev=cur; continue; }
      out.push({date,start:minToHHMM(segStart),end:minToHHMM(prev+GRID_STEP)});
      if(i<mins.length){ segStart=cur; prev=cur; }
    }
  }
  return out;
}

// ============================ SCHEDULING ============================
function ReqEmailModal({draft,onClose,onSend}){
  // Prefilled from each record, and editable — the address on file is often the
  // founder's assistant or an old alias, and the person sending the request is
  // the one who knows which is current.
  const [me,setMe]=useState(draft.alum.email||emailFor(draft.alum.company));
  const [mte,setMte]=useState(draft.applicant.email||emailFor(draft.applicant.company));
  const [pics,setPics]=useState([{name:"",email:""}]);
  const picsValid=pics.filter(p=>p.email.trim()).length>0 && pics[0].email.trim();
  return (
    <div className="mc-noteoverlay" onClick={onClose}>
      <div className="mc-notebox" onClick={e=>e.stopPropagation()} style={{maxWidth:'520px',width:'94vw'}}>
        <div className="mc-notehd">{t("req.title")} · <b>{draft.alum.company}</b> <span style={{color:'var(--faint)'}}>↔</span> <b>{draft.applicant.company}</b></div>
        <div className="mc-notesub">{t("req.sub")}</div>
        <div className="mc-rp-lbl">{t("req.mentorEmail")} · {draft.alum.company}</div>
        <input className="mc-in" value={me} onChange={e=>setMe(e.target.value)} placeholder={t("req.mentorEmail")}/>
        <div className="mc-rp-lbl">{t("req.menteeEmail")} · {draft.applicant.company}</div>
        <input className="mc-in" value={mte} onChange={e=>setMte(e.target.value)} placeholder={t("req.menteeEmail")}/>
        <div className="mc-rp-lbl">{t("req.picLabel")} <span style={{fontWeight:400,color:'var(--faint)'}}>{t("req.picHint")}</span></div>
        {pics.map((p,i)=>(
          <div key={i} style={{display:'flex',gap:6,marginBottom:6}}>
            <input className="mc-in" style={{flex:'0 0 30%'}} value={p.name} onChange={e=>setPics(ps=>ps.map((x,j)=>j===i?{...x,name:e.target.value}:x))} placeholder={t("req.namePh")}/>
            <input className="mc-in" style={{flex:1}} value={p.email} onChange={e=>setPics(ps=>ps.map((x,j)=>j===i?{...x,email:e.target.value}:x))} placeholder={i===0?t("req.picRequired"):t("req.picOptional")}/>
            {pics.length>1&&<button type="button" className="mc-btn sm" style={{borderColor:'var(--line2)',color:'var(--muted)'}} onClick={()=>setPics(ps=>ps.filter((_,j)=>j!==i))}>✕</button>}
          </div>
        ))}
        <button type="button" className="mc-btn sm" style={{borderColor:'var(--line2)',color:'var(--muted)',marginBottom:10}} onClick={()=>setPics(ps=>[...ps,{name:"",email:""}])}>{t("req.addPic")}</button>
        <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:4}}>
          <button className="mc-btn sm" onClick={onClose}>{t("act.cancel")}</button>
          <button className="mc-btn sm" style={{borderColor:'var(--c-red)',color:'#fff',background:'var(--c-red)',opacity:(me.trim()&&mte.trim()&&picsValid)?1:.5}} disabled={!me.trim()||!mte.trim()||!picsValid} onClick={()=>{
            const filled=pics.filter(p=>p.email.trim());
            onSend(me.trim(),mte.trim(),filled.map(p=>p.email.trim()),filled.map(p=>p.name.trim()));
          }}>{t("req.send")}</button>
        </div>
      </div>
    </div>
  );
}

function SchedDashboard({requests,setSel,getEntriesForReq}){
  const hasNotes=(r)=>{
    if(!getEntriesForReq) return true;
    const notes=getEntriesForReq(r.menteeId,r.mentorId,r.id);
    return Array.isArray(notes) && notes.length>0;
  };
  const isPastDue=(r)=>{
    if(!r.finalSlot) return false;
    const t=new Date(String(r.finalSlot).replace(" ","T")+"+09:00").getTime();
    if(isNaN(t)||t>=Date.now()) return false;
    if(r.status==="Scheduled") return true;
    if(r.status==="Completed") return !hasNotes(r);
    return false;
  };
  const by=(s)=>requests.filter(r=>r.status===s && !isPastDue(r));
  const pastDueRows=requests.filter(isPastDue);
  const groups=[["Requested","Awaiting time proposal","new"],["Times proposed","Awaiting other side's confirmation","mid"],["Stuck","Needs programme-team coordination","stuck"],["Scheduled","Upcoming meeting","done"],["Completed","Meeting done · notes added","fin"],["Missed","Scheduled but did not happen","miss"],["Cancelled","Cancelled meeting","cx"]];
  const [dgroup,setDgroup]=useState("Requested");
  const activeGroup=groups.find(([s])=>s===dgroup)||groups[0];
  const activeRows=by(activeGroup[0]);
  return (
    <div className="mc-dash">
      <div className="mc-dash-h">{"Requests"} <span>({requests.length})</span><MiniHelp topic={MINI_TOPICS.schedStatus}/>
      </div>
      {requests.length>0&&(
        <div className="mc-dash-stats">
          <div className={"mc-dstat urgent"+(pastDueRows.length?"":" zero")}><b>{pastDueRows.length}</b><span>{"Needs review"}</span></div>
          {groups.map(([s,,cls])=>{ const n=by(s).length; return <div key={s} className={"mc-dstat "+cls+(n?"":" zero")}><b>{n}</b><span>{statusLbl(s)}</span></div>; })}
        </div>
      )}
      {requests.length===0
        ? <div className="mc-obx-empty">{t("sched.noRequests")}</div>
        : <>
          {pastDueRows.length>0&&(
            <div className="mc-dgroup" style={{background:'rgba(220,38,38,.06)',border:'1px solid rgba(220,38,38,.22)',borderRadius:12,padding:12}}>
              <div className="mc-dgroup-h">
                <span className="mc-spill urgent">{"Needs review"}</span>
                <span className="mc-dgroup-d">{'The scheduled time has passed but there are no meeting notes — if it actually happened, add the notes; if not, mark it as "No-show (Missing)".'}</span>
              </div>
              {pastDueRows.map(r=>(
                <button key={r.id} className="mc-drow" style={{background:'var(--panel)'}} onClick={()=>setSel(r.id)}>
                  <span className="mc-drow-co"><b>{r.mentorCompany}</b> <span className="mc-faint">↔</span> {r.menteeCompany}</span>
                  <span className="mc-drow-meta urgent">{slotLabel(r.finalSlot)}</span>
                  <span className="mc-drow-open">{"Open →"}</span>
                </button>
              ))}
            </div>
          )}
          <div className="mc-mailtabs">
            {groups.map(([s,,cls])=>{
              const n=by(s).length;
              return (
                <button key={s} className={"mc-mailtabs-b st-"+cls+(dgroup===s?" on":"")+(n?"":" zero")} onClick={()=>setDgroup(s)}>
                  {statusLbl(s)} <span className="ct">{n}</span>
                </button>
              );
            })}
          </div>
          <div className="mc-dgroup">
            <div className="mc-dgroup-h"><span className={"mc-spill "+activeGroup[2]}>{statusLbl(activeGroup[0])}</span><span className="mc-dgroup-d">{activeGroup[1]}</span><MiniHelp topic={{title:statusLbl(activeGroup[0]),brief:true,description:STATUS_EXPLAIN[activeGroup[0]]||activeGroup[1]}}/></div>
            {activeRows.length===0
              ? <div className="mc-obx-empty">{"No requests in this status."}</div>
              : activeRows.map(r=>(
                <button key={r.id} className="mc-drow" onClick={()=>setSel(r.id)}>
                  <span className="mc-drow-co"><b>{r.mentorCompany}</b> <span className="mc-faint">↔</span> {r.menteeCompany}</span>
                  <span className={"mc-drow-meta"+(r.status==="Cancelled"?" cx":r.status==="Completed"?" fin":r.status==="Missed"?" miss":"")}>{r.status==="Scheduled"||r.status==="Completed"||r.status==="Missed"?slotLabel(r.finalSlot):r.status==="Times proposed"?`${r.proposedSlots.length} proposed`:r.status==="Cancelled"?"Cancelled":"Waiting"}</span>
                  <span className="mc-drow-open">{"Open →"}</span>
                </button>
              ))}
          </div>
        </>}
    </div>
  );
}

function Scheduling({requests,outbox,alumni,cohorts,role,setRole,sel,setSel,search,setSearch,onPropose,onFinalize,onDecline,onOpen,getEntries,getEntriesForReq,getOtherEntries,addNote,deleteNote,onCancel,onReschedule,onMarkMissed,onUnmarkMissed,onJumpReq,onRemind,onOpenDirectory,onBack,backLabel,division:divisionProp,onDivisionChange,cohortId:cohortIdProp,onCohortChange}){
  const [pickKey,setPickKey]=useState(null);
  const [noteView,setNoteView]=useState(null);
  const [schedDivisionLocal,setSchedDivisionLocal]=useState(null);
  const controlled=divisionProp!==undefined;
  const schedDivision=controlled?divisionProp:schedDivisionLocal;
  const setSchedDivision=controlled?onDivisionChange:setSchedDivisionLocal;
  const [schedCohortLocal,setSchedCohortLocal]=useState(null);
  const schedCohortId=controlled?(cohortIdProp||null):schedCohortLocal;
  const setSchedCohortId=controlled?onCohortChange:setSchedCohortLocal;

  const reqDivision=useCallback((r)=>{
    const c=(cohorts||[]).find(c=>c.applicants.some(a=>a.id===r.menteeId));
    return c?.division||"Other";
  },[cohorts]);
  const reqCohortId=useCallback((r)=>{
    const c=(cohorts||[]).find(c=>c.applicants.some(a=>a.id===r.menteeId));
    return c?.id||null;
  },[cohorts]);

  const reqsInSearchScope=requests;

  const searchHits=useMemo(()=>{
    const q=(search||"").trim().toLowerCase();
    if(!q) return [];
    const cnt=(mid,aid)=>(getEntries?getEntries(mid,aid):[]).length;
    const hits=[];
    const mSeen=new Map();
    reqsInSearchScope.forEach(r=>{
      if(!r.mentorCompany) return;
      const k="m:"+r.mentorId;
      if(!mSeen.has(k)) mSeen.set(k,{key:k,type:"Mentor",name:r.mentorCompany,reqs:[],noteCount:0});
      const h=mSeen.get(k); h.reqs.push(r); h.noteCount+=cnt(r.menteeId,r.mentorId);
    });
    const eSeen=new Map();
    reqsInSearchScope.forEach(r=>{
      if(!r.menteeCompany) return;
      const k="e:"+r.menteeId;
      if(!eSeen.has(k)) eSeen.set(k,{key:k,type:"Mentee",name:r.menteeCompany,reqs:[],noteCount:0});
      const h=eSeen.get(k); h.reqs.push(r); h.noteCount+=cnt(r.menteeId,r.mentorId);
    });
    [...mSeen.values(),...eSeen.values()].forEach(h=>{
      if(h.name.toLowerCase().includes(q)) hits.push(h);
    });
    {
      (alumni||[]).forEach(a=>{
        if(!a.company.toLowerCase().includes(q)) return;
        if(hits.some(h=>h.type==="Mentor"&&h.name===a.company)) return;
        hits.push({key:"m:"+a.id,type:"Mentor",name:a.company,reqs:[],noteCount:0});
      });
    }
    return hits.sort((a,b)=>b.reqs.length-a.reqs.length).slice(0,30);
  },[search,reqsInSearchScope,alumni,getEntries]);

  const picked=searchHits.find(h=>h.key===pickKey)||null;

  const shownOutbox=useMemo(()=>{
    if(!search.trim()) return [];
    const src=picked?[picked]:searchHits;
    const ids=new Set(src.flatMap(h=>h.reqs.map(r=>r.id)));
    if(!ids.size) return [];
    return outbox.filter(m=>m.requestId&&ids.has(m.requestId));
  },[search,picked,searchHits,outbox]);
  const sReq=requests.find(r=>r.id===sel)||null;
  const Pill=({s})=><span className={"mc-spill "+(s==="Scheduled"?"done":s==="Completed"?"fin":s==="Missed"?"miss":s==="Times proposed"?"mid":s==="Stuck"?"stuck":s==="Cancelled"?"cx":"new")}>{statusLbl(s)}</span>;
  const roleForMail=(tr)=>tr==="Mentor"?"Mentor":tr==="Mentee"?"Mentee":"PIC";
  const showDivisionPicker = !controlled && role==="PIC" && !schedDivision && !sReq;
  const showEmptyState = controlled && role==="PIC" && !schedDivision && !sReq;
  const needsProjectPick = controlled && role==="PIC" && schedDivision && schedDivision!==ALL_DIVISIONS && schedDivision!==PORTFOLIO_DIVISION && !schedCohortId && !sReq;
  return (
    <div className="mc-sched">
      {onBack&&<button className="mc-backfloat" onClick={onBack}>← {backLabel||t("sched.backDefault")}</button>}
      {showEmptyState ? (
        <div className="mc-emptystate">
          <Icon name="calendar" size={26} />
          <div className="ttl">{"Meeting schedule"}</div>
          <p>{"Track how mentors and mentees settle on a time after a match request.\nPick a division and project on the left to see that team's progress."}</p>
        </div>
      ) : showDivisionPicker ? (
        <DivisionGrid cohorts={cohorts||[]} heading="MEETINGS" sub={t("meetings.sub")}
          onSelect={setSchedDivision}
          allOption allMeta={`${requests.filter(r=>r.status!=="Cancelled"&&r.status!=="Completed"&&r.status!=="Missed").length} in progress · ${requests.length} total`}
          metaFn={(d)=>{
            const rs=requests.filter(r=>normDiv(reqDivision(r))===normDiv(d));
            const active=rs.filter(r=>r.status!=="Cancelled"&&r.status!=="Completed"&&r.status!=="Missed").length;
            return `${active} in progress · ${rs.length} total`;
          }}
          extraCard={{label:"Portfolio companies", meta:(()=>{const rs=requests.filter(r=>(alumni||[]).some(a=>a.id===r.mentorId));const active=rs.filter(r=>r.status!=="Cancelled"&&r.status!=="Completed"&&r.status!=="Missed").length;return `${active} in progress · ${rs.length} total`;})(), onClick:()=>setSchedDivision(PORTFOLIO_DIVISION)}}/>
      ) : needsProjectPick ? (
        <div className="mc-teamnav-emptystate">{"Pick a project on the left"}</div>
      ) : (<>
      <div className="mc-sched-hd">
        {!controlled&&role==="PIC"&&schedDivision
          ? <button className="mc-backbtn" onClick={()=>setSchedDivision(null)}>{t("drill.backToDivisions")}</button>
          : <span/>}
        {/* The original had an "Import meeting notes" button here that pulled
            transcripts from a meeting-recording service and turned them into
            notes. That integration is external, so it is not part of the demo —
            notes can still be written and edited by hand on each request. */}
      </div>
      <div className="mc-sched-grid">
        <div className="mc-sched-left">
          {role==="PIC"&&!sReq&&(<>
            {schedCohortId&&<button className="mc-backbtn" style={{alignSelf:'flex-start',textAlign:'left'}} onClick={()=>setSchedCohortId(null)}>← {'Back to project list'}</button>}
            <TlBreadcrumb parts={[
              {label:"Division",onClick:()=>{setSchedDivision(null);if(setSchedCohortId)setSchedCohortId(null);}},
              ...(schedCohortId?[{label:schedDivision===ALL_DIVISIONS?"All":schedDivision===PORTFOLIO_DIVISION?"Portfolio companies":schedDivision,onClick:()=>setSchedCohortId&&setSchedCohortId(null)},{label:(cohorts||[]).find(c=>c.id===schedCohortId)?.project||(cohorts||[]).find(c=>c.id===schedCohortId)?.name||""}]:[{label:schedDivision===ALL_DIVISIONS?"All":schedDivision===PORTFOLIO_DIVISION?"Portfolio companies":schedDivision}]),
            ]}/>
          </>)}
          <div className="mc-msearch">
            <div className="mc-obx-h">{"Search · meeting history & notes"}<MiniHelp topic={MINI_TOPICS.searchHistory}/></div>
            <div className="mc-msearch-row">
              <input className="mc-in" placeholder={"Search by mentor or mentee name (company · CEO)"} value={search}
                onChange={e=>{setSearch(e.target.value);setPickKey(null);}}/>
            </div>
            {search.trim()&&(
              searchHits.length===0
                ? <div className="mc-obx-empty">{"No results found."}</div>
                : searchHits.map(h=>(
                    <button key={h.key} className={"mc-msrow"+(pickKey===h.key?" on":"")} onClick={()=>setPickKey(pickKey===h.key?null:h.key)}>
                      <span><b style={{fontSize:'11px',color:h.type==='Mentor'?'var(--blue)':'var(--spark2)',marginRight:6}}>{roleLbl(h.type)}</b>{h.name}</span>
                      <span>{`${h.reqs.length}`}{h.noteCount?` · ${h.noteCount}`:''}</span>
                    </button>
                  ))
            )}
            {picked&&(
              <div className="mc-mhist">
                <div className="mc-mhist-h">{picked.name} · {`Meeting history (${picked.reqs.length})`}</div>
                {picked.reqs.length===0
                  ? <div className="mc-obx-empty">{"No history yet."}</div>
                  : [...picked.reqs].sort((a,b)=>{
                      const t=(r)=>r.finalSlot ? new Date(String(r.finalSlot).replace(" ","T")+"+09:00").getTime()
                        : new Date(r.updatedTs||r.createdTs||0).getTime();
                      return t(b)-t(a);
                    }).map(r=>{
                      const notes=getEntries?getEntries(r.menteeId,r.mentorId):[];
                      const other=picked.type==="Mentor"?r.menteeCompany:r.mentorCompany;
                      return (
                        <div key={r.id} className="mc-mhwrap">
                          <button className={"mc-mhrow"+(sel===r.id?" on":"")} onClick={()=>setSel(r.id)}>
                            <span className="mc-mh-co">{other}</span><Pill s={r.status}/>
                            {r.finalSlot&&<span className="mc-mono">{slotLabel(r.finalSlot)}</span>}
                          </button>
                          {notes.length>0&&(
                            <button className="mc-mhnote" onClick={()=>setNoteView(noteView&&noteView.id===r.id?null:{id:r.id,notes,mentee:r.menteeCompany,mentor:r.mentorCompany})}>
                              {`${notes.length} note(s)`} {noteView&&noteView.id===r.id?"Close ":"View "}
                            </button>
                          )}
                          {noteView&&noteView.id===r.id&&(
                            <div className="mc-nvbox">
                              {noteView.notes.map((n,i)=>(
                                <div key={i} className="mc-nventry">
                                  <div className="mc-nvhd">
                                    <span className="mc-noteentry-date">{fmtTs(n.ts)}</span>
                                    {n.source==="auto"&&<span className="mc-nvbadge">{"Auto-generated"}</span>}
                                  </div>
                                  {n.text&&<div className="mc-nvtext">{n.text}</div>}
                                  {n.ffSummary&&(
                                    <details className="mc-ffdet">
                                      <summary>{"Show the full summary"}</summary>
                                      <div className="mc-fftext">{n.ffSummary}</div>
                                    </details>
                                  )}
                                  {n.ffUrl&&<a href={n.ffUrl} target="_blank" rel="noopener noreferrer" className="mc-fflink">{"Open the full transcript"}</a>}
                                  {n.audio&&<audio className="mc-noteaudio" controls src={n.audio}/>}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
              </div>
            )}
          </div>

          {search.trim()&&(
          <div className="mc-obx">
            <div className="mc-obx-h">
              {"Inbox · notifications"} <span>({shownOutbox.length})</span>
              <span className="mc-obx-sub">{`Related to ${picked?picked.name:"search results"}`}</span>
            </div>
            {shownOutbox.length===0
              ? <div className="mc-obx-empty">{`No emails related to this ${picked?roleLbl(picked.type):"search result"} yet.`}</div>
              : <div className="mc-obx-scroll">{shownOutbox.slice(0,40).map(m=>(
                <div key={m.id} className="mc-mail">
                  <div className="mc-mail-top">
                    <span className="mc-mail-role" style={{color:'#fff',background:m.toRole==="Mentor"?'var(--c-blue)':m.toRole==="Mentee"?'var(--c-red)':'var(--c-green)'}}>{roleLbl(m.toRole)}</span>
                    {MAIL_KIND[m.kind]&&<span className={"mc-mail-kind "+(MAIL_KIND[m.kind].cls||"")}>{MAIL_KIND[m.kind].label}</span>}
                    <MailStatusBadge m={m}/>
                    {m.to&&m.to!=="-"&&<span className="mc-mail-to">{m.to}</span>}
                    <span className="mc-mail-when">{fmtTs(m.ts)}</span>
                  </div>
                  <div className="mc-mail-subj">{m.subject}</div>
                  <div className="mc-mail-body">{stripHtml(m.body).slice(0,140)}</div>
                  {m.requestId&&<button className="mc-mail-open" onClick={()=>onOpen(m.requestId,roleForMail(m.toRole))}>{"Open →"}</button>}
                </div>
              ))}</div>}
          </div>
          )}
        </div>
        <div className="mc-sched-right">
          {sReq&&<button className="mc-backbtn" onClick={()=>setSel(null)}>{"← Back to list"}</button>}
          {!sReq
            ? (role==="PIC"
                ? <SchedDashboard requests={(()=>{
                    const knownDivs=new Set(DIVISIONS.map(normDiv));
                    let rs=schedDivision===ALL_DIVISIONS?requests
                      :schedDivision===PORTFOLIO_DIVISION?requests.filter(r=>(alumni||[]).some(a=>a.id===r.mentorId))
                      :schedDivision===UNASSIGNED_DIVISION?requests.filter(r=>!knownDivs.has(normDiv(reqDivision(r))))
                      :requests.filter(r=>normDiv(reqDivision(r))===normDiv(schedDivision));
                    if(schedCohortId) rs=rs.filter(r=>reqCohortId(r)===schedCohortId);
                    return rs;
                  })()} setSel={setSel} getEntriesForReq={getEntriesForReq}/>
                : <div className="mc-emptystate">
                    <Icon name="calendar" size={24} />
                    <div className="ttl">{"Meeting details"}</div>
                    <p>{"Open a request from the mailbox on the left, or use search."}</p>
                  </div>)
            : <RequestPanel req={sReq} role={role} onPropose={onPropose} onFinalize={onFinalize} onDecline={onDecline} getEntries={getEntries} getEntriesForReq={getEntriesForReq} getOtherEntries={getOtherEntries} addNote={addNote} deleteNote={deleteNote} onCancel={onCancel} onReschedule={onReschedule} onMarkMissed={onMarkMissed} onUnmarkMissed={onUnmarkMissed} onJumpReq={setSel} onRemind={onRemind}/>}
        </div>
      </div>
      </>)}
    </div>
  );
}

const mcNavS={width:32,height:32,borderRadius:8,border:"1px solid #E6E7EB",background:"#fff",fontSize:18,fontWeight:700,color:"#3A3D48",lineHeight:1};
const startOfWeek=(d)=>{ const x=new Date(d); x.setDate(x.getDate()-x.getDay()); x.setHours(0,0,0,0); return x; };

function WeekGrid({weekStart,maxD,windows,setWindows,blocked=[]}){
  const [cells,setCells]=useState(()=>windowsToCells(windows));
  const dragModeRef=useRef(null);
  const draggingRef=useRef(false);
  useEffect(()=>{ setWindows(cellsToWindows(cells)); },[cells]); // eslint-disable-line
  useEffect(()=>{
    const end=()=>{ draggingRef.current=false; dragModeRef.current=null; };
    window.addEventListener("mouseup",end); window.addEventListener("touchend",end);
    return ()=>{ window.removeEventListener("mouseup",end); window.removeEventListener("touchend",end); };
  },[]);
  const today=new Date(); today.setHours(0,0,0,0);
  const days=Array.from({length:7},(_,i)=>{ const d=new Date(weekStart); d.setDate(weekStart.getDate()+i); return d; });
  const ymd=(d)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  const isDisabled=(d)=>d<=today||d>maxD;
  const cellKey=(ds,m)=>`${ds}|${m}`;
  const isPainted=(ds,m)=>cells.has(cellKey(ds,m));
  const isBlockedCell=(ds,m)=>(blocked||[]).some(w=>typeof w!=="string"&&w.date===ds&&m>=hhmmToMin(w.start)&&m<hhmmToMin(w.end));
  const paint=(ds,m,mode)=>setCells(prev=>{ const next=new Set(prev); const k=cellKey(ds,m); if(mode)next.add(k); else next.delete(k); return next; });
  const onStart=(ds,m,disabled)=>{ if(disabled) return; const mode=!isPainted(ds,m); dragModeRef.current=mode; draggingRef.current=true; paint(ds,m,mode); };
  const onEnter=(ds,m,disabled)=>{ if(disabled||!draggingRef.current||dragModeRef.current===null) return; paint(ds,m,dragModeRef.current); };
  const onTouchMove=(e)=>{
    if(!draggingRef.current) return;
    const t=e.touches&&e.touches[0]; if(!t) return;
    const el=document.elementFromPoint(t.clientX,t.clientY);
    if(el&&el.dataset&&el.dataset.date) onEnter(el.dataset.date,Number(el.dataset.min),el.dataset.disabled==="1");
  };
  return (
    <div>
      <div style={{fontSize:14,fontWeight:800,marginBottom:8}}>{days[0].getMonth()+1}/{days[0].getDate()} – {days[6].getMonth()+1}/{days[6].getDate()}</div>
      <div className="mc-faint" style={{fontSize:11,marginBottom:8}}>{"Click and drag a cell to mark it as available. Drag over a marked cell again to clear it."}</div>
      <div style={{overflowX:"auto"}} onTouchMove={onTouchMove}>
        <div style={{display:"grid",gridTemplateColumns:"40px repeat(7, minmax(38px,1fr))",userSelect:"none",minWidth:400}}>
          <div/>
          {days.map(d=>{ const disabled=isDisabled(d);
            return (
              <div key={ymd(d)} style={{textAlign:"center",fontSize:11,fontWeight:800,padding:"2px 0",color:disabled?"#D7D9DE":"#17181F"}}>
                <div>{d.getDate()}</div>
                <div style={{fontSize:11,fontWeight:700,color:disabled?"#D7D9DE":d.getDay()===0?"var(--c-red)":d.getDay()===6?"var(--c-blue)":"#9AA0AA"}}>{WD[d.getDay()]}</div>
              </div>
            );
          })}
          {GRID_ROWS.map(m=>(
            <React.Fragment key={m}>
              <div style={{fontSize:11,color:"#9AA0AA",textAlign:"right",paddingRight:4,position:"relative",top:-5}}>{m%60===0?minToHHMM(m):""}</div>
              {days.map(d=>{
                const ds=ymd(d); const disabled=isDisabled(d);
                const painted=!disabled&&isPainted(ds,m); const blockedHint=!disabled&&!painted&&isBlockedCell(ds,m);
                return (
                  <div key={ds+m} data-date={ds} data-min={m} data-disabled={disabled?"1":"0"}
                    onMouseDown={()=>onStart(ds,m,disabled)} onMouseEnter={()=>onEnter(ds,m,disabled)}
                    onTouchStart={(e)=>{ if(disabled) return; e.preventDefault(); onStart(ds,m,disabled); }}
                    style={{height:14,cursor:disabled?"default":"pointer",touchAction:"none",
                      borderTop:m%60===0?"1px solid #E6E7EB":"1px solid #F2F2F4",borderLeft:"1px solid #F2F2F4",
                      background:disabled?"#FAFAFB":painted?"var(--c-blue)":blockedHint?"var(--amber-soft)":"#fff"}}/>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

function MiniMonthCal({monthCur,setMonthCur,selectedDate,setSelectedDate,weekStart,today,maxD,windows}){
  const ymd=(d)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  const first=new Date(monthCur.getFullYear(),monthCur.getMonth(),1);
  const daysInMonth=new Date(monthCur.getFullYear(),monthCur.getMonth()+1,0).getDate();
  const cells=[]; for(let i=0;i<first.getDay();i++) cells.push(null);
  for(let d=1;d<=daysInMonth;d++) cells.push(new Date(monthCur.getFullYear(),monthCur.getMonth(),d));
  const weekEnd=new Date(weekStart); weekEnd.setDate(weekStart.getDate()+6);
  const hasWindow=(ds)=>(windows||[]).some(w=>w.date===ds);
  const canPrevMonth=monthCur.getFullYear()>today.getFullYear()||(monthCur.getFullYear()===today.getFullYear()&&monthCur.getMonth()>today.getMonth());
  const nextMonthFirst=new Date(monthCur.getFullYear(),monthCur.getMonth()+1,1);
  const canNextMonth=nextMonthFirst<=maxD;
  return (
    <div>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
        <button type="button" onClick={()=>setMonthCur(m=>new Date(m.getFullYear(),m.getMonth()-1,1))} disabled={!canPrevMonth}
          style={{...mcNavS,opacity:canPrevMonth?1:.3,cursor:canPrevMonth?"pointer":"default"}}>‹</button>
        <div style={{fontSize:14,fontWeight:800}}>{monthCur.toLocaleString("en-GB",{month:"long",year:"numeric"})}</div>
        <button type="button" onClick={()=>setMonthCur(m=>new Date(m.getFullYear(),m.getMonth()+1,1))} disabled={!canNextMonth}
          style={{...mcNavS,opacity:canNextMonth?1:.3,cursor:canNextMonth?"pointer":"default"}}>›</button>
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2,marginBottom:4}}>
        {WD.map((w,i)=>(<div key={w} style={{textAlign:"center",fontSize:11,fontWeight:700,color:i===0?"var(--c-red)":i===6?"var(--c-blue)":"#9AA0AA"}}>{w}</div>))}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2}}>
        {cells.map((d,i)=>{
          if(!d) return <div key={"e"+i}/>;
          const ok=d>today&&d<=maxD;
          const ds=ymd(d);
          const sel=ds===ymd(selectedDate);
          const inWeek=ok&&d>=weekStart&&d<=weekEnd;
          const has=hasWindow(ds);
          const dow=d.getDay();
          return (
            <button key={ds} type="button" disabled={!ok} onClick={()=>setSelectedDate(d)} style={{
              padding:"8px 0",borderRadius:7,fontSize:12,position:"relative",
              cursor:ok?"pointer":"default",
              fontWeight:sel?800:500,
              border:sel?"1.5px solid var(--c-red)":"1px solid transparent",
              background:sel?"#FDECEF":inWeek?"#EEF4FE":"transparent",
              color:!ok?"#D7D9DE":sel?"var(--c-red)":dow===0?"var(--c-red)":dow===6?"var(--c-blue)":"#17181F",
            }}>
              {d.getDate()}
              {has&&<span style={{position:"absolute",bottom:3,left:"50%",transform:"translateX(-50%)",width:4,height:4,borderRadius:"50%",background:"var(--c-blue)"}}/>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function MonthPicker({windows,setWindows,blocked=[]}){
  const today=new Date(); today.setHours(0,0,0,0);
  const tomorrow=new Date(today); tomorrow.setDate(today.getDate()+1);
  const maxD=new Date(today); maxD.setDate(today.getDate()+30);
  const [selectedDate,setSelectedDate]=useState(tomorrow);
  const [monthCur,setMonthCur]=useState(()=>new Date(tomorrow.getFullYear(),tomorrow.getMonth(),1));
  const weekStart=startOfWeek(selectedDate);
  return (
    <div style={{display:"flex",flexWrap:"wrap",gap:22}}>
      <div style={{flex:"0 1 230px",minWidth:220}}>
        <MiniMonthCal monthCur={monthCur} setMonthCur={setMonthCur} selectedDate={selectedDate} setSelectedDate={setSelectedDate}
          weekStart={weekStart} today={today} maxD={maxD} windows={windows}/>
      </div>
      <div style={{flex:"1 1 320px",minWidth:280,borderLeft:"1px solid #E6E7EB",paddingLeft:22}}>
        <WeekGrid weekStart={weekStart} maxD={maxD} windows={windows} setWindows={setWindows} blocked={blocked}/>
      </div>
    </div>
  );
}

function RequestPanel({req,role,onPropose,onFinalize,onDecline,getEntries,getEntriesForReq,getOtherEntries,addNote,deleteNote,onCancel,onReschedule,onMarkMissed,onUnmarkMissed,onJumpReq,onRemind}){
  const [confirmAct,setConfirmAct]=useState(null);
  const [busy,setBusy]=useState(false);
  const [remindBusy,setRemindBusy]=useState(false);
  const [remindSent,setRemindSent]=useState(false);
  useEffect(()=>{ setRemindSent(false); },[req.id]);
  const [windows,setWindows]=useState(req.proposedSlots||[]);
  const [durationMin,setDurationMin]=useState(req.durationMin||60);
  const [choice,setChoice]=useState(req.finalSlot||"");
  const [noteDraft,setNoteDraft]=useState("");
  const [mentorAttendee,setMentorAttendee]=useState(req.mentorCeo||"");
  const [menteeAttendee,setMenteeAttendee]=useState(req.menteeAttendee||"");
  useEffect(()=>{ setWindows(req.proposedSlots||[]); setDurationMin(req.durationMin||60); setChoice(req.finalSlot||""); setNoteDraft(""); setMentorAttendee(req.mentorCeo||""); setMenteeAttendee(req.menteeAttendee||""); },[req.id]);
  const proposedBy=req.proposedBy||"Mentor";
  const otherRole=(w)=>w==="Mentor"?"Mentee":"Mentor";
  const isProposing=req.status==="Requested";
  const isConfirming=req.status==="Times proposed"&&role===otherRole(proposedBy);
  const entries=getEntriesForReq?getEntriesForReq(req.menteeId,req.mentorId,req.id):[];
  const otherEntries=getOtherEntries?getOtherEntries(req.menteeId,req.mentorId,req.id):[];
  const meetingDone=entries.length>0;
  return (
    <div className="mc-rp">
      <div className="mc-rp-h">
        <b>{req.mentorCompany}</b> <span className="mc-faint">↔</span> <b>{req.menteeCompany}</b>
        <span className={"mc-spill "+(req.status==="Scheduled"?"done":req.status==="Completed"?"fin":req.status==="Missed"?"miss":req.status==="Times proposed"?"mid":req.status==="Stuck"?"stuck":req.status==="Cancelled"?"cx":"new")}>{statusLbl(req.status)}</span>
      </div>
      <div className="mc-mono" style={{marginTop:'-8px',marginBottom:'4px'}}>{"Mentor"} {req.mentorEmail||'—'}{req.mentorCeo?` (attendee: ${req.mentorCeo})`:''}{req.menteeAttendee?`` :''} · {"Mentee"} {req.menteeEmail||'—'}{req.menteeAttendee?` (attendee: ${req.menteeAttendee})`:''}</div>
      <div className="mc-mono" style={{marginTop:0,marginBottom:'12px',color:'var(--muted)'}}>{"PIC"} {picContactsDisplay(req)} <span style={{color:'var(--faint)'}}>— {"contact here if an issue comes up"}</span></div>
      {req.status==="Requested"&&<div className="mc-waitband">{"Right now it's "}<b>{"the mentor's"}</b>{"turn to pick an available time. Once the mentor responds, the status updates automatically — nothing more for you to do."}</div>}
      {req.status==="Times proposed"&&<div className="mc-waitband">{"Right now it's "}<b>{roleLbl(otherRole(proposedBy))}</b>{"turn to confirm one of the proposed times."}</div>}
      {req.status==="Stuck"&&<div className="mc-waitband urgent">{"Schedules didn't line up. The programme team needs to contact both teams directly to coordinate."}</div>}
      {req.status==="Scheduled"&&<div className="mc-waitband done">{"The time is confirmed. Please add meeting notes once the meeting is over."}</div>}

      {(req.status==="Requested"||req.status==="Times proposed")&&onRemind&&(
        <div className="mc-adminacts" style={{marginTop:-4,marginBottom:12}}>
          <button className="mc-adminb" disabled={remindBusy||remindSent} onClick={async()=>{
            setRemindBusy(true);
            const ok=await onRemind(req);
            setRemindBusy(false);
            if(ok) setRemindSent(true);
          }}>
            {remindSent?"✓ Reminder sent":remindBusy?"Sending…":"Send reminder email"}
          </button>
        </div>
      )}

      {(req.status==="Requested"||req.status==="Times proposed")&&(
        <div className="mc-adminacts" style={{marginTop:0,marginBottom:12}}>
          <button className="mc-adminb danger" disabled={busy} onClick={()=>setConfirmAct("cancel")}>
            {"✕Cancel request"}
          </button>
        </div>
      )}

      {(req.status==="Requested"||req.status==="Times proposed")&&confirmAct==="cancel"&&(
        <div className="mc-adminconf" style={{marginBottom:12}}>
          <div className="mc-adminconf-t">{"Cancel this request?"}</div>
          <div className="mc-adminconf-b">
            {`The meeting request sent to mentor ${req.mentorCompany} will be `}<b>{"cancelled"}</b>{"."}
            {" The mentor and mentee will receive a "}<b>{"cancellation email"}</b>{"and the scheduling link the mentor received will no longer work."}
          </div>
          <div className="mc-adminconf-r">
            <button className="mc-btn sm" onClick={()=>setConfirmAct(null)}>{t("act.close")}</button>
            <button className="mc-btn sm danger" disabled={busy}
              onClick={async()=>{
                setBusy(true);
                await onCancel(req);
                setBusy(false); setConfirmAct(null);
              }}>
              {busy?"Processing…":"Yes, cancel the request"}
            </button>
          </div>
        </div>
      )}

      {isProposing&&role==="Mentor"&&(<>
        <div className="mc-rp-lbl">{"Meeting duration"}</div>
        <select className="mc-in" style={{marginBottom:'12px'}} value={durationMin} onChange={e=>setDurationMin(Number(e.target.value))}>
          {DURATIONS.map(d=><option key={d} value={d}>{`${d} min`}</option>)}
        </select>
        <div className="mc-rp-lbl">{"Pick dates and paint your available time slots (next 30 days)"}</div>
        <MonthPicker key={req.id} windows={windows} setWindows={setWindows} blocked={req.blockedSlots||[]} duration={durationMin}/>
        <div className="mc-rp-lbl" style={{marginTop:'14px'}}>{`Added slots (${windows.length} · ${windows.reduce((n,w)=>n+genSlots(w,durationMin).length,0)} bookable)`}</div>
        {windows.length===0
          ? <div className="mc-obx-empty">{"Click a date on the calendar to add a time slot."}</div>
          : <div className="mc-slotsummary">{[...windows].sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)).map((w,i)=><span key={w.date+w.start+i} className="mc-slotchip">{slotLabel(w.date+" "+w.start).split(" ")[0]} {w.start}~{w.end}<button type="button" onClick={()=>setWindows(ws=>ws.filter(x=>x!==w))}>✕</button></span>)}</div>}
        <div className="mc-rp-lbl" style={{marginTop:14}}>{"Actual attendee name"} <span style={{fontWeight:400,color:'var(--faint)'}}>{"· If someone other than the CEO is attending, enter their name here. It goes into the notification email as-is."}</span></div>
        <input className="mc-in" value={mentorAttendee} onChange={e=>setMentorAttendee(e.target.value)} placeholder={req.mentorCompany?`e.g. ${req.mentorCompany} contact's name`:"Attendee name"}/>
        <button className="mc-btn" style={{marginTop:'12px'}} disabled={!windows.length} onClick={()=>{
          const slotCount=windows.reduce((n,w)=>n+genSlots(w,durationMin).length,0);
          if(slotCount===0){ alertDialog(`No ${durationMin}-minute meeting fits within the slots you painted. Paint a wider range or shorten the duration.`); return; }
          onPropose(req.id,windows,durationMin,"Mentor",mentorAttendee.trim());
        }}>{`Submit mentor's available slots (${windows.length})`}</button>
      </>)}

      {isProposing&&role==="Mentee"&&(<>
        <div className="mc-rp-info" style={{marginBottom:'10px'}}>{`Since the mentor couldn't propose, `}<b>{"the mentee"}</b>{`is proposing available times directly. (Duration stays at ${req.durationMin||60} min)`}</div>
        <div className="mc-rp-lbl">{"Pick dates and paint the mentee's available time slots"}</div>
        <MonthPicker key={req.id} windows={windows} setWindows={setWindows} blocked={req.blockedSlots||[]} duration={req.durationMin||60}/>
        <div className="mc-rp-lbl" style={{marginTop:'14px'}}>{`Added slots (${windows.length} · ${windows.reduce((n,w)=>n+genSlots(w,req.durationMin||60).length,0)} bookable)`}</div>
        {windows.length===0
          ? <div className="mc-obx-empty">{"Click a date on the calendar to add a time slot."}</div>
          : <div className="mc-slotsummary">{[...windows].sort((a,b)=>(a.date+a.start).localeCompare(b.date+b.start)).map((w,i)=><span key={w.date+w.start+i} className="mc-slotchip">{slotLabel(w.date+" "+w.start).split(" ")[0]} {w.start}~{w.end}<button type="button" onClick={()=>setWindows(ws=>ws.filter(x=>x!==w))}>✕</button></span>)}</div>}
        <div className="mc-rp-lbl" style={{marginTop:14}}>{"Actual attendee name"} <span style={{fontWeight:400,color:'var(--faint)'}}>{"· If someone other than the CEO is attending, enter their name here. It goes into the notification email as-is."}</span></div>
        <input className="mc-in" value={menteeAttendee} onChange={e=>setMenteeAttendee(e.target.value)} placeholder={req.menteeCompany?`e.g. ${req.menteeCompany} contact's name`:"Attendee name"}/>
        <button className="mc-btn" style={{marginTop:'12px'}} disabled={!windows.length} onClick={()=>{
          const dur=req.durationMin||60;
          const slotCount=windows.reduce((n,w)=>n+genSlots(w,dur).length,0);
          if(slotCount===0){ alertDialog(`No ${dur}-minute meeting fits within the slots you painted.`); return; }
          onPropose(req.id,windows,dur,"Mentee",menteeAttendee.trim());
        }}>{`Submit mentee's available slots (${windows.length})`}</button>
      </>)}

      {isConfirming&&(()=>{
        const duration=req.durationMin||60;
        const byDate=slotsByDate(req.proposedSlots,duration);
        const dates=Object.keys(byDate).sort();
        const confirmerIsMentor=role==="Mentor";
        return (<>
          <div className="mc-rp-lbl">{`Confirm one of the times ${roleLbl(proposedBy)} proposed (duration ${duration} min)`}</div>
          {dates.length===0
            ? <div className="mc-obx-empty">{"There are no bookable times within this range."}</div>
            : dates.map(d=>(
              <div key={d} style={{marginBottom:10}}>
                <div className="mc-mono" style={{marginBottom:6}}>{slotLabel(d+" 00:00").split(" ")[0]}</div>
                <div className="mc-choicelist">
                  {byDate[d].map(t=>{ const s=`${d} ${t}`; return <button key={s} className={"mc-choice"+(choice===s?" on":"")} onClick={()=>setChoice(s)}>{t}</button>; })}
                </div>
              </div>
            ))}
          <div className="mc-rp-lbl" style={{marginTop:10}}>{"Actual attendee name"} <span style={{fontWeight:400,color:'var(--faint)'}}>{"· If someone other than the CEO is attending, enter their name here. It goes into the notification email as-is."}</span></div>
          <input className="mc-in" value={confirmerIsMentor?mentorAttendee:menteeAttendee}
            onChange={e=>confirmerIsMentor?setMentorAttendee(e.target.value):setMenteeAttendee(e.target.value)}
            placeholder={confirmerIsMentor?(req.mentorCompany?`e.g. ${req.mentorCompany} contact's name`:"Attendee name"):(req.menteeCompany?`e.g. ${req.menteeCompany} contact's name`:"Attendee name")}/>
          <button className="mc-btn" style={{marginTop:8}} disabled={!choice} onClick={()=>onFinalize(req.id,choice,confirmerIsMentor?mentorAttendee.trim():null,confirmerIsMentor?null:menteeAttendee.trim())}>{"Confirm match at this time"}</button>
          <button className="mc-btn sm" style={{marginTop:'8px',borderColor:'var(--line2)',color:'var(--muted)',width:'100%'}}
            onClick={()=>onDecline&&onDecline(req.id,confirmerIsMentor?"Mentor":"Mentee")}>
            {confirmerIsMentor?"None of the proposed times work · Ask the programme team to coordinate":"None of the proposed times work · Mentee will propose directly"}
          </button>
        </>);
      })()}

      {req.status==="Requested"&&role!=="Mentor"&&<div className="mc-rp-info">{"A meeting request was sent to the mentor. "}<b>{"Mentor"}</b>{"role can propose available time slots — switch to it to try."}</div>}
      {req.status==="Times proposed"&&role!==otherRole(proposedBy)&&<div className="mc-rp-info">{`${roleLbl(proposedBy)} proposed: `}{(req.proposedSlots||[]).map(w=>`${slotLabel(w.date+" 00:00").split(" ")[0]} ${w.start}~${w.end}`).join(" · ")}<br/><b>{roleLbl(otherRole(proposedBy))}</b>{"role can confirm the final time — switch to it to try."}</div>}
      {req.status==="Stuck"&&<div className="mc-rp-info" style={{background:'var(--amber-soft)',borderColor:'var(--c-yellow)'}}>{"Schedules didn't line up on both sides, so "}<b>{"direct coordination by the programme team"}</b>{"is needed."}</div>}

      {(req.status==="Scheduled"||req.status==="Completed"||req.status==="Missed")&&(
        <div className="mc-rp-confirmed">
          <div className="mc-rp-final">{"✓ Match confirmed · "}{slotLabel(req.finalSlot)}</div>
          {req.meetLink&&(
            <a href={req.meetLink} target="_blank" rel="noreferrer" className="mc-meetlink">
              {"Open Google Meet link"}
            </a>
          )}
          {meetingDone
            ? <div className="mc-rp-info" style={{marginTop:10}}>
                {"✓ This meeting already has notes recorded. It can't be cancelled or rescheduled, to preserve the record."}
              </div>
            : req.status==="Missed"
            ? <div className="mc-rp-info" style={{marginTop:10,background:'rgba(180,83,9,.08)',borderColor:'rgba(180,83,9,.3)'}}>
                {"Marked as scheduled but the meeting didn't happen."}
                <button className="mc-btn sm" style={{marginTop:8}} disabled={busy}
                  onClick={async()=>{
                    setBusy(true);
                    await onUnmarkMissed(req);
                    setBusy(false);
                  }}>{"Undo (mark as scheduled again)"}</button>
              </div>
            : <div className="mc-adminacts">
                <button className="mc-adminb" disabled={busy}
                  onClick={()=>setConfirmAct("reschedule")}>{"Reschedule"}</button>
                <button className="mc-adminb danger" disabled={busy}
                  onClick={()=>setConfirmAct("cancel")}>{"Cancel meeting"}</button>
                <button className="mc-adminb" disabled={busy}
                  onClick={()=>setConfirmAct("miss")}>{"Mark as no-show"}</button>
                <MiniHelp topic={MINI_TOPICS.cancelReschedule}/>
              </div>}

          {!meetingDone&&confirmAct&&confirmAct!=="miss"&&(
            <div className="mc-adminconf">
              <div className="mc-adminconf-t">
                {confirmAct==="cancel" ? "Cancel this meeting?" : "Reschedule this meeting?"}
              </div>
              <div className="mc-adminconf-b">
                {confirmAct==="cancel"
                  ? <>{"The Google Calendar event will be "}<b>{"deleted"}</b>{", and the mentor and mentee will get a "}<b>{"cancellation email"}</b>{". This match will be marked "}<b>{"cancelled"}</b>{"."}</>
                  : <>{"The Google Calendar event will be "}<b>{"deleted"}</b>{", and the mentor will get an email "}<b>{"requesting a new time"}</b>{". The previous time will not be re-proposed."}</>}
              </div>
              <div className="mc-adminconf-r">
                <button className="mc-btn sm" onClick={()=>setConfirmAct(null)}>{t("act.close")}</button>
                <button className={"mc-btn sm "+(confirmAct==="cancel"?"danger":"prim")} disabled={busy}
                  onClick={async()=>{
                    setBusy(true);
                    const ok=await (confirmAct==="cancel"?onCancel(req):onReschedule(req));
                    setBusy(false); setConfirmAct(null);
                    if(ok) alertDialog(confirmAct==="cancel"?"The meeting has been cancelled.":"Requested a new time from the mentor.");
                  }}>
                  {busy?"Processing…":confirmAct==="cancel"?"Yes, cancel it":"Yes, reschedule it"}
                </button>
              </div>
            </div>
          )}

          {!meetingDone&&confirmAct==="miss"&&(
            <div className="mc-adminconf">
              <div className="mc-adminconf-t">{'Mark this meeting as "missed (no-show)"?'}</div>
              <div className="mc-adminconf-b">
                {"This means the meeting didn't actually happen at the scheduled time. "}<b>{"No calendar changes or emails are sent"}</b>{" — it's just a status change for record-keeping. You can undo it any time."}
              </div>
              <div className="mc-adminconf-r">
                <button className="mc-btn sm" onClick={()=>setConfirmAct(null)}>{t("act.close")}</button>
                <button className="mc-btn sm" style={{borderColor:'var(--c-yellow)',color:'#fff',background:'var(--c-yellow)'}} disabled={busy}
                  onClick={async()=>{
                    setBusy(true);
                    const ok=await onMarkMissed(req);
                    setBusy(false); setConfirmAct(null);
                    if(!ok) alertDialog("An error occurred while processing.");
                  }}>{busy?"Processing…":"Yes, mark as missed"}</button>
              </div>
            </div>
          )}

          {otherEntries.length>0&&(
            <details className="mc-pastnotes">
              <summary>{`View ${otherEntries.length} past note(s) with this company`}</summary>
              <div className="mc-pastlist">
                {[...otherEntries].sort((a,b)=>new Date(b.ts||0)-new Date(a.ts||0)).map((en,i)=>{
                  const preview=(en.text||"").replace(/^#+\s*/gm,"").replace(/\n+/g," ").trim().slice(0,80);
                  return (
                    <div key={i} className="mc-pastrow">
                      <span className="mc-pasttext">{preview||"(no content)"}{preview.length>=80?"…":""}</span>
                      <Hint text={"Go to that meeting"}>
                        <button className="mc-pastdate"
                          onClick={()=>en.requestId&&onJumpReq&&onJumpReq(en.requestId)}>
                          {en.ts?fmtTs(en.ts).split(" ")[0]:"No date"} →
                        </button>
                      </Hint>
                    </div>
                  );
                })}
              </div>
            </details>
          )}
          <div className="mc-rp-lbl">{"Meeting notes"}</div>
          {entries.length===0&&<div className="mc-obx-empty">{"No meeting notes yet."}</div>}
          {entries.map((en,i)=>(
            <div key={i} className="mc-noteentry">
              <div className="mc-noteentry-hd">
                <span className="mc-noteentry-date">{en.ts?fmtTs(en.ts):'No date recorded'}</span>
                {en.source==="auto"&&<span className="mc-nvbadge">{"Auto-generated"}</span>}
              </div>
              {en.audio ? <audio className="mc-noteaudio" controls src={en.audio}/> : <div className="mc-noteentry-body">{en.text}</div>}
              {en.ffSummary&&(
                <details className="mc-ffdet">
                  <summary>{"Show the full summary"}</summary>
                  <div className="mc-fftext">{en.ffSummary}</div>
                </details>
              )}
              {en.ffUrl&&<a href={en.ffUrl} target="_blank" rel="noopener noreferrer" className="mc-fflink">{"Open the full transcript"}</a>}
            </div>
          ))}
          <div className="mc-addnote-lbl">
            {entries.length>0 ? "Add note" : "Write meeting notes"}
            <span className="mc-faint" style={{fontWeight:400,fontSize:'10.5px',marginLeft:6}}>
              {entries.length>0 ? "· Existing notes are kept, this is appended below" : "· Cannot be deleted once saved"}
            </span>
          </div>
          <textarea className="mc-in" rows="3"
            placeholder={entries.length>0?"Add any additional notes (follow-ups, action items, etc.)":"Record what was discussed and any follow-up actions"}
            value={noteDraft} onChange={e=>setNoteDraft(e.target.value)}/>
          <span><button className="mc-btn sm" disabled={!noteDraft.trim()} onClick={()=>{if(addNote&&noteDraft.trim()){addNote(req.menteeId,req.mentorId,noteDraft,null,null,req.id);setNoteDraft("");}}}>{"+ Add note"}</button><MiniHelp topic={MINI_TOPICS.addNote}/></span>
        </div>
      )}
    </div>
  );
}


const DIVISIONS = DEMO_DIVISIONS;
const UNASSIGNED_DIVISION = "Unassigned";
const ALL_DIVISIONS = "__ALL_DIVISIONS__";


// Normalise one classification against the taxonomy. The original also carried
// two per-company override tables — an AI-correction map and a hand-reviewed
// spreadsheet export — because a wrong major feeds straight into the ranking
// penalty and had to be correctable without a deploy. Those tables held real
// company identifiers and have been removed; the demo data is classified
// correctly at the source, so normalisation alone is enough.
function fixIndustryTax(id, tax) {
  void id;
  if (!tax || !tax.major) return tax || null;
  // Technology values that get filtered out of `sub` are moved to `tech` rather
  // than discarded — losing them would erase the AR/IoT/robotics signal.
  const carried = (tax.sub || []).filter((x) => INDUSTRY_TECH.includes(x));
  const norm = normalizeIndustryTax({ ...tax, tech: [...(tax.tech || []), ...carried] });
  return norm ? { ...tax, ...norm } : tax;
}
// Technology tags shown in chips and filters. When the major *is* the
// technology, the sub-categories are technologies too, so include them.
const recTech = (rec) => {
  const it = rec && rec.industryTax;
  if (!it) return [];
  const fromSub = it.major === "Deep Tech & AI" ? it.sub || [] : [];
  return [...(it.tech || []), ...fromSub].filter((s, i, a) => a.indexOf(s) === i);
};
const applyIndustryFix = (list) =>
  (list || []).map((a) => {
    const t = fixIndustryTax(a.id, a.industryTax);
    return t === a.industryTax ? a : { ...a, industryTax: t };
  });

// Classify one record against the taxonomy. In the original this was a model
// call; here it is the deterministic local classifier, which scores every major
// against the record's own text and tags and returns null rather than guessing.
// Callers still treat a null as "unclassified", exactly as before.
async function classifyTaxDetailed(rec) {
  const j = ENGINE.classifyIndustry(rec);
  if (!j.industryTax) return null;
  return {
    industryTax: j.industryTax,
    vertical: j.vertical || [],
    why: `Matched on the record's own industry tags and description.`,
    customerType: null,
    problemFn: null,
    stage: null,
  };
}
async function classifyIndustryTax(rec) {
  try {
    return await classifyTaxDetailed(rec);
  } catch (e) {
    console.error("[industry classification failed]", rec && rec.company, e);
    return null;
  }
}
// One row of the classification review export. The reasoning sits next to the
// source text on purpose — a table of results with no evidence gets skimmed and
// rubber-stamped.
function taxReviewRow(a, j, err) {
  const cut = (s, n) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
  const tax = j && j.industryTax;
  return {
    "Team": a.company || "",
    "Founder": a.ceo || "",
    "Major": tax?.major || "",
    "Sub": (tax?.sub || []).join(", "),
    "Tech": (tax?.tech || []).join(", "),
    "Vertical": (j?.vertical || []).join(", "),
    "Rationale": err ? `Failed: ${cut(err, 80)}` : j?.why || (tax ? "" : "Not enough information to classify"),
    "Existing tags": (a.sector || []).join(", "),
    "One-liner": cut(a.oneliner || a.headline, 120),
    "Problem (source)": cut(a.problemFull || a.problem, 300),
    "Solution (source)": cut(a.solutionFull || a.solution, 300),
    "Corrected major": "",
    "Corrected sub": "",
  };
}

// Sidebar label for the portfolio-company pseudo-division, and the sentinel the
// division grid uses for its "Portfolio companies" card.
const PORTFOLIO_LABEL = "Portfolio companies";
const PORTFOLIO_DIVISION = "__PORTFOLIO__";
const normDiv = (s) => String(s || "").replace(/\s+/g, "").replace(/[-–—]/g, "-");

const DIVISION_COLOR = [
  { test: (d) => normDiv(d).includes("BatchOps"), rgb: "10,191,116", hex: "var(--c-green)" },      // green
  { test: (d) => normDiv(d).includes("Innovation"), rgb: "255,138,61", hex: "var(--c-orange)" }, // orange
  { test: (d) => normDiv(d).includes("GroupI"), rgb: "244,114,182", hex: "var(--c-pink)" }, // pink
  { test: (d) => normDiv(d).includes("GroupII"), rgb: "59,142,240", hex: "var(--c-blue)" },  // blue
  { test: (d) => normDiv(d).includes("Platform"), rgb: "230,184,0", hex: "var(--c-yellow)" }, // yellow
];
function divisionColorStyle(division){
  const found = DIVISION_COLOR.find(c => c.test(division));
  const rgb = found ? found.rgb : "107,114,128"; // fallback: neutral gray
  const hex = found ? found.hex : "var(--faint)";
  return { background: `rgba(${rgb},.1)`, color: hex, borderColor: `rgba(${rgb},.25)` };
}

export function toast(msg, type = "info") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("mc-toast", { detail: { msg, type, id: Date.now() + Math.random() } }));
}

let _dialogResolve = null;
export function confirmDialog(message, opts = {}) {
  return new Promise((resolve) => {
    _dialogResolve = resolve;
    window.dispatchEvent(new CustomEvent("mc-dialog", { detail: { message, opts: { ...opts, mode: "confirm" } } }));
  });
}
export function alertDialog(message, opts = {}) {
  return new Promise((resolve) => {
    _dialogResolve = resolve;
    window.dispatchEvent(new CustomEvent("mc-dialog", { detail: { message, opts: { ...opts, mode: "alert" } } }));
  });
}

function DialogHost() {
  const [state, setState] = useState(null);
  useEffect(() => {
    const onOpen = (e) => setState(e.detail);
    window.addEventListener("mc-dialog", onOpen);
    return () => window.removeEventListener("mc-dialog", onOpen);
  }, []);
  const finish = (result) => {
    setState(null);
    if (_dialogResolve) { _dialogResolve(result); _dialogResolve = null; }
  };
  if (!state) return null;
  const isAlert = state.opts.mode === "alert";
  return createPortal((
    <div className="mc-noteoverlay" onClick={() => finish(isAlert ? undefined : false)}>
      <div className="mc-notebox" onClick={e => e.stopPropagation()} style={{ maxWidth: '440px', width: '94vw' }}>
        <div className="mc-notehd">{state.opts.title || (isAlert ? "Notice" : "Please confirm")}</div>
        <p style={{ whiteSpace: 'pre-wrap', fontSize: 13, lineHeight: 1.6, margin: '0 0 16px', color: 'var(--tx)' }}>{state.message}</p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          {!isAlert && <button className="mc-btn sm" onClick={() => finish(false)}>{state.opts.cancelLabel || 'Cancel'}</button>}
          <button className={"mc-btn sm" + (state.opts.danger ? " danger" : "")} onClick={() => finish(isAlert ? undefined : true)}>{state.opts.okLabel || 'OK'}</button>
        </div>
      </div>
    </div>
  ), document.body);
}
function ToastHost() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    const onToast = (e) => {
      const t = e.detail;
      setItems((xs) => [...xs, t]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== t.id)), 4200);
    };
    window.addEventListener("mc-toast", onToast);
    return () => window.removeEventListener("mc-toast", onToast);
  }, []);
  if (!items.length) return null;
  return (
    <div className="mc-toasthost">
      {items.map((t) => (
        <div key={t.id} className={"mc-toast " + t.type} onClick={() => setItems((xs) => xs.filter((x) => x.id !== t.id))}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}

function CommandPalette({alumni,cohorts,onSelect,onNav,onClose}){
  const [q,setQ]=useState("");
  const inputRef=useRef(null);
  useEffect(()=>{ inputRef.current?.focus(); },[]);
  const NAV_CMDS=[
    {key:"nav-home",label:"Go to HOME",icon:"",run:()=>onNav("home")},
    {key:"nav-teamlist",label:"Go to TEAM LIST",icon:"",run:()=>onNav("teamlist")},
    {key:"nav-matching",label:"Go to MATCHING",icon:"",run:()=>onNav("matching")},
    {key:"nav-scheduling",label:"Go to MEETINGS",icon:"",run:()=>onNav("scheduling")},
    {key:"nav-directory",label:"Go to DIRECTORY",icon:"",run:()=>onNav("directory")},
  ];
  const results=useMemo(()=>{
    const t=q.trim().toLowerCase();
    if(!t) return {navs:NAV_CMDS,mentors:[],mentees:[]};
    const navs=NAV_CMDS.filter(c=>c.label.toLowerCase().includes(t));
    const mentors=(alumni||[]).filter(a=>(a.company||"").toLowerCase().includes(t)).slice(0,6);
    const mentees=(cohorts||[]).flatMap(c=>c.applicants.map(a=>({...a,_division:c.division})))
      .filter(a=>(a.company||"").toLowerCase().includes(t)).slice(0,6);
    return {navs,mentors,mentees};
  },[q,alumni,cohorts]);
  const flat=[...results.navs.map(x=>({type:"nav",...x})),
    ...results.mentors.map(x=>({type:"mentor",...x})),
    ...results.mentees.map(x=>({type:"mentee",...x}))];
  const [hi,setHi]=useState(0);
  useEffect(()=>{ setHi(0); },[q]);
  const pick=(item)=>{
    if(!item) return;
    if(item.type==="nav") item.run();
    else onSelect(item.id, item.type==="mentor"?"alum":"applicant");
    onClose();
  };
  return (
    <div className="mc-palette-ov" onClick={onClose}>
      <div className="mc-palette" onClick={e=>e.stopPropagation()}>
        <input ref={inputRef} className="mc-palette-in" placeholder={"Search company name, or screen name (e.g. scheduling)…"}
          value={q} onChange={e=>setQ(e.target.value)}
          onKeyDown={e=>{
            if(e.key==="ArrowDown"){ e.preventDefault(); setHi(h=>Math.min(h+1,flat.length-1)); }
            else if(e.key==="ArrowUp"){ e.preventDefault(); setHi(h=>Math.max(h-1,0)); }
            else if(e.key==="Enter"){ e.preventDefault(); pick(flat[hi]); }
          }}/>
        <div className="mc-palette-list">
          {flat.length===0&&<div className="mc-palette-empty">{"No results"}</div>}
          {results.navs.length>0&&(
            <div className="mc-palette-group">
              <div className="mc-palette-grouph">{"Navigate"}</div>
              {results.navs.map((c)=>{ const idx=flat.indexOf(flat.find(f=>f.key===c.key&&f.type==="nav")); return (
                <button key={c.key} className={"mc-palette-item"+(idx===hi?" hi":"")} onMouseEnter={()=>setHi(idx)} onClick={()=>pick({type:"nav",...c})}>
                  <span className="ic">{c.icon}</span><span>{c.label}</span>
                </button>
              );})}
            </div>
          )}
          {results.mentors.length>0&&(
            <div className="mc-palette-group">
              <div className="mc-palette-grouph">{"Portfolio companies (mentors)"}</div>
              {results.mentors.map((a)=>{ const idx=flat.indexOf(flat.find(f=>f.type==="mentor"&&f.id===a.id)); return (
                <button key={a.id} className={"mc-palette-item"+(idx===hi?" hi":"")} onMouseEnter={()=>setHi(idx)} onClick={()=>pick({type:"mentor",id:a.id})}>
                  <span className="ic"></span><span>{a.company}</span><span className="mc-palette-tag">{"Mentor"}</span>
                </button>
              );})}
            </div>
          )}
          {results.mentees.length>0&&(
            <div className="mc-palette-group">
              <div className="mc-palette-grouph">{"Applicant teams (mentees)"}</div>
              {results.mentees.map((a)=>{ const idx=flat.indexOf(flat.find(f=>f.type==="mentee"&&f.id===a.id)); return (
                <button key={a.id} className={"mc-palette-item"+(idx===hi?" hi":"")} onMouseEnter={()=>setHi(idx)} onClick={()=>pick({type:"mentee",id:a.id})}>
                  <span className="ic"></span><span>{a.company}</span><span className="mc-palette-tag">{a._division}</span>
                </button>
              );})}
            </div>
          )}
        </div>
        <div className="mc-palette-ft">{"Move · Enter Select · Esc Close"}</div>
      </div>
    </div>
  );
}

let LANG = "en";
const I18N = {
  "brand.tagline": "Mentor Matching Console",
  "hdr.searchBtn": "Search",
  "hdr.tourMenu": "Tutorials",
  "hdr.tour.header": "Sidebar tour",
  "hdr.tour.headerSub": "Menu & settings guide",
  "hdr.tour.screen": "This screen guide",
  "hdr.tour.screenSub": "How to use this screen",
  "hdr.db.on": "Saved locally",
  "hdr.db.loading": "Loading…",
  "hdr.db.off": "Not persisting",
  "hdr.legend.real": "Verified field",
  "hdr.legend.web": "Auto-collected",
  "lang.toggleTitle": "Language",
  "act.edit": "Edit",
  "act.save": "Save",
  "act.cancel": "Cancel",
  "act.close": "Close",
  "st.requested": "Requested",
  "st.proposed": "Time proposed",
  "st.matched": "Matched",
  "st.done": "Done",
  "st.stuck": "Coordination stuck",
  "st.cancelled": "Cancelled",
  "st.missing": "Missing",
  "st.active": "Active",
  "role.mentor": "Mentor",
  "role.mentee": "Mentee",
  "role.pic": "PIC",
  "home.heroTitle": "MENTOR MATCHING CONSOLE",
  "home.heroSub": "Match an applicant team to the portfolio-company founders who have actually solved their problem",
  "home.stat.portfolio": "Mentors available",
  "home.stat.portfolioSub": "Portfolio companies and individual mentors",
  "home.stat.teams": "Registered teams",
  "home.stat.teamsSub": "Matching targets",
  "home.actions.h": "To-do",
  "home.actions.count": "",
  "home.actions.pic": "PIC:",
  "home.card.inProgress": "Matches in progress",
  "home.card.waitMentor": "Awaiting mentor reply",
  "home.card.waitConfirm": "Awaiting time confirmation",
  "home.card.needCoord": "Needs coordination",
  "home.card.done": "Completed matches",
  "home.card.timeConfirmed": "Time confirmed",
  "home.card.meetingDone": "Meeting done",
  "home.card.upcoming": "Upcoming meetings",
  "home.card.thisWeek": "This week",
  "home.card.noUpcoming": "No upcoming meetings",
  "home.card.byDivision": "Registrations by division",
  "home.card.noTeams": "No teams registered yet",
  "drill.all": "All",
  "drill.allMeta": "View all divisions at once",
  "drill.divNoProject": "No projects yet · click to add",
  "drill.backToDivisions": "← Back to divisions",
  "drill.noSearchResult": "No search results.",
  "drill.projectTeamMeta": "{p} projects · {t} members",
  "teamlist.newProjTitle": "Add project",
  "teamlist.newProjLabel": "Project name (include year — e.g. 2026 Northwind Forge)",
  "teamlist.newProjPh": "Enter project name",
  "teamlist.create": "Create",
  "meetings.sub": "Which division's schedule would you like to see?",
  "search.backToMail": "Back to Mailbox",
  "search.poolTitle": "Search entire pool",
  "matching.poolSub": "Enter a company name to find it in any division or project and start matching right away.",
  "matching.poolSearchPh": "Search by company name…",
  "matching.noTeams": "No teams registered.",
  "matching.rowPortfolio": "Portfolio company",
  "matching.rowMatch": "Match →",
  "sched.backDefault": "Back",
  "sched.noRequests": "No requests in progress yet. Start with REQUEST MATCH in MATCHING.",
  "req.rematch": "Request again",
  "req.title": "Match request",
  "req.sub": "Pairs this mentor with this team. Check the addresses below — they come from each record and are often out of date — then send. The mentor gets a link to pick their available times. Nothing is delivered in this demo; the message goes to the local outbox.",
  "req.mentorEmail": "Mentor email",
  "req.menteeEmail": "Mentee email",
  "req.picLabel": "PIC",
  "req.picHint": "· If anything goes wrong with this match, this is the only contact used. Enter at least one email; name is optional (add multiple).",
  "req.namePh": "Name (optional)",
  "req.picRequired": "PIC email (required)",
  "req.picOptional": "PIC email (optional)",
  "req.addPic": "+ Add PIC",
  "req.send": "Send request to mentor →",
  "mail.title": "Mailbox",
  "mail.failedOnly": "Failed only",
  "mail.sub": "Every message the console generates itself — meeting requests, proposed times, confirmations, reminders, cancellations. Nobody writes these by hand. In this demo nothing is delivered; each message is written to a local outbox so you can see exactly what would have gone out.",
  "mail.stat.total": "All emails",
  "mail.stat.ok": "Sent",
  "mail.stat.fail": "Failed",
  "mail.searchPh": "Search by team name, subject, or body",
  "mail.noMatch": "No emails match the filters.",
  "mail.colEmpty": "No emails",
  "mail.count": "",
  "mail.detailEmpty": "Select an email on the left to view its full content.",
  "mail.from": "From",
  "mail.to": "To",
  "mail.sentAt": "Sent at",
  "mail.failReason": "Failure reason",
  "mail.failUnknown": "Unknown cause",
  "mail.origNote": "This is the exact message the console produced, stored as it was generated rather than rebuilt for display. In this demo it is written to a local outbox instead of being delivered.",
  "mail.oldNote": "This is an older record, so its body wasn't stored separately (subject, recipient, and send status are accurate). Recently sent emails keep their body too.",
  "dir.backToMatching": "← Back to matching",
  "dir.intro": "Search and review portfolio-company and applicant info. Edit individual records with each item's edit button; add teams from TEAM LIST.",
  "dir.topMentors": "Most-requested mentors",
  "dir.searchPh": "Search by name, CEO, industry, problem, solution (if not here, you can also search the web below)",
  "dir.allSectors": "All industries",
  "dir.allStatus": "All statuses",
  "dir.stUnmatched": "Unmatched",
  "dir.sortDefault": "By name (A–Z)",
  "dir.sortMatches": "Most matches",
  "dir.sortBatch": "Most recent batch",
  "dir.countUnit": "",
  "dir.reset": " Reset",
  "dir.resetWarn": "Deletes every saved edit, match and generated summary and restores the seeded demo data. This cannot be undone.",
  "dir.resetGo": "Reset now",
  "dir.reqUnit": "",
  "admin.sec.backup": "Backup & restore",
  "admin.sec.uploads": "Uploaded files",
  "admin.sec.staff": "Staff usage",
  "admin.sec.activity": "Recent activity",
  "admin.sec.mail": "Mail copy",
  "admin.desc.backup": "Every save keeps the state that preceded it, so a bad edit can be rolled back. Rolling back is itself backed up first, which makes it safe to try.",
  "admin.desc.uploads": "A record of every spreadsheet uploaded through \"Add multiple at once\" — who uploaded it, to which project, and how many teams it produced. The original product also kept the file itself; this demo keeps only the record, so nothing you upload leaves your browser.",
  "admin.desc.staff": "See how much each team member has used search and match requests, and when they were last active. Click someone to see only their activity.",
  "admin.desc.activity": "Key actions such as logins, searches, and match requests, newest first.",
  "admin.sec.demo": "Demo data",
  "admin.desc.demo": "What this build is, and how to put it back the way it started.",
  "admin.desc.mail": "Change the subject and body of any notification without touching code. Buttons and the schedule block are fixed because the flow depends on them, and {{tags like this}} are filled in when the message is generated \u2014 keep them intact.",
  "empty.noMail": "No emails have been sent yet.",
};
function t(key){
  const e = I18N[key];
  if (e === undefined) return key;
  // Entries used to be {ko, en} pairs; this build carries the English string
  // directly, and the object form is still accepted for anything not converted.
  if (typeof e === "string") return e;
  return e[LANG] || e.en || key;
}
function roleLbl(role){
  return role==="Mentor"?t("role.mentor"):role==="Mentee"?t("role.mentee"):role==="PIC"?t("role.pic"):role;
}
const STATUS_KEYMAP={ "Requested":"st.requested", "Times proposed":"st.proposed", "Scheduled":"st.matched", "Completed":"st.done", "Stuck":"st.stuck", "Cancelled":"st.cancelled", "Missed":"st.missing" };
function statusLbl(s){ const k=STATUS_KEYMAP[s]; return k?t(k):s; }

export default function App(){
  const [theme,setTheme]=useState(()=>{
    try{
      const saved=localStorage.getItem("sc_theme");
      if(saved==="dark"||saved==="light") return saved;
      return (window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";
    }catch{ return "light"; }
  });
  useEffect(()=>{
    document.documentElement.setAttribute("data-theme",theme);
    try{ localStorage.setItem("sc_theme",theme); }catch{}
  },[theme]);
  const lang = "en";
  LANG = lang;
  // Identity. The internal console signed in through Google and checked the
  // address against a staff allowlist; every screen below still reads `session`
  // and `member`, so the demo supplies a fixed reviewer instead of removing the
  // concept. Nothing is gated on it.
  const session = { user: { email: SUPA.DEMO_USER.email } };
  const member = SUPA.DEMO_USER;
  useEffect(() => {
    SUPA.logActivity(SUPA.DEMO_USER.email, SUPA.DEMO_USER.name, "login");
  }, []);

  const [view,setView]=useState("home");              // home | console | directory | scheduling | admin
  const [idleNudgeShow,dismissIdleNudge]=useIdleNudge(view==="matching",25);
  // Both were permission checks in the internal product. The demo has one role
  // and nothing worth restricting, so every action is available.
  const isAdmin = true;
  const canManageTeams = true;
  const [helpTopic,setHelpTopic]=useState(null);
  const [showHeaderTour,setShowHeaderTour]=useState(false);
  const [tourMenuOpen,setTourMenuOpen]=useState(false);
  const [adminSection,setAdminSection]=useState("backup");
  const [adminSectionsMeta,setAdminSectionsMeta]=useState(null);
  const [mailRoleFilter,setMailRoleFilter]=useState("Mentor");
  const [schedDivisionG,setSchedDivisionG]=useState(null);
  const [schedCohortIdG,setSchedCohortIdG]=useState(null);
  const [mailAllQuery,setMailAllQuery]=useState("");
  const [mailAllFailOnly,setMailAllFailOnly]=useState(false);
  const [mailDetailId,setMailDetailId]=useState(null);
  const [paletteOpen,setPaletteOpen]=useState(false);
  useEffect(()=>{
    const onKey=(e)=>{
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){ e.preventDefault(); setPaletteOpen(o=>!o); }
      if(e.key==="Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown",onKey);
    return ()=>window.removeEventListener("keydown",onKey);
  },[]);
  const headerTourFiredRef=useRef(false);
  useEffect(()=>{
    if(!member || view!=="home" || headerTourFiredRef.current) return;
    headerTourFiredRef.current=true;
    let done=false;
    try{ done = localStorage.getItem("mc_header_tour_done_v2")==="1"; }catch{}
    if(!done) setShowHeaderTour(true);
  },[member,view]);
  const dismissHeaderTour=(dontShowAgain)=>{
    if(dontShowAgain){ try{ localStorage.setItem("mc_header_tour_done_v2","1"); }catch{} }
    setShowHeaderTour(false);
  };
  const [onboardSteps,setOnboardSteps]=useState(null);
  const lastOnboardViewRef=useRef(null);
  const viaHeaderNavRef=useRef(false);
  useEffect(()=>{
    if(!member || !ONBOARD_STEPS[view] || showHeaderTour) return;
    if(lastOnboardViewRef.current===view) return;
    lastOnboardViewRef.current=view;
    if(!viaHeaderNavRef.current) return;
    viaHeaderNavRef.current=false;
    let skip={};
    try{ skip=JSON.parse(localStorage.getItem("mc_onboard_skip")||"{}"); }catch{}
    if(!skip[view]) setOnboardSteps(ONBOARD_STEPS[view]);
  },[view,member,showHeaderTour]);
  const dismissOnboard=(dontShowAgain)=>{
    if(dontShowAgain){
      let skip={};
      try{ skip=JSON.parse(localStorage.getItem("mc_onboard_skip")||"{}"); }catch{}
      skip[view]=true;
      try{ localStorage.setItem("mc_onboard_skip",JSON.stringify(skip)); }catch{}
    }
    setOnboardSteps(null);
  };
  const [dirFocus,setDirFocus]=useState(null);        // {id,group} to open in directory
  const [dirOverlayOpen,setDirOverlayOpen]=useState(false);
  const [alumni,setAlumni]=useState(()=>applyIndustryFix(ALUMNI));   // editable in directory → matching recomputes
  // Investment status. In the internal product this came from a separate fund
  // tracker, reconciled against console company names through an alias table
  // because the two systems spelled companies differently. The demo has no
  // second system: status travels with the record, so the badge and the "not in
  // the fund tracker" filter still behave as built.
  const investStatusFor = useCallback((company) => INVEST_STATUS[normalizeCompanyKey(company)] || null, []);

  const [cohorts,setCohorts]=useState(COHORTS_INIT);
  const [cohortId,setCohortId]=useState(null);
  const [,setAdding]=useState(false);
  const [,setBulkAdding]=useState(false);
  const [addTab,setAddTab]=useState("bulk");
  const [newCo,setNewCo]=useState(null);
  const [newDivision,setNewDivision]=useState("");
  const [newProject,setNewProject]=useState("");
  const [,setNewDivisionCustom]=useState(false);
  const [,setNewProjectCustom]=useState(false);
  const [editCohort,setEditCohort]=useState(false);
  const [confirmCohort,setConfirmCohort]=useState(false);
  const [tlDivision,setTlDivision]=useState(null);
  const [matchAllSearch,setMatchAllSearch]=useState(false);
  const [matchAllQuery,setMatchAllQuery]=useState("");
  const [matchPoolScope,setMatchPoolScope]=useState("alumni");
  const [,setConfirmApp]=useState(null);
  const [teamModal,setTeamModal]=useState(null);
  useEffect(()=>{ setTeamModal(null); },[cohortId]);
  const [showAddPanel,setShowAddPanel]=useState(false);
  const [appQuery,setAppQuery]=useState("");
  const [teamPage,setTeamPage]=useState(1);
  const TEAM_PAGE_SIZE=24;
  const [selId,setSel]=useState(APPLICANTS[0].id);
  const [topicsOn]=useState({sector:true,solution:false,problem:false,target:false,exp:false});
  const weights=useMemo(()=>{
    const keys=Object.keys(topicsOn).filter(k=>topicsOn[k]);
    const n=keys.length||1;
    const each=Math.round(100/n);
    const w={sector:0,solution:0,problem:0,target:0,exp:0};
    keys.forEach(k=>w[k]=each);
    return w;
  },[topicsOn]);
  const [query,setQuery]=useState("");
  const [queryEmb,setQueryEmb]=useState(null);
  useEffect(()=>{
    const q=query.trim();
    if(q.length<4){ setQueryEmb(null); return; }
    let go=true;
    const t=setTimeout(async()=>{
      try{ const [v]=await embedTexts([q]); if(go&&v) setQueryEmb(v); }
      catch(e){ console.error("[query embedding failed]",e); }
    },600);
    return ()=>{go=false;clearTimeout(t);};
  },[query]);
  useEffect(()=>{
    if(!session?.user?.email) return;
    const text=(appQuery||query||"").trim();
    if(!text) return;
    const t=setTimeout(()=>SUPA.logActivity(session.user.email,member?.name,"search_console",text),1200);
    return ()=>clearTimeout(t);
    // eslint-disable-next-line
  },[appQuery,query]);
  const [excl,setExcl]=useState({noProfile:false,exited:false,lowCap:false,competitor:false,writeOff:false,mockProfile:false,noInvestRecord:false});
  const [exclMajors,setExclMajors]=useState([]);
  const [exclTech,setExclTech]=useState([]);
  const [recentYearN,setRecentYearN]=useState(0);
  const [aiCache,setAiCache]=useState({});        // {key: rerankMap} cached per applicant+mode (+custom weights / query)
  const [aiStateMap,setAiStateMap]=useState({});  // {key: 'loading'|'done'|'error'}
  const [probSum,setProbSum]=useState({});        // {appId: AI problem summary}
  const [probSumLoading,setProbSumLoading]=useState(false);
  const [solSum,setSolSum]=useState({});          // {appId: AI solution summary}
  const [solSumLoading,setSolSumLoading]=useState(false);
  const [tarSum,setTarSum]=useState({});          // {appId: AI target summary}
  const [tarSumLoading,setTarSumLoading]=useState(false);
  const [headSum,setHeadSum]=useState({});        // {appId: AI one-line company descriptor}
  const [genErr,setGenErr]=useState("");           // last AI-summary error (visible for debugging)
  const [embMap,setEmbMap]=useState({});
  const [whyCache,setWhyCache]=useState({});
  const saveWhy=(key,value)=>{ setWhyCache(m=>({...m,[key]:value})); if(SUPA.storageReady) SUPA.saveWhyCache(key,value).catch(e=>console.error("[insight cache save failed]",e)); };
  const [embBackfillBusy,setEmbBackfillBusy]=useState(false);
  const [embBackfillProg,setEmbBackfillProg]=useState(null);   // {done,total} | null
  const [taxBulkBusy,setTaxBulkBusy]=useState(false);
  const [taxBulkProg,setTaxBulkProg]=useState(null);           // {done,total,company} | null
  const [taxReviewRows,setTaxReviewRows]=useState([]);
  // ---- Matching ledger: applicant  alum pairings, persisted across reloads -----------------
  // record: {applicantId, applicantCompany, applicantBatch, alumId, alumCompany, ts}
  const [matches,setMatches]=useState([]);
  const [meetingNotes,setMeetingNotes]=useState({});   // {"applicantId::alumId": [{ts,text}, ...]} — dated shared entries per match pair
  const [matchesLoaded,setMatchesLoaded]=useState(false);
  const [requests,setRequests]=useState([]);          // match requests moving through the scheduling flow
  const [outbox,setOutbox]=useState([]);              // in-app simulated emails
  const mailAllStats=useMemo(()=>{
    const src=outbox.filter(m=>m.toRole===mailRoleFilter);
    return {
      total:src.length,
      ok:src.filter(m=>m.sendOk===true).length,
      fail:src.filter(m=>m.sendOk===false).length,
    };
  },[outbox,mailRoleFilter]);
  const mailAllFiltered=useMemo(()=>{
    const q=mailAllQuery.trim().toLowerCase();
    let list=outbox;
    if(q) list=list.filter(m=>[m.subject,m.toCompany,m.to,m.body,m.toRole].some(v=>String(v||"").toLowerCase().includes(q)));
    if(mailAllFailOnly) list=list.filter(m=>m.sendOk===false);
    return list;
  },[outbox,mailAllQuery,mailAllFailOnly]);
  const mailByRole=useMemo(()=>{
    const roles=["Mentor","Mentee","PIC"];
    const out={};
    roles.forEach(r=>{
      out[r]=mailAllFiltered.filter(m=>m.toRole===r).sort((a,b)=>new Date(b.ts)-new Date(a.ts));
    });
    return out;
  },[mailAllFiltered]);
  const mailDetailObj=useMemo(()=>outbox.find(m=>m.id===mailDetailId)||null,[outbox,mailDetailId]);
  const [schedLoaded,setSchedLoaded]=useState(false);
  const [schedRole,setSchedRole]=useState("PIC");
  const [schedSel,setSchedSel]=useState(null);         // selected request id in SCHEDULING
  const [schedBackTo,setSchedBackTo]=useState(null);
  const [schedOverlayOpen,setSchedOverlayOpen]=useState(false);
  const [schedSearch,setSchedSearch]=useState("");
  useEffect(()=>{
    if(!session?.user?.email) return;
    const text=(schedSearch||"").trim();
    if(!text) return;
    const t=setTimeout(()=>SUPA.logActivity(session.user.email,member?.name,"search_scheduling",text),1200);
    return ()=>clearTimeout(t);
    // eslint-disable-next-line
  },[schedSearch]);
  const [reqDraft,setReqDraft]=useState(null);         // {applicant,alum} awaiting email confirm before sending
  useEffect(()=>{   // load once on mount from artifact persistent storage
    let go=true;
    (async()=>{
      if(go) setMatchesLoaded(true);
    })();
    return ()=>{go=false;};
  },[]);
  useEffect(()=>{ setSchedLoaded(true); },[]);
  const pushOutbox=useCallback((e)=>{
    setOutbox(o=>[{id:genId("mail"),ts:new Date().toISOString(),...e},...o]);
    if(SUPA.storageReady) SUPA.insertOutbox(e).catch(err=>console.error("[outbox] save failed:",err));
  },[]);
  const sendReminder=useCallback(async(req)=>{
    try{
      let to,toRole,toCompany,tpl;
      if(req.status==="Requested"){
        to=req.mentorEmail||emailFor(req.mentorCompany); toRole="Mentor"; toCompany=req.mentorCompany;
        tpl=tplToMentorReminder(req);
      }else if(req.status==="Times proposed"){
        const waitingRole=(req.proposedBy||"Mentor")==="Mentor"?"Mentee":"Mentor";
        toRole=waitingRole;
        if(waitingRole==="Mentor"){ to=req.mentorEmail||emailFor(req.mentorCompany); toCompany=req.mentorCompany; tpl=tplToMentorFromMenteeReminder(req); }
        else{ to=req.menteeEmail||emailFor(req.menteeCompany); toCompany=req.menteeCompany; tpl=tplToMenteeReminder(req); }
      }else return false;
      const r1=await sendMail({to,subject:tpl.subject,html:tpl.html});
      pushOutbox({to,toRole,toCompany,requestId:req.id,kind:"remind",subject:tpl.subject,body:tpl.html,sendOk:r1.ok,sendError:r1.ok?null:r1.error});
      return true;
    }catch(e){ console.error("[reminder] send failed:",e); return false; }
  },[pushOutbox]);
  const openReqForPair=useCallback((appId,alumId)=>requests.filter(r=>r.menteeId===appId&&r.mentorId===alumId&&r.status!=="Scheduled"&&r.status!=="Completed"&&r.status!=="Missed"&&r.status!=="Cancelled").slice(-1)[0]||null,[requests]);
  const requestMatch=useCallback((applicant,alum,mentorEmail,menteeEmail,picEmails,picNames)=>{
    const me=(mentorEmail||emailFor(alum.company)).trim(), mte=(menteeEmail||emailFor(applicant.company)).trim();
    const pics=(Array.isArray(picEmails)?picEmails:[]).map(p=>p.trim()).filter(Boolean);
    const picNamesArr=(Array.isArray(picNames)?picNames:[]).map(n=>(n||"").trim());
    if(session?.user?.email) SUPA.logActivity(session.user.email,member?.name,"request_match",`${applicant.company} → ${alum.company} · PIC ${pics.join(", ")||"unassigned"}`);
    const req={id:genId("req"),menteeId:applicant.id,menteeCompany:applicant.company,menteeBatch:applicant.batch??null,menteeEmail:mte,
      mentorId:alum.id,mentorCompany:alum.company,mentorEmail:me,status:"Requested",proposedSlots:[],blockedSlots:[],finalSlot:null,
      mentorCeo:alum.ceo||null,menteeAttendee:null,menteeOneliner:applicant.oneliner??null,picEmails:pics,picNames:picNamesArr,
      createdTs:new Date().toISOString(),updatedTs:new Date().toISOString()};

    console.log("[request] requestMatch called; storage ready =",SUPA.storageReady,"| menteeId =",applicant.id);
    if(SUPA.storageReady){
      (async()=>{
        const row=await SUPA.insertRequest(req);
        if(!row){
          console.error("[request] save failed");
          pushOutbox({to:me,toRole:"Mentor",toCompany:alum.company,requestId:req.id,kind:"request",
            subject:`[${BRAND}] Meeting request from ${applicant.company} — please pick your available times`,
            body:`Hello ${alum.company}.\n\nWe think ${applicant.company} would get a lot out of a conversation with you, so we are requesting a mentoring session. Use the link in the email to pick times that work.`,
            sendOk:false,sendError:"Could not save the request — storage error"});
          return;
        }
        const saved={...req,id:row.id,mentorToken:row.mentor_token,menteeToken:row.mentee_token};
        setRequests(rs=>rs.map(r=>r.id===req.id?saved:r));
        const m=tplToMentor(saved);
        const r1=await sendMail({to:me,subject:m.subject,html:m.html});
        pushOutbox({to:me,toRole:"Mentor",toCompany:alum.company,requestId:saved.id,kind:"request",
          subject:m.subject, body:m.html, sendOk:r1.ok, sendError:r1.ok?null:r1.error});
        const rl=tplRelacjaRequested(saved);
        const r2=await sendMail({to:picList(saved),subject:rl.subject,html:rl.html});
        pushOutbox({to:picDisplay(saved),toRole:"PIC",requestId:saved.id,kind:"requested",
          subject:rl.subject, body:rl.html, sendOk:r2.ok, sendError:r2.ok?null:r2.error});
      })();
    }else{
      pushOutbox({to:me,toRole:"Mentor",toCompany:alum.company,requestId:req.id,kind:"request",
        subject:`[${BRAND}] Meeting request from ${applicant.company} — please pick your available times`,
        body:`Hello ${alum.company}.\n\nWe think ${applicant.company} would get a lot out of a conversation with you, so we are requesting a mentoring session. Use the link in the email to pick times that work.`,
        sendOk:false,sendError:"No storage connection — nothing was sent"});
      pushOutbox({to:picDisplay(req),toRole:"PIC",requestId:req.id,kind:"requested",
        subject:`[${BRAND}] Request sent — ${applicant.company} → ${alum.company}`,
        body:`A meeting request from ${applicant.company} has gone out to ${alum.company}. Waiting on the mentor to propose times.`,
        sendOk:false,sendError:"No storage connection — nothing was sent"});
    }

    setRequests(rs=>[...rs,req]);
    return req.id;
  },[pushOutbox,session,member]);
  // Admin: cancel a meeting or send it back for rescheduling.
  //
  // In the internal product a server function did this in one shot — delete the
  // calendar event, drop the confirmed match, move the request status — because
  // those three had to succeed or fail together. The demo has no calendar and no
  // server, so the same state transition happens locally and the previously
  // confirmed slot is remembered as blocked, exactly as the server used to.
  const adminAction=useCallback(async(req,action)=>{
    try{
      const d={ prevSlot:req.finalSlot||null,
        request:{ blockedSlots:[...(req.blockedSlots||[]), ...(req.finalSlot?[req.finalSlot]:[])] } };
      const info={...req,prevSlot:d.prevSlot,blockedSlots:d.request?.blockedSlots||[]};

      // Persist, then update the screen.
      if(SUPA.storageReady) await SUPA.deleteMatch(req.id).catch(()=>{});
      setMatches(ms=>ms.filter(m=>m.requestId!==req.id));
      if(action==="cancel"){
        if(SUPA.storageReady) SUPA.updateRequest(req.id,{status:"Cancelled",finalSlot:null,meetLink:null}).catch(()=>{});
        setRequests(rs=>rs.map(r=>r.id===req.id?{...r,status:"Cancelled",meetLink:null,gcalEventId:null}:r));
      }else{
        if(SUPA.storageReady) SUPA.updateRequest(req.id,{status:"Requested",proposedSlots:[],finalSlot:null,blockedSlots:info.blockedSlots,meetLink:null}).catch(()=>{});
        setRequests(rs=>rs.map(r=>r.id===req.id
          ?{...r,status:"Requested",proposedSlots:[],blockedSlots:info.blockedSlots,finalSlot:null,prevSlot:d.prevSlot||null,meetLink:null}:r));
        if(SUPA.storageReady) SUPA.updateRequest(req.id,{prevSlot:d.prevSlot||null}).catch(()=>{});
      }

      if(action==="cancel"){
        const t=tplCancelled(info);
        const r1=await sendMail({to:req.mentorEmail,subject:t.subject,html:t.html});
        pushOutbox({to:req.mentorEmail,toRole:"Mentor",requestId:req.id,kind:"cancelled",subject:t.subject,body:t.html,sendOk:r1.ok,sendError:r1.ok?null:r1.error});
        const r2=await sendMail({to:req.menteeEmail,subject:t.subject,html:t.html});
        pushOutbox({to:req.menteeEmail,toRole:"Mentee",requestId:req.id,kind:"cancelled",subject:t.subject,body:t.html,sendOk:r2.ok,sendError:r2.ok?null:r2.error});
        const rl=tplRelacjaCancelled(info);
        const r3=await sendMail({to:picList(req),subject:rl.subject,html:rl.html});
        pushOutbox({to:picDisplay(req),toRole:"PIC",requestId:req.id,kind:"cancelled",
          subject:rl.subject,body:rl.html,sendOk:r3.ok,sendError:r3.ok?null:r3.error});
      }else{
        const m=tplRescheduleToMentor(info,"Mentor");
        const r1=await sendMail({to:req.mentorEmail,subject:m.subject,html:m.html});
        pushOutbox({to:req.mentorEmail,toRole:"Mentor",requestId:req.id,kind:"rescheduled",
          subject:m.subject,body:m.html,sendOk:r1.ok,sendError:r1.ok?null:r1.error});
        const e=tplRescheduleToMentor(info,"Mentee");
        const r2=await sendMail({to:req.menteeEmail,subject:e.subject,html:e.html});
        pushOutbox({to:req.menteeEmail,toRole:"Mentee",requestId:req.id,kind:"rescheduled",subject:e.subject,body:e.html,sendOk:r2.ok,sendError:r2.ok?null:r2.error});
        const rl=tplRelacjaRescheduled(info,"PIC");
        const r3=await sendMail({to:picList(req),subject:rl.subject,html:rl.html});
        pushOutbox({to:picDisplay(req),toRole:"PIC",requestId:req.id,kind:"rescheduled",subject:rl.subject,body:rl.html,sendOk:r3.ok,sendError:r3.ok?null:r3.error});
      }
      alertDialog(action==="cancel"?"The meeting has been cancelled and both sides have been notified.":"A new time has been requested from the mentor.");
      return true;
    }catch(e){
      console.error("[admin]",action,"threw:",e);
      alertDialog("An error occurred while processing.\n\n"+String(e.message||e));
      return false;
    }
  },[pushOutbox]);

  const onCancel=useCallback((req)=>adminAction(req,"cancel"),[adminAction]);
  const onReschedule=useCallback((req)=>adminAction(req,"reschedule"),[adminAction]);

  const setReqStatusSimple=useCallback(async(req,status)=>{
    try{
      if(SUPA.storageReady) await SUPA.updateRequest(req.id,{status});
      setRequests(rs=>rs.map(r=>r.id===req.id?{...r,status}:r));
      return true;
    }catch(e){
      console.error("[status change]",status,"failed:",e);
      alertDialog("An error occurred while processing.");
      return false;
    }
  },[]);
  const onMarkMissed=useCallback((req)=>setReqStatusSimple(req,"Missed"),[setReqStatusSimple]);
  const onUnmarkMissed=useCallback((req)=>setReqStatusSimple(req,"Scheduled"),[setReqStatusSimple]);

  const proposeSlots=useCallback(async(reqId,windows,durationMin,proposer="Mentor",attendee)=>{
    const attPatch=proposer==="Mentor"?{mentorCeo:attendee||null}:{menteeAttendee:attendee||null};
    setRequests(rs=>rs.map(r=>r.id===reqId?{...r,status:"Times proposed",proposedSlots:windows,proposedBy:proposer,durationMin:durationMin||60,...attPatch,updatedTs:new Date().toISOString()}:r));
    if(SUPA.storageReady) SUPA.updateRequest(reqId,attPatch).catch(()=>{});
    const req=requests.find(r=>r.id===reqId); if(!req) return;
    if(proposer==="Mentor"){
      pushOutbox({to:picDisplay(req),toRole:"PIC",requestId:reqId,kind:"notify",
        subject:`[${BRAND}] ${req.mentorCompany} proposed available times`,
        body:`${req.mentorCompany} proposed ${windows.length} time window(s) of ${durationMin||60} minutes for ${req.menteeCompany}. Waiting on the mentee to confirm one.`});
      const to=req.menteeEmail||emailFor(req.menteeCompany);
      const tpl=tplToMentee(req);
      const r1=await sendMail({to,subject:tpl.subject,html:tpl.html});
      pushOutbox({to,toRole:"Mentee",toCompany:req.menteeCompany,requestId:reqId,kind:"finalize",subject:tpl.subject,body:tpl.html,sendOk:r1.ok,sendError:r1.ok?null:r1.error});
    }else{
      pushOutbox({to:picDisplay(req),toRole:"PIC",requestId:reqId,kind:"notify",
        subject:`[${BRAND}] ${req.menteeCompany} proposed new meeting times`,
        body:`${req.menteeCompany} proposed ${windows.length} time window(s). Waiting on ${req.mentorCompany} to confirm one.`});
      const to=req.mentorEmail||emailFor(req.mentorCompany);
      const tpl=tplToMentorFromMentee(req);
      const r1=await sendMail({to,subject:tpl.subject,html:tpl.html});
      pushOutbox({to,toRole:"Mentor",toCompany:req.mentorCompany,requestId:reqId,kind:"finalize",subject:tpl.subject,body:tpl.html,sendOk:r1.ok,sendError:r1.ok?null:r1.error});
    }
  },[requests,pushOutbox]);
  const finalizeSlot=useCallback(async(reqId,slot,mentorAttendee,menteeAttendee)=>{
    const attPatch={};
    if(mentorAttendee) attPatch.mentorCeo=mentorAttendee;
    if(menteeAttendee) attPatch.menteeAttendee=menteeAttendee;
    setRequests(rs=>rs.map(r=>r.id===reqId?{...r,status:"Scheduled",finalSlot:slot,...attPatch,updatedTs:new Date().toISOString()}:r));
    if(SUPA.storageReady&&Object.keys(attPatch).length) SUPA.updateRequest(reqId,attPatch).catch(()=>{});
    const req={...(requests.find(r=>r.id===reqId)||{}),...attPatch}; if(!req.id) return;
    setMatches(ms=>[...ms,{applicantId:req.menteeId,applicantCompany:req.menteeCompany,applicantBatch:req.menteeBatch,
      alumId:req.mentorId,alumCompany:req.mentorCompany,ts:slotISO(slot),requestId:reqId}]);
    pushOutbox({to:picDisplay(req),toRole:"PIC",requestId:reqId,kind:"confirmed",
      subject:`[${BRAND}] Meeting confirmed — ${req.mentorCompany} × ${req.menteeCompany}`,
      body:`${req.menteeCompany} and ${req.mentorCompany} are confirmed for ${slotLabel(slot)}.`});
    const info={...req,finalSlot:slot};
    const tm=tplConfirmed(info,"Mentor");
    const r1=await sendMail({to:req.mentorEmail,subject:tm.subject,html:tm.html});
    pushOutbox({to:req.mentorEmail,toRole:"Mentor",toCompany:req.mentorCompany,requestId:reqId,kind:"confirmed",subject:tm.subject,body:tm.html,sendOk:r1.ok,sendError:r1.ok?null:r1.error});
    const te=tplConfirmed(info,"Mentee");
    const r2=await sendMail({to:req.menteeEmail,subject:te.subject,html:te.html});
    pushOutbox({to:req.menteeEmail,toRole:"Mentee",toCompany:req.menteeCompany,requestId:reqId,kind:"confirmed",subject:te.subject,body:te.html,sendOk:r2.ok,sendError:r2.ok?null:r2.error});
  },[requests,pushOutbox]);
  const openRequest=useCallback((reqId,role,backTo)=>{ setSchedSel(reqId); if(role) setSchedRole(role); setSchedBackTo(backTo||null); setView("scheduling"); },[]);
  const declineSlots=useCallback(async(reqId,byWho="Mentee")=>{
    const req=requests.find(r=>r.id===reqId); if(!req) return;
    if(byWho==="Mentee"){
      setRequests(rs=>rs.map(r=>r.id===reqId?{...r,status:"Requested",proposedSlots:[],proposedBy:null,updatedTs:new Date().toISOString()}:r));
      const to=req.menteeEmail||emailFor(req.menteeCompany);
      const tpl=tplToMenteeRepropose(req);
      const r1=await sendMail({to,subject:tpl.subject,html:tpl.html});
      pushOutbox({to,toRole:"Mentee",toCompany:req.menteeCompany,requestId:reqId,kind:"repropose",subject:tpl.subject,body:tpl.html,sendOk:r1.ok,sendError:r1.ok?null:r1.error});
      pushOutbox({to:picDisplay(req),toRole:"PIC",requestId:reqId,kind:"declined",
        subject:`[${BRAND}] Mentee is proposing times — ${req.menteeCompany} × ${req.mentorCompany}`,
        body:`${req.menteeCompany} could not make any of the mentor\u2019s times, so they are proposing their own.`});
    }else{
      setRequests(rs=>rs.map(r=>r.id===reqId?{...r,status:"Stuck",updatedTs:new Date().toISOString()}:r));
      const mentorMail=req.mentorEmail||emailFor(req.mentorCompany), menteeMail=req.menteeEmail||emailFor(req.menteeCompany);
      const t27=tplStuckToMentor(req), t28=tplStuckToMentee(req), t29=tplRelacjaStuck(req);
      const r1=await sendMail({to:mentorMail,subject:t27.subject,html:t27.html});
      pushOutbox({to:mentorMail,toRole:"Mentor",toCompany:req.mentorCompany,requestId:reqId,kind:"stuck",subject:t27.subject,body:t27.html,sendOk:r1.ok,sendError:r1.ok?null:r1.error});
      const r2=await sendMail({to:menteeMail,subject:t28.subject,html:t28.html});
      pushOutbox({to:menteeMail,toRole:"Mentee",toCompany:req.menteeCompany,requestId:reqId,kind:"stuck",subject:t28.subject,body:t28.html,sendOk:r2.ok,sendError:r2.ok?null:r2.error});
      const r3=await sendMail({to:picList(req),subject:t29.subject,html:t29.html});
      pushOutbox({to:picDisplay(req),toRole:"PIC",requestId:reqId,kind:"stuck",subject:t29.subject,body:t29.html,sendOk:r3.ok,sendError:r3.ok?null:r3.error});
    }
  },[requests,pushOutbox]);

  // ---- Full state persistence: directory edits, cohort/applicant changes, AI summaries & rank cache ----
  // Saved to artifact storage (per-viewer) and restored on load, so the console returns exactly as left.
  const [hydrated,setHydrated]=useState(false);
  const [dbCohortLoaded,setDbCohortLoaded]=useState(!SUPA.storageReady);
  const [dbStatus,setDbStatus]=useState(SUPA.storageReady?"loading":"off");
  const [cohortLoadOk,setCohortLoadOk]=useState(!SUPA.storageReady);
  useEffect(()=>{
    if(!SUPA.storageReady || !member) return;
    let go=true;
    SUPA.fetchEmbeddings().then(embs=>{ if(go && embs && Object.keys(embs).length) setEmbMap(embs); })
      .catch(e=>console.error("[embedding load failed]",e));
    (async()=>{
      try{
        const timings={}, failures={};
        const timed=(name,p,ms=25000)=>{
          const t0=Date.now();
          return Promise.race([
            Promise.resolve(p),
            new Promise((_,rej)=>setTimeout(()=>rej(new Error(`no response within ${ms/1000}s`)),ms)),
          ]).then(v=>{
            const dt=Date.now()-t0; timings[name]=dt+"ms";
            if(dt>1500) console.warn(`[store] ${name} slow: ${dt}ms`);
            return v;
          }).catch(e=>{
            timings[name]="failed: "+String(e&&e.message||e);
            failures[name]=String(e&&e.message||e);
            console.error(`[store] ${name} failed (${Date.now()-t0}ms)`,e);
            return null;
          });
        };
        const cohortP=timed("sc_cohort_state",SUPA.fetchCohortState());
        cohortP.then(cs=>{ if(go) setDbStatus(Array.isArray(cs)&&cs.length?"on":"empty"); });
        cohortP.then(()=>{ if(go && !failures["sc_cohort_state"]) setCohortLoadOk(true); });
        const [cohortState,reqs,mts,notes,aic,sums,obx,whyC,mailTpl,driveNotes,alumOverrides,alumniState]=await Promise.all([
          cohortP,
          timed("sc_requests",SUPA.fetchRequests()),
          timed("sc_matches",SUPA.fetchMatches()),
          timed("sc_notes",SUPA.fetchNotes()),
          timed("sc_ai_cache",SUPA.fetchAiCache()),
          timed("sc_summaries",SUPA.fetchSummaries()),
          timed("sc_outbox",SUPA.fetchOutbox()),
          timed("sc_why_cache",SUPA.fetchWhyCache()),
          timed("sc_mail_templates",SUPA.fetchMailTemplates()),
          timed("sc_meeting_note_cache",SUPA.fetchMeetingNoteCache()),
          timed("sc_alum_overrides",SUPA.fetchAlumOverrides()),
          timed("sc_alumni_state",SUPA.fetchAlumniState()),
        ]);
        try{ window.__scLoadTimings=timings; }catch(e){}
        console.info("[store] initial load timings",timings);
        if(!go) return;
        setMailTemplateOverrides(mailTpl);
        if(whyC && Object.keys(whyC).length) setWhyCache(whyC);
        if(Array.isArray(cohortState)&&cohortState.length) setCohorts(cohortState.map(c=>({
          ...c, applicants:(c.applicants||[]).map(a=>a.fromFinalistSheet?hydrateFinalist(a):a),
        })));
        if(Array.isArray(alumniState)&&alumniState.length) setAlumni(applyIndustryFix(alumniState));
        if(driveNotes && Object.keys(driveNotes).length){
          setAlumni(list=>list.map(a=>driveNotes[a.id]&&!a.driveNoteText?{...a,driveNoteText:driveNotes[a.id].text||"",driveNoteUrl:driveNotes[a.id].url||"",driveNoteFile:driveNotes[a.id].fileName||""}:a));
        }
        if(alumOverrides && Object.keys(alumOverrides).length){
          setAlumni(list=>list.map(a=>alumOverrides[a.id]?{...alumOverrides[a.id],...a}:a));
        }
        if(Array.isArray(reqs)) setRequests(reqs);
        if(Array.isArray(mts))  setMatches(mts);
        if(Array.isArray(obx)&&obx.length) setOutbox(obx);
        if(notes && Object.keys(notes).length) setMeetingNotes(notes);
        if(aic && Object.keys(aic).length) setAiCache(c=>({...aic,...c}));
        if(sums){
          if(Object.keys(sums.p).length) setProbSum(x=>({...sums.p,...x}));
          if(Object.keys(sums.s).length) setSolSum(x=>({...sums.s,...x}));
          if(Object.keys(sums.t).length) setTarSum(x=>({...sums.t,...x}));
          if(Object.keys(sums.h).length) setHeadSum(x=>({...sums.h,...x}));
        }
      }catch(e){ if(go) setDbStatus("error"); }
      finally{ if(go) setDbCohortLoaded(true); }
    })();
    return ()=>{go=false;};
  },[member]);
  // Everything the console reads comes from the store, which seeds itself on
  // first read. Nothing to load here beyond flipping the flag the rest of the
  // screen waits on.
  useEffect(()=>{ setHydrated(true); },[]);
  const [cohortSaveStatus,setCohortSaveStatus]=useState("idle");   // idle|saving|saved|error
  const cohortSaveTimer=useRef(null);
  const cohortPending=useRef(null);
  useEffect(()=>{ if(!hydrated || !dbCohortLoaded || !cohortLoadOk) return;
    if(SUPA.storageReady){
      setCohortSaveStatus("saving");
      clearTimeout(cohortSaveTimer.current);
      cohortPending.current=cohorts.map(c=>({...c,applicants:(c.applicants||[]).map(a=>{
        if(!a.fromFinalistSheet) return a;
        const {uploadedText,target,...rest}=a; return rest;
      })}));
      cohortSaveTimer.current=setTimeout(()=>{
        const payload=cohortPending.current; cohortPending.current=null;
        SUPA.saveCohortState(payload)
          .then(()=>setCohortSaveStatus("saved"))
          .catch(e=>{ console.error("[cohort save failed]",e); setCohortSaveStatus("error"); });
      },1200);
    }
  },[cohorts,hydrated,dbCohortLoaded,cohortLoadOk]);
  useEffect(()=>{
    const flush=()=>{
      if(!cohortPending.current) return;
      clearTimeout(cohortSaveTimer.current);
      const payload=cohortPending.current; cohortPending.current=null;
      SUPA.saveCohortState(payload).catch(e=>console.error("[cohort save failed on flush]",e));
    };
    const onHide=()=>{ if(document.visibilityState==="hidden") flush(); };
    document.addEventListener("visibilitychange",onHide);
    window.addEventListener("beforeunload",flush);
    return ()=>{ document.removeEventListener("visibilitychange",onHide); window.removeEventListener("beforeunload",flush); };
  },[]);
  const alumniSaveTimer=useRef(null);
  useEffect(()=>{
    if(!hydrated || !dbCohortLoaded || !SUPA.storageReady) return;
    clearTimeout(alumniSaveTimer.current);
    alumniSaveTimer.current=setTimeout(()=>{ SUPA.saveAlumniState(alumni).catch(e=>console.error("[portfolio save failed]",e)); },800);
    return ()=>clearTimeout(alumniSaveTimer.current);
  },[alumni,hydrated,dbCohortLoaded]);
  const noteKey=(appId,alumId)=>appId+"::"+alumId;
  const normEntries=(v)=>{ if(!v) return []; if(typeof v==="string") return v.trim()?[{ts:null,text:v}]:[]; return Array.isArray(v)?v:[]; };
  const getEntries=useCallback((appId,alumId)=>normEntries(meetingNotes[noteKey(appId,alumId)]),[meetingNotes]);
  const getEntriesForReq=useCallback((appId,alumId,reqId)=>
    normEntries(meetingNotes[noteKey(appId,alumId)]).filter(e=>e.requestId===reqId),[meetingNotes]);
  const getOtherEntries=useCallback((appId,alumId,reqId)=>
    normEntries(meetingNotes[noteKey(appId,alumId)]).filter(e=>e.requestId&&e.requestId!==reqId),[meetingNotes]);
  const addNote=useCallback((appId,alumId,text,audio,dur,reqId)=>{
    const t=(text||"").trim(); if(!t&&!audio) return;
    setMeetingNotes(n=>{ const k=noteKey(appId,alumId); const arr=normEntries(n[k]).slice();
      const e={ts:new Date().toISOString(),requestId:reqId||null}; if(t) e.text=t; if(audio){ e.audio=audio; e.dur=dur||0; }
      arr.push(e); return {...n,[k]:arr}; });

    if(SUPA.storageReady){
      (async()=>{
        await SUPA.insertNote(appId,alumId,t,audio,reqId);
        const req=reqId?requests.find(r=>r.id===reqId):null;
        if(req&&req.status==="Scheduled"){
          await SUPA.updateRequest(req.id,{status:"Completed"});
          setRequests(rs=>rs.map(r=>r.id===req.id?{...r,status:"Completed"}:r));
          console.log("[notes] meeting marked complete:",req.mentorCompany,"↔",req.menteeCompany);
        }
      })();
    }
  },[requests]);
  const deleteNote=useCallback((appId,alumId,idx)=>{
    setMeetingNotes(n=>{
      const k=noteKey(appId,alumId); const arr=normEntries(n[k]).slice();
      const removed=arr[idx]; arr.splice(idx,1);
      if(removed?.requestId){
        const stillHasNotes=arr.some(e=>e.requestId===removed.requestId);
        if(!stillHasNotes){
          const req=requests.find(r=>r.id===removed.requestId);
          if(req&&req.status==="Completed"){
            if(SUPA.storageReady) SUPA.updateRequest(req.id,{status:"Scheduled"}).catch(e=>console.error("[notes] could not revert status:",e));
            setRequests(rs=>rs.map(r=>r.id===req.id?{...r,status:"Scheduled"}:r));
          }
        }
      }
      return {...n,[k]:arr};
    });
  },[requests]);
  const matchesForAlum=useCallback((alumId)=>matches.filter(m=>m.alumId===alumId).sort((a,b)=>a.ts.localeCompare(b.ts)),[matches]);
  const matchesForApplicant=useCallback((appId)=>matches.filter(m=>m.applicantId===appId).sort((a,b)=>a.ts.localeCompare(b.ts)),[matches]);
  // Wipe all saved state (per-viewer) back to baked-in defaults, then reload for a clean slate.
  // Wipes everything this browser has saved and re-seeds from demo-data.js.
  // Reloading afterwards is deliberate: half the state lives in React and would
  // otherwise be written straight back over the fresh seed.
  const resetAll=useCallback(async()=>{
    SUPA.resetDemoData();
    if(typeof window!=="undefined" && window.location) window.location.reload();
  },[]);
  const alumLoad=useMemo(()=>{const m={};matches.forEach(x=>{m[x.alumId]=(m[x.alumId]||0)+1;});return m;},[matches]);   // {alumId: # matches}
  const MENTOR_CAP=3;   // an alum is "full" once matched to this many startups
  const ALL_COHORT="__all__";
  const isAllCohorts=cohortId===ALL_COHORT;
  const cohort=isAllCohorts?null:(cohorts.find(c=>c.id===cohortId)||cohorts[0]);
  const applicants=isAllCohorts
    ? cohorts.flatMap(c=>c.applicants.map(a=>({...a,_cohortName:c.name})))
    : cohortId==='portfolio' ? alumni.filter(a=>!a.isMentor).map(alumAsApplicant)
    : cohortId==='mentor' ? alumni.filter(a=>a.isMentor).map(alumAsApplicant)
    : cohort.applicants;
  const app=applicants.find(a=>a.id===selId)||applicants[0]||null;
  const appEmbFields = app ? (embMap[app.id]||null) : null;
  const teamsFiltered=appQuery.trim()
    ? applicants.filter(a=>(((a.company||"")+" "+(a.ceo||"")+" "+(a.sector||[]).join(" ")).toLowerCase().includes(appQuery.trim().toLowerCase())))
    : applicants;
  const teamsTotalPages=Math.max(1,Math.ceil(teamsFiltered.length/TEAM_PAGE_SIZE));
  const teamsPageItems=teamsFiltered.slice((teamPage-1)*TEAM_PAGE_SIZE,teamPage*TEAM_PAGE_SIZE);
  useEffect(()=>{ setTeamPage(1); },[cohortId,appQuery]);
  const alumById=useMemo(()=>{const m={};alumni.forEach(a=>m[a.id]=a);return m;},[alumni]);
  const maxCohortYear=useMemo(()=>cohorts.reduce((mx,c)=>c.id!=='portfolio'?Math.max(mx,c.year||0):mx,0),[cohorts]);
  const ALL_CANDIDATES=useMemo(()=>{
    const alumCands=alumni.map(a=>({...a,_kind:'alum',_division:null,_project:null,_cohortId:null}));
    const teamCands=cohorts.filter(c=>c.id!=='portfolio').flatMap(c=>
      c.applicants.map(x=>({...x,_kind:'team',_division:c.division||'',_project:c.project||c.name||'',_cohortId:c.id,_year:c.year,
        sector:x.sector||[],adviseTopics:x.adviseTopics||[],prov:x.prov||{}}))
    );
    return [...alumCands,...teamCands];
  },[alumni,cohorts]);
  const embBackfillNeedN=useMemo(()=>{
    const ids=new Set();
    ALL_CANDIDATES.forEach(c=>{
      if(needsReembed(c,embMap[c.id])) ids.add(c.id);
      if(needsResummary(c.id,probSum)) ids.add(c.id);
    });
    return ids.size;
  },[ALL_CANDIDATES,embMap,probSum]);
  const poolScopeOptions=useMemo(()=>{
    const projectOpts=cohorts.filter(c=>c.id!=='portfolio'&&c.applicants.length>0)
      .map(c=>({id:c.id,label:`${c.division?c.division+' · ':''}${c.project||c.name}`}));
    return [{id:'all',label:'All (portfolio companies + all teams)'},{id:'alumni',label:'Portfolio companies only'},...projectOpts];
  },[cohorts]);
  const scopedCandidates=useMemo(()=>{
    if(matchPoolScope==='all') return ALL_CANDIDATES;
    if(matchPoolScope==='alumni') return ALL_CANDIDATES.filter(c=>c._kind==='alum');
    return ALL_CANDIDATES.filter(c=>c._kind==='team'&&c._cohortId===matchPoolScope);
  },[ALL_CANDIDATES,matchPoolScope]);
  const CAND_IDX=useMemo(()=>buildIndex(scopedCandidates,embMap),[scopedCandidates,embMap]);

  const updateApplicant=(id,patch)=>{
    if(cohortId==='portfolio'||cohortId==='mentor'){
      const row=applicants.find(a=>a.id===id);
      const alumId=row?.alumId||id.replace(/^pf-/,'');
      const pp={}; ['sector','problem','solution','target'].forEach(k=>{const ov=Array.isArray(row?.[k])?row[k].join(', '):(row?.[k]||'');const nv=Array.isArray(patch[k])?patch[k].join(', '):(patch[k]||'');if(nv!==ov&&nv)pp[k]='real';});
      editAlum(alumId,patch,pp);
      return;
    }
    setCohorts(cs=>cs.map(c=>c.id!==cohortId?c:{...c,applicants:c.applicants.map(a=>a.id===id?{...a,...patch}:a)}));
  };
  // global editors used by the directory (any cohort / any alum); edits flow straight into the console
  const updateApplicantAny=(id,patch)=>setCohorts(cs=>cs.map(c=>({...c,applicants:c.applicants.map(a=>a.id===id?{...a,...patch}:a)})));
  const editAlum=(id,patch,provPatch)=>{
    setAlumni(list=>list.map(a=>a.id===id?{...a,...patch,prov:{...a.prov,...(provPatch||{})}}:a));
  };
  const openInDirectory=(id,group,fromMatching)=>{
    setDirFocus({id,group});
    if(fromMatching){ setDirOverlayOpen(true); return; }
    setView("directory");
  };
  const newAlumFromApplicant=(a)=>({
    id:genId("alum"), batch:null, company:a.company||"", ceo:a.ceo||"", email:a.email||"", phone:a.phone||"",
    sector:a.sector||[], problem:a.problem||"", solution:a.solution||"", target:a.target||"", history:a.history||"",
    tips:false, irDeck:"", press:[], mentorCapacity:2, adviseTopics:[], prov:{}, isMockProfile:false, exited:false, noProfile:false,
  });
  const addApplicant=async(a)=>{
    const nm=(a.company||"").trim().toLowerCase();
    if(cohortId==='portfolio'||cohortId==='mentor'){
      const isMentorAdd=cohortId==='mentor';
      const pool=alumni.filter(x=>!!x.isMentor===isMentorAdd);
      if(nm && pool.some(x=>(x.company||"").trim().toLowerCase()===nm)){
        if(!(await confirmDialog(`A ${isMentorAdd?'mentor':'portfolio company'} with the same name already exists.\n\nAdd it anyway?`))) return;
      }
      const newAlum={...newAlumFromApplicant(a),...(isMentorAdd?{isMentor:true,batch:999}:{})};
      setAlumni(list=>[...list,newAlum]);
      const appRow=alumAsApplicant(newAlum);
      setSel(appRow.id); setAdding(false);
      return;
    }
    const sameDivision=cohorts.filter(c=>(c.division||"")===(cohort?.division||""));
    if(nm && sameDivision.some(c=>c.applicants.some(x=>(x.company||"").trim().toLowerCase()===nm))){
      if(!(await confirmDialog(`A company named '${a.company}' already exists within the same division.\n\nAdd it anyway?`))) return;
    }
    setCohorts(cs=>cs.map(c=>c.id!==cohortId?c:{...c,applicants:[...c.applicants,a]}));setSel(a.id);setAdding(false);
  };
  const addManyApplicants=(list)=>{
    if(!list||!list.length) return;
    if(cohortId==='portfolio'||cohortId==='mentor'){
      const isMentorAdd=cohortId==='mentor';
      const newAlums=list.map(a=>({...newAlumFromApplicant(a),...(isMentorAdd?{isMentor:true,batch:999}:{})}));
      setAlumni(prev=>[...prev,...newAlums]);
      const appRows=newAlums.map(alumAsApplicant);
      setSel(appRows[0].id); setBulkAdding(false);
      return;
    }
    setCohorts(cs=>cs.map(c=>c.id!==cohortId?c:{...c,applicants:[...c.applicants,...list]}));
    setSel(list[0].id); setBulkAdding(false);
  };
  // The original shipped one cohort's finalist roster as a bundled data file so
  // the program team could seed it with a single click. That file held real
  // application text and is gone; the demo cohorts arrive populated instead.
  // Uploading rosters by hand through the "Finalists sheets" tab still works.

  const exportTeamsCsv=()=>{
    const rows=applicants||[];
    if(!rows.length){ toast("No teams to export.","warn"); return; }
    const keys=[];
    const seen=new Set();
    ["company","ceo","email","phone","website","oneliner","interviewGrade","sector","productType",
     "problem","solution","target","history","traction","interviewSummary","interviewNotable",
     "foundedDate","incorporated","sideJob","weeklyHours","uploadedText"].forEach(k=>{ keys.push(k); seen.add(k); });
    rows.forEach(a=>Object.keys(a).forEach(k=>{ if(!seen.has(k)){ keys.push(k); seen.add(k); } }));
    const cell=(v)=>{
      if(v==null) return "";
      if(Array.isArray(v)) return v.map(x=>typeof x==="object"?JSON.stringify(x):String(x)).join(" / ");
      if(typeof v==="object") return JSON.stringify(v);
      return String(v);
    };
    const esc=(t)=>/[",\n\r]/.test(t)?'"'+t.replace(/"/g,'""')+'"':t;
    const csv="\uFEFF"+[keys.join(","), ...rows.map(a=>keys.map(k=>esc(cell(a[k]))).join(","))].join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");
    const stamp=new Date().toISOString().slice(0,10).replace(/-/g,"");
    a.href=url; a.download=`teams_${stamp}.csv`; a.style.display="none";
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast(`Exported ${rows.length} teams with ${keys.length} fields.`,"info");
  };

  const applyFinalists=(plan, removeMissing, targetCohortId)=>{
    const tid = targetCohortId || cohortId;
    if(!plan||!plan.incoming.length) return;
    const SCALAR=["ceo","email","website","sector","productType","interviewGrade",
      "foundedDate","incorporated","sideJob","weeklyHours","irDeckUrl","portfolioLinks",
      "creditsWanted","soloFounder","submittedAt","reviewStatus","sourceOf"];
    const LONG=["oneliner","solution","problem","target","history","interviewSummary",
      "interviewNotable","traction","detail","uploadedText","teamInfo",
      "programExpectation","techHighlight","aiOptimization","creditsNote"];
    const merged=[], added=[], kept=[];
    for(const {f,prev} of plan.incoming){
      if(!prev){ added.push(f); continue; }
      const patch={};
      SCALAR.forEach(k=>{
        const v=f[k];
        const empty = v==null || v==="" || (Array.isArray(v)&&!v.length);
        if(!empty) patch[k]=v;
      });
      LONG.forEach(k=>{
        const nv=String(f[k]??"").trim(), ov=String(prev[k]??"").trim();
        if(nv && nv.length>ov.length) patch[k]=nv;
        else if(ov && nv && nv.length<=ov.length) kept.push(`${prev.company}·${k}`);
      });
      if(f.company && f.company!==prev.company) patch.sheetCompany=f.company;
      patch.fromFinalistSheet=true;
      merged.push({id:prev.id, patch});
    }
    if(kept.length) console.info(`[finalists] kept ${kept.length} stored field(s) that were longer than the uploaded value`, kept.slice(0,20));
    const inKeys=new Set(plan.missing.map(a=>a.id));
    setCohorts(cs=>cs.map(c=>{
      if(c.id!==tid) return c;
      let apps=(c.applicants||[]).map(a=>{
        const m=merged.find(x=>x.id===a.id);
        return m ? {...a, ...m.patch} : a;
      });
      if(removeMissing) apps=apps.filter(a=>!inKeys.has(a.id));
      return {...c, applicants:[...apps, ...added]};
    }));
    if(added.length && tid===cohortId) setSel(added[0].id);
    toast(`Finalists applied - added ${added.length}, updated ${merged.length}${removeMissing&&plan.missing.length?`, removed ${plan.missing.length}`:""}`,"info");
    const needTax=[...added, ...merged.map(m=>({...(cohorts.find(c=>c.id===tid)?.applicants||[]).find(a=>a.id===m.id), ...m.patch}))]
      .filter(a=>a&&a.id&&!a.industryTax);
    if(needTax.length){
      (async()=>{
        const CONCURRENCY=4;
        const patches=[];
        let cursor=0, failed=0;
        const worker=async()=>{
          while(cursor<needTax.length){
            const a=needTax[cursor++];
            try{
              const t=await classifyIndustryTax(a);
              if(t&&t.industryTax) patches.push([a.id,{industryTax:t.industryTax,vertical:t.vertical||[],customerType:t.customerType,problemFn:t.problemFn,stage:t.stage}]);
            }catch(e){ failed++; console.error("[finalists classification failed]",a.company,e); }
          }
        };
        await Promise.all(Array.from({length:Math.min(CONCURRENCY,needTax.length)},worker));
        if(patches.length){
          const byId=new Map(patches);
          setCohorts(cs=>cs.map(c=>c.id!==tid?c:{...c,applicants:(c.applicants||[]).map(a=>byId.has(a.id)?{...a,...byId.get(a.id)}:a)}));
        }
        if(patches.length||failed){
          toast(`Industry classification - ${patches.length} done${failed?`, ${failed} failed`:""}`,failed?"warn":"info");
        }
      })();
    }
  };
  const createCohort=async()=>{
    const div=(newDivision||"").trim();
    const proj=(newProject||"").trim();
    if(!proj){ alertDialog("Please enter a project name."); return; }
    const nm=div?`${div} / ${proj}`:proj;
    if(cohorts.some(c=>c.name.trim().toLowerCase()===nm.toLowerCase())){
      if(!(await confirmDialog(`A cohort named '${nm}' already exists.\n\nCreate another one with the same name anyway?`))) return;
    }
    const id="cohort-"+Date.now();
    setCohorts(cs=>[...cs,{id,name:nm,division:div,project:proj,applicants:[],createdAt:Date.now()}]);
    setCohortId(id);setSel(null);setAdding(false);setShowAddPanel(true);
    setNewCo(null);resetCohortForm();
  };
  const resetCohortForm=()=>{setNewDivision("");setNewDivisionCustom(false);setNewProject("");setNewProjectCustom(false);};
  const startEditCohort=()=>{
    setNewDivision(cohort.division||""); setNewDivisionCustom(!cohort.division);
    setNewProject(cohort.project||cohort.name||""); setNewProjectCustom(!cohort.project);
    setEditCohort(true); setNewCo(null);
  };
  const saveEditCohort=async()=>{
    const div=(newDivision||"").trim(); const proj=(newProject||"").trim();
    if(!proj){ alertDialog("Please enter a project name."); return; }
    const nm=div?`${div} / ${proj}`:proj;
    if(cohorts.some(c=>c.id!==cohortId&&c.name.trim().toLowerCase()===nm.toLowerCase())){
      if(!(await confirmDialog(`A cohort named '${nm}' already exists.\n\nSave with the same name anyway?`))) return;
    }
    setCohorts(cs=>cs.map(c=>c.id===cohortId?{...c,name:nm,division:div,project:proj}:c));
    setEditCohort(false); resetCohortForm();
  };
  const deleteCohort=()=>{if(cohorts.length<=1)return;const rest=cohorts.filter(c=>c.id!==cohortId);setCohorts(rest);setCohortId(null);setSel(null);setConfirmCohort(false);setAdding(false);};
  const removeApplicant=(id)=>{
    const left=applicants.filter(a=>a.id!==id);
    if(cohortId==='portfolio'||cohortId==='mentor'){
      const row=applicants.find(a=>a.id===id);
      const alumId=row?.alumId||id.replace(/^pf-/,'');
      setAlumni(list=>list.filter(a=>a.id!==alumId));
      if(selId===id)setSel(left[0]?left[0].id:null);setConfirmApp(null);
      return;
    }
    setCohorts(cs=>cs.map(c=>c.id!==cohortId?c:{...c,applicants:left}));if(selId===id)setSel(left[0]?left[0].id:null);setConfirmApp(null);
  };

  const [analyzed,setAnalyzed]=useState(false);
  const [snap,setSnap]=useState(null);
  const [wantAI,setWantAI]=useState(false);
  const [ctrlOpen,setCtrlOpen]=useState(true);
  const [aiErr,setAiErr]=useState("");
  const [allBatches,setAllBatches]=useState(false);
  const [batchWidened,setBatchWidened]=useState(false);
  const [noAutoWiden,setNoAutoWiden]=useState(false);
  const WIDEN_SCORE_THRESHOLD = 30;
  const runAnalyze=(over)=>{
    setSnap({weights:{...weights},excl:{...excl},exclMajors:[...exclMajors],exclTech:[...exclTech],
      query,queryEmb,recentYearN,poolScope:matchPoolScope,allBatches,...(over||{})});
    setAnalyzed(true);
  };
  const setBatchScope=(next,widened,stopAuto)=>{
    setAllBatches(next); setBatchWidened(!!widened);
    if(stopAuto) setNoAutoWiden(true);
    runAnalyze({allBatches:next});
    setWantAI(true);
  };
  useEffect(()=>{ setAnalyzed(false); setSnap(null); },[selId,excl,exclMajors,exclTech,query,recentYearN,matchPoolScope]);
  useEffect(()=>{ setAllBatches(false); setBatchWidened(false); setNoAutoWiden(false); },[selId]);
  // The original had an "AI connectivity check" here that pinged each model
  // provider so a failed match could be diagnosed on the spot. Nothing is
  // called over the network any more, so there is nothing to check.

  const runMatch=()=>{ runAnalyze(); setWantAI(true); };


  const computePool=useCallback((who,snapshot)=>{
    const empty={list:[],total:0,dropped:{},kept:0};
    if(!who||!snapshot) return empty;
    const app=who, snap=snapshot;
    let all=scoreAll(app,snap.weights,snap.query.trim(),CAND_IDX,appEmbFields,snap.queryEmb);
    if(app.isPortfolio&&app.alumId) all=all.filter(r=>r.a.id!==app.alumId);
    all=all.filter(r=>r.a.id!==app.id);
    const total=all.length;
    const dropped={};
    const drop=(k)=>{ dropped[k]=(dropped[k]||0)+1; return false; };
    all=all.filter(r=>{
      const isPortfolioCo = r.a._kind==='alum' && !r.a.isMentor;
      if(isPortfolioCo && !snap.allBatches && typeof r.a.batch==='number' && r.a.batch<15) return drop('lowBatch');
      if(snap.excl.noProfile&&r.a.noProfile)return drop('noProfile');
      if(snap.excl.mockProfile&&r.a.isMockProfile)return drop('mockProfile');
      if(snap.excl.exited&&r.a.exited)return drop('exited');
      if(snap.excl.writeOff&&r.a.writeOff)return drop('writeOff');
      r._noInvestRecord=false;
      if(isPortfolioCo){
        const sInfo=investStatusFor(r.a.company);
        if(!sInfo){
          r._noInvestRecord=true;
          if(snap.excl.noInvestRecord) return drop('noInvestRecord');
        } else if(sInfo.status!=="live") return drop('notLive');
      }
      if(snap.exclMajors&&snap.exclMajors.length&&snap.exclMajors.includes(r.a.industryTax?.major))return drop('industry');
      if(snap.exclTech&&snap.exclTech.length&&recTech(r.a).some(t=>snap.exclTech.includes(t)))return drop('tech');
      if(snap.excl.lowCap&&(alumLoad[r.a.id]||0)>=MENTOR_CAP)return drop('lowCap');   // exclude alumni already at full mentoring load
      if(snap.excl.competitor&&r.solSimRaw>0.5&&r.sectorSimRaw>0.55)return drop('competitor');
      if(snap.recentYearN&&r.a._kind==='team'&&typeof r.a._year==='number'&&r.a._year<=maxCohortYear-snap.recentYearN)return drop('oldCohort');
      return true;
    });
    const REL_ORDER={same:0, near:1, unknown:2, cross:3};
    all.sort((x,y)=>{
      const rx=REL_ORDER[industryRel(app,x.a)], ry=REL_ORDER[industryRel(app,y.a)];
      if(rx!==ry) return rx-ry;
      return y.raw-x.raw;
    });
    return {list:all.slice(0,POOL_SIZE), total, dropped, kept:all.length};
  },[CAND_IDX,alumLoad,appEmbFields,maxCohortYear,investStatusFor]);

  const rankedInfo=useMemo(()=>(app&&analyzed&&snap)?computePool(app,snap):{list:[],total:0,dropped:{},kept:0},
    [app,analyzed,snap,computePool]);
  const ranked=rankedInfo.list;

  const poolFp=useMemo(()=>{
    if(!ranked.length) return "0";
    const parts=ranked.map(x=>x.a.id+"|"+dossier(x.a)+"|"+(probSum[x.a.id]||"")+"|"+(solSum[x.a.id]||"")+"|"+(tarSum[x.a.id]||"")).sort();
    return hashStr(parts.join("\n"));
  },[ranked,probSum,solSum,tarSum]);
  const aiKey = (app&&analyzed&&snap) ? ("eng15::"+app.id
      + "::p:"+poolFp
      + (snap.query.trim() ? ("::q:"+snap.query.trim()) : "")) : null;
  const aiMap = aiKey ? (aiCache[aiKey]||null) : null;
  const aiState = aiKey ? (aiStateMap[aiKey]||"idle") : "idle";


  const runAI=useCallback(async()=>{
    if(!app||!aiKey||!analyzed)return;
    setAiStateMap(s=>({...s,[aiKey]:"loading"}));
    try{
      const aForAi=mergeSummaryForAI(app);
      const candForAi=ranked.map(x=>({...x,a:mergeSummaryForAI(x.a)}));
      const {map,usage,partial}=await aiRerank(aForAi,candForAi,(snap?.query||"").trim(),{model:MATCH_MODEL,maxTokens:12000});
      setAiCache(c=>({...c,[aiKey]:map})); setAiStateMap(s=>({...s,[aiKey]:"done"})); if(SUPA.storageReady) SUPA.saveAiCacheEntry(aiKey,map);
      const tok=usage?` (tokens ${((usage.input_tokens||0)+(usage.output_tokens||0)).toLocaleString()})`:"";
      if(partial) toast(`The AI response exceeded the output limit and was cut off — showing the ${partial} complete entries. (Re-running with the same settings gives the same result.)`,"warn");
      else toast(`Matching complete${tok}`,"info");
    }catch(e){ setAiErr(String(e&&e.message||e)); setAiStateMap(s=>({...s,[aiKey]:"error"})); }
  },[app,aiKey,ranked,analyzed,snap]);
  useEffect(()=>{ if(wantAI&&analyzed){ setWantAI(false); runAI(); } },[wantAI,analyzed]);   // eslint-disable-line react-hooks/exhaustive-deps



  const buildRanking=useCallback((map)=>{
    if(!map) return [];
    const W=weights;
    const scored=ranked.map(r=>{
      const ai=map[r.a.id];
      if(ai===undefined) return null;
      const base=weightedAiScore(ai,W);
      if(base==null) return null;
      const rel=industryRel(app, r.a);
      const {factor,bonus} = industryAdjust(rel, W);
      let adjusted = base*factor + bonus;
      if(r._noInvestRecord) adjusted -= RANK_PENALTY.noInvestRecord;
      const final=Math.max(1,Math.min(99,Math.round(adjusted)));
      const notes=[];
      if(r._noInvestRecord) notes.push("No investment record");
      const aiSaysCross=/different\s*industry|different\s*market/i.test(String(ai.watch||""));
      return {r,ai,pct:final,
        industryRel: rel,
        sameIndustry: rel==='same',
        nearIndustry: rel==='near',
        crossIndustry: rel==='cross' || aiSaysCross,
        crossByTaxonomy: rel==='cross',
        industryInferred: rel!=='unknown' && industryRelInferred(app, r.a),
        industryUnknown: rel==='unknown' && !aiSaysCross,
        notes};
    }).filter(Boolean);
    const secOnly=sectorOnlyMode(W);
    const relatedFirst=(x)=>(x.industryRel==='same'||x.industryRel==='near')?0:1;
    scored.sort((a,b)=>{
      if(secOnly){ const d=relatedFirst(a)-relatedFirst(b); if(d) return d; }
      return b.pct-a.pct || (b.ai.score||0)-(a.ai.score||0);
    });
    const top=scored.slice(0,10);
    // Always keep the flagged look-alike on screen. Once the industry correction
    // has done its job this candidate scores low enough to fall off the list, and
    // dropping it silently is the wrong outcome — someone who half-remembers that
    // company will wonder why it is missing and stop trusting the ranking. It
    // appears last, at its corrected score, with the caveat that explains it.
    const lk=scored.find(x=>x.ai?.lookalike);
    if(lk && !top.includes(lk)) top[top.length-1]=lk;
    return top;
  },[ranked,app,weights]);


  const checkDirectAI=async()=>{
    if(!app||!directCompareResult||!directCompareResult.r)return;
    setDirectCheckState("loading");
    try{
      const appForAi=mergeSummaryForAI(app);
      const cand={...directCompareResult.r,a:mergeSummaryForAI(directCompareResult.r.a)};
      const {map}=await aiRerank(appForAi,[cand],(snap?.query||"").trim());
      const res=map[directCompareResult.r.a.id];
      if(!res) throw new Error("empty");
      setDirectCheckResult(res); setDirectCheckState("done");
      if(aiKey){
        const merged={...(aiCache[aiKey]||{}),[directCompareResult.r.a.id]:res};
        setAiCache(c=>({...c,[aiKey]:merged}));
        if(SUPA.storageReady) SUPA.saveAiCacheEntry(aiKey,merged);
      }
    }catch(e){ setDirectCheckState("error"); }
  };

  // Generate problem/solution/target summaries + one-line headline for one applicant (shared by on-select + auto-batch)
  // Problem / solution / target summaries plus a one-line headline for one
  // applicant. The original had a model rewrite the raw application text into
  // even, comparable paragraphs so a reviewer could read the console instead of
  // opening the form. The demo derives them locally by extraction — shorter,
  // but it can never state something the application did not say.
  const genSummary = async (a) => {
    const j = ENGINE.summarize(a);
    setProbSum((s) => ({ ...s, [a.id]: j.problem }));
    setSolSum((s) => ({ ...s, [a.id]: j.solution }));
    setTarSum((s) => ({ ...s, [a.id]: j.target }));
    setHeadSum((s) => ({ ...s, [a.id]: j.headline }));
    if (SUPA.storageReady) await SUPA.saveSummary(a.id, j);
  };

  // On-select: summarize the currently viewed applicant — debounced to avoid a call per skipped applicant
  useEffect(()=>{
    if(!app || !needsResummary(app.id,probSum)) return;
    let go=true;
    const timer=setTimeout(()=>{
      setProbSumLoading(true); setSolSumLoading(true); setTarSumLoading(true); setGenErr("");
      genSummary(app).catch(e=>{ if(go) setGenErr(String(e&&e.message||e)); }).finally(()=>{ if(go){ setProbSumLoading(false); setSolSumLoading(false); setTarSumLoading(false); } });
    },650);
    return ()=>{go=false;clearTimeout(timer);};
  // eslint-disable-next-line
  },[selId,cohortId]);

  const ensureIndustryTax=async(a)=>{
    if(!a || a.industryTax) return;
    const j=await classifyTaxDetailed(a);
    if(!j || !j.industryTax || !j.industryTax.major) return;
    j.industryTax = fixIndustryTax(a.id, j.industryTax);
    if(!j.industryTax || !j.industryTax.major) return;
    updateApplicantAny(a.id,{industryTax:j.industryTax,vertical:j.vertical||[],customerType:j.customerType,problemFn:j.problemFn,stage:j.stage});
  };
  useEffect(()=>{
    if(!app || app.industryTax) return;
    let go=true;
    const timer=setTimeout(()=>{ ensureIndustryTax(app).catch(e=>{ if(go) console.error("[auto classification failed]",app.company,e); }); },650);
    return ()=>{go=false;clearTimeout(timer);};
  // eslint-disable-next-line
  },[selId,cohortId]);

  const ensureEmbedding=async(x,kind)=>{
    if(!SUPA.storageReady || !x) return null;
    const texts=embedFieldTexts(x);
    const fields=EMB_FIELDS.filter(f=>texts[f].trim());
    if(!fields.length) return null;
    const cached=embMap[x.id];
    const hashes={}; fields.forEach(f=>{ hashes[f]=hashStr(texts[f]); });
    if(cached && fields.every(f=>cached[f+"Hash"]===hashes[f])) return cached;
    const vectors=await embedTexts(fields.map(f=>texts[f]));
    const vecMap={}; fields.forEach((f,i)=>{ vecMap[f]=vectors[i]||null; });
    const entry={...cached}; fields.forEach(f=>{ if(vecMap[f]){ entry[f]=vecMap[f]; entry[f+"Hash"]=hashes[f]; } });
    setEmbMap(m=>({...m,[x.id]:entry}));
    SUPA.saveEmbedding(x.id,kind,vecMap,hashes).catch(e=>console.error("[embedding save failed]",x.company,e));
    return entry;
  };
  useEffect(()=>{
    if(!app || embMap[app.id]) return;
    let go=true;
    const timer=setTimeout(()=>{ ensureEmbedding(app,'applicant').catch(e=>{ if(go) console.error("[embedding generation failed]",app.company,e); }); },650);
    return ()=>{go=false;clearTimeout(timer);};
  // eslint-disable-next-line
  },[selId,cohortId]);
  const mergeSummaryForAI=(x)=>{
    if(!(probSum[x.id]||solSum[x.id]||tarSum[x.id])) return x;
    return {...x,problem:probSum[x.id]||x.problem,solution:solSum[x.id]||x.solution,target:tarSum[x.id]||x.target,problemLong:null,solutionLong:null,targetLong:null,_summarized:true};
  };
  const backfillEmbeddings=async()=>{
    const needEmb=ALL_CANDIDATES.filter(c=>needsReembed(c,embMap[c.id]));
    const needSum=ALL_CANDIDATES.filter(c=>needsResummary(c.id,probSum));
    const todoIds=new Set([...needEmb.map(c=>c.id),...needSum.map(c=>c.id)]);
    if(!todoIds.size){ alertDialog("Embeddings and AI summaries are already prepared for all candidates."); return; }
    if(!(await confirmDialog(`Prepare matching data for ${todoIds.size} candidates? This runs locally and takes a moment.`))) return;
    setEmbBackfillBusy(true); setEmbBackfillProg({done:0,total:needEmb.length});
    const BATCH=20;
    let ok=0, fail=0;
    for(let i=0;i<needEmb.length;i+=BATCH){
      const chunk=needEmb.slice(i,i+BATCH);
      try{
        const chunkTexts=chunk.map(c=>embedFieldTexts(c));
        const chunkFields=chunkTexts.map(t=>EMB_FIELDS.filter(f=>t[f].trim()));
        const flatTexts=chunk.flatMap((c,j)=>chunkFields[j].map(f=>chunkTexts[j][f]));
        const vectors=await embedTexts(flatTexts);
        let cursor2=0;
        const next={};
        chunk.forEach((c,j)=>{
          const fields=chunkFields[j];
          const vecMap={}, hashes={};
          fields.forEach(f=>{ vecMap[f]=vectors[cursor2]||null; hashes[f]=hashStr(chunkTexts[j][f]); cursor2++; });
          if(fields.length && fields.every(f=>!vecMap[f])){ fail++; return; }
          const cached=embMap[c.id]||{};
          const entry={...cached}; fields.forEach(f=>{ if(vecMap[f]){ entry[f]=vecMap[f]; entry[f+"Hash"]=hashes[f]; } });
          next[c.id]=entry;
          SUPA.saveEmbedding(c.id, c._kind==='alum'?'mentor':'applicant', vecMap, hashes).catch(e=>console.error("[embedding save failed]",c.company,e));
          ok++;
        });
        setEmbMap(m=>({...m,...next}));
      }catch(e){ console.error("[embedding backfill failed]",e); fail+=chunk.length; }
      setEmbBackfillProg({done:Math.min(i+BATCH,needEmb.length),total:needEmb.length});
    }
    let sumOk=0, sumFail=0, sumDone=0;
    const CONCURRENCY=6;
    setEmbBackfillProg({done:0,total:needSum.length,phase:"summary"});
    let cursor=0;
    const worker=async()=>{
      while(cursor<needSum.length){
        const c=needSum[cursor++];
        try{ await genSummary(c); sumOk++; }
        catch(e){ console.error("[summary backfill failed]",c.company,e); sumFail++; }
        sumDone++;
        setEmbBackfillProg({done:sumDone,total:needSum.length,phase:"summary"});
      }
    };
    await Promise.all(Array.from({length:Math.min(CONCURRENCY,needSum.length)},worker));
    setEmbBackfillBusy(false); setEmbBackfillProg(null);
    alertDialog(`AI preparation complete\n\nEmbeddings — succeeded ${ok}${fail?` · failed ${fail}`:""}\nSummaries — succeeded ${sumOk}${sumFail?` · failed ${sumFail}`:""}${(fail||sumFail)?"\n\nFailed items can be retried later.":""}`);
  };

  const taxTargets=useMemo(()=>{
    const out=[];
    (cohorts||[]).forEach(c=>(c.applicants||[]).forEach(a=>{
      if(a && a.id && !(a.industryTax && a.industryTax.major)) out.push(a);
    }));
    return out;
  },[cohorts]);
  const runBulkIndustryTax=async()=>{
    const todo=taxTargets;
    if(!todo.length){ alertDialog("All applicants are already classified."); return; }
    if(!(await confirmDialog(`This will classify ${todo.length} applicant teams (major/sub category, specific vertical) with AI in one run.\n\nExpect about ${Math.max(1,Math.ceil(todo.length*1.5/60))} minutes and API cost (~500 output tokens per team).\n\nAlready-classified teams are left untouched. When it finishes you can download the results as Excel to review and edit.\n\nContinue?`))) return;

    setTaxBulkBusy(true); setTaxBulkProg({done:0,total:todo.length,company:todo[0]?.company||""});
    const rows=[]; let ok=0, fail=0, done=0;
    const firstErrors=[];
    const CONCURRENCY=6;
    let cursor=0;
    const worker=async()=>{
      while(cursor<todo.length){
        const a=todo[cursor++];
        try{
          const j=await classifyTaxDetailed(a);
          if(j&&j.industryTax&&j.industryTax.major){
            j.industryTax=fixIndustryTax(a.id,j.industryTax);
          }
          if(j&&j.industryTax&&j.industryTax.major){
            updateApplicantAny(a.id,{industryTax:j.industryTax,vertical:j.vertical||[],customerType:j.customerType,problemFn:j.problemFn,stage:j.stage});
            rows.push(taxReviewRow(a,j));
            ok++;
          }else{
            rows.push(taxReviewRow(a,null));
            fail++;
          }
        }catch(e){
          rows.push(taxReviewRow(a,null,String(e&&e.message||e)));
          fail++;
          if(firstErrors.length<3) firstErrors.push(`${a.company}: ${String(e&&e.message||e).slice(0,120)}`);
        }
        done++;
        setTaxBulkProg({done,total:todo.length,company:a.company||""});
      }
    };
    await Promise.all(Array.from({length:Math.min(CONCURRENCY,todo.length)},worker));
    setTaxBulkBusy(false); setTaxBulkProg(null);
    setTaxReviewRows(rows.sort((x,y)=>String(x["Team"]).localeCompare(String(y["Team"]))));
    alertDialog(`Classification complete\n\n${ok} succeeded${fail?` · ${fail} failed`:""}\n\nClick "Download classification as Excel" to review and edit.${firstErrors.length?`\n\nExample failures:\n${firstErrors.join("\n")}`:""}`);
  };
  const exportTaxReviewXlsx=()=>{
    if(!taxReviewRows.length){ toast("Run the classification first.","warn"); return; }
    const ws=XLSX.utils.json_to_sheet(taxReviewRows);
    ws["!cols"]=[{wch:26},{wch:16},{wch:22},{wch:16},{wch:24},{wch:18},{wch:40},{wch:60},{wch:60},{wch:10}];
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,ws,"Classification");
    XLSX.writeFile(wb,`classification-review-${new Date().toISOString().slice(0,10)}.xlsx`);
  };

  // The original had a "fill profiles via web research" action that ran live web
  // searches to flesh out thin portfolio profiles. That is an external API and
  // is not part of the demo — the synthetic profiles are complete as shipped.

  const [directCompareQuery,setDirectCompareQuery]=useState("");
  const [directCompareAlumId,setDirectCompareAlumId]=useState(null);
  const [directCheckState,setDirectCheckState]=useState("idle"); // idle|loading|done|error|credit
  const [directCheckResult,setDirectCheckResult]=useState(null); // {score,bars,pros,watch}
  useEffect(()=>{ setDirectCompareQuery(""); setDirectCompareAlumId(null); },[selId]);
  useEffect(()=>{ setDirectCheckState("idle"); setDirectCheckResult(null); },[directCompareAlumId]);
  const directCompareHits=useMemo(()=>{
    const q=directCompareQuery.trim().toLowerCase();
    if(!q) return [];
    return alumni.filter(a=>(a.company||"").toLowerCase().includes(q)).slice(0,8);
  },[directCompareQuery,alumni]);
  const directCompareResult=useMemo(()=>{
    if(!directCompareAlumId||!app||!analyzed||!snap) return null;
    const all=scoreAll(app,snap.weights,snap.query.trim(),CAND_IDX,appEmbFields,snap.queryEmb);
    const found=all.find(r=>r.a.id===directCompareAlumId);
    if(!found) return null;
    const ai=aiMap?aiMap[found.a.id]:undefined;
    if(!ai) return {r:found,ai:null,pct:null,noAI:true};
    const base=weightedAiScore(ai,weights);
    if(base==null) return {r:found,ai:null,pct:null,noAI:true};
    const rel=industryRel(app, found.a);
    const {factor,bonus}=industryAdjust(rel,weights);
    return {r:found,ai,pct:Math.max(1,Math.min(99,Math.round(base*factor+bonus))),crossIndustry:rel==='cross'};
  },[directCompareAlumId,app,analyzed,snap,CAND_IDX,aiMap,appEmbFields,weights]);

  const display=useMemo(()=>buildRanking(aiMap),[buildRanking,aiMap]);
  const top10MinScore=useMemo(()=>display.length?display[display.length-1].pct:null,[display]);

  useEffect(()=>{
    if(allBatches || noAutoWiden || !analyzed || aiState!=="done" || !display.length) return;
    const best=Math.max(...display.map(x=>x.pct));
    if(best>=WIDEN_SCORE_THRESHOLD) return;
    if(!rankedInfo.dropped?.lowBatch) return;
    setBatchScope(true,true);
    toast(`Even the top match scores only ${best} within Batch 15+ — widening to all batches and re-running.`,"info");
  },[allBatches,noAutoWiden,analyzed,aiState,display,rankedInfo,lang]);   // eslint-disable-line react-hooks/exhaustive-deps

  const exportMatchesCsv=()=>{
    if(!display.length){ toast("No results to export.","warn"); return; }
    const esc=(v)=>{ const t=String(v??""); return /[",\n]/.test(t) ? '"'+t.replace(/"/g,'""')+'"' : t; };
    const head=["Rank","Mentor","Batch","Final score","Overall score",...AI_DIM_LABELS,"Industry relation","Reason","Caveat","Rationale"];
    const rows=display.map((x,i)=>{
      const bars=x.ai.bars||{};
      return [i+1, x.r.a.company, x.r.a.batch??"", x.pct, x.ai.score??"",
        ...AI_DIM_LABELS.map(k=>bars[k]??""),
        ({same:"Same industry",near:"Adjacent industry",cross:"Different industry",unknown:"Unclassified"}[x.industryRel]||"")+(x.industryInferred?" (inferred from tags)":""),
        x.ai.pros||"", x.ai.watch||"", x.ai.reason||""].map(esc).join(",");
    });
    const meta=[`# Applicant,${esc(app?.company||"")}`,`# Exported,${esc(fmtTs(new Date().toISOString()))}`,
      `# Candidate pool,${esc(poolSummary?`total ${poolSummary.total} / passed filters ${poolSummary.kept} / scored ${poolSummary.scored}`:"")}`,
      `# Axes applied,${esc(AI_DIM_WKEYS.filter(k=>weights[k]>0).map((k)=>AI_DIM_LABELS[AI_DIM_WKEYS.indexOf(k)]).join(" \u00b7 "))}`];
    const csv="\uFEFF"+[...meta,head.map(esc).join(","),...rows].join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
    const asciiCo=(app?.company||"").replace(/[^\w.-]+/g,"_").replace(/^_+|_+$/g,"").slice(0,40);
    const stamp=new Date().toISOString().slice(0,10).replace(/-/g,"");
    const a=document.createElement("a");
    a.href=url; a.download=`match_${asciiCo||"team"}_${stamp}.csv`;
    a.style.display="none"; document.body.appendChild(a);
    a.click(); a.remove(); URL.revokeObjectURL(url);
    toast(`Exported ${display.length} matches to CSV.`,"info");
  };

  const poolSummary=useMemo(()=>{
    if(!analyzed||!rankedInfo.total) return null;
    const labels={lowBatch:"early batch",notLive:"not active",noInvestRecord:"no investment record",
      writeOff:"Write-off",exited:"Exit",mockProfile:"unverified",noProfile:"no profile",
      lowCap:"at mentoring capacity",competitor:"same industry",oldCohort:"old cohort",
      industry:"excluded industry", tech:"excluded technology"};
    const reasons=Object.entries(rankedInfo.dropped).filter(([,n])=>n>0).sort((a,b)=>b[1]-a[1])
      .map(([k,n])=>`${labels[k]||k} ${n}`);
    return {total:rankedInfo.total, kept:rankedInfo.kept, scored:display.length, reasons};
  },[analyzed,rankedInfo,display,lang]);   // eslint-disable-line react-hooks/exhaustive-deps

  // The internal console was gated behind Google sign-in plus a staff allowlist,
  // with three screens here: checking, signed out, and signed in but not on the
  // list. The demo has no accounts and nothing private to protect, so it renders
  // the product immediately.

  return (
    <HelpPanelCtx.Provider value={setHelpTopic}>
    <TourActiveContext.Provider value={showHeaderTour}>
    <div className="mc-splitshell">
    <div className="mc-mainpane">
    <div className="mc-root">
      <style>{CSS}</style>
      <ToastHost/>
      <DialogHost/>
      {paletteOpen&&<CommandPalette alumni={alumni} cohorts={cohorts} onSelect={openInDirectory} onNav={setView} onClose={()=>setPaletteOpen(false)}/>}
      <div className="mc-appshell">
      <aside className="mc-sidebar">
        <div className="mc-sidebar-brand" onClick={()=>setView("home")}>
          <img className="mc-spark" data-tour="logo" src={LOGO} alt=""/>
          <div className="mc-sidebar-brandtxt"><b>{BRAND.toUpperCase()}</b><span>{t("brand.tagline")}</span></div>
        </div>
        <div className="mc-sidebar-scroll">
        <div style={{padding:"0 14px 10px"}}>
          <span className="mc-demopill" title="All data in this build is synthetic. Nothing here is a real company, person or meeting.">
            SYNTHETIC DEMO DATA
          </span>
        </div>
        <div className="mc-sidesec-label">{"Menu"}</div>
        <nav className="mc-sidebar-nav">
          {[["home","HOME",false],["teamlist","TEAM LIST",true],["matching","MATCHING",true],["scheduling","MEETINGS",true],["mail","MAIL",false],["directory","DIRECTORY",false],...(isAdmin?[["admin","ADMIN",true]]:[])].map(([v,l,hasTree])=>{
            const active=view===v, expanded=hasTree&&active;
            return (
            <div key={v} className="mc-sidenav-group">
              <button data-tour={"nav-"+v} className={"mc-sidenav-btn"+(active?" on":"")} onClick={()=>{if(v==="matching"||v==="teamlist"){setTlDivision(null);setCohortId(null);setSel(null);setShowAddPanel(false);setTeamModal(null);setMatchAllSearch(false);setMatchAllQuery("");} if(v==="scheduling"){setSchedDivisionG(null);setSchedCohortIdG(null);} setDirOverlayOpen(false); setSchedOverlayOpen(false); viaHeaderNavRef.current=true; setView(v);}}>
                <span className="lb">{l}</span>
                {hasTree&&<span className={"mc-sidenav-chev"+(expanded?" open":"")}>›</span>}
              </button>
              {expanded&&(
                <div className="mc-sidenav-sub">
                  {v==="teamlist" && (
                    <DivisionOnlyList cohorts={cohorts} alumni={alumni} tlDivision={tlDivision} cohortId={cohortId}
                      onPickDivision={(div)=>{setTlDivision(div);setCohortId(null);setShowAddPanel(false);}}
                      onPortfolio={()=>{setTlDivision(PORTFOLIO_LABEL);setCohortId("portfolio");setShowAddPanel(false);}}/>
                  )}
                  {v==="matching" && (
                    <DivisionOnlyList cohorts={cohorts} alumni={alumni} tlDivision={tlDivision} cohortId={cohortId}
                      onPickDivision={(div)=>{setTlDivision(div);setCohortId(null);setSel(null);}}
                      onPortfolio={()=>{setTlDivision(PORTFOLIO_LABEL);setCohortId("portfolio");setSel(null);}}
                      onSearchAll={()=>{setMatchAllSearch(true);}}/>
                  )}
                  {v==="scheduling" && (
                    <DivisionOnlyList cohorts={cohorts} alumni={alumni} tlDivision={schedDivisionG} cohortId={null}
                      onPickDivision={(div)=>{setSchedDivisionG(div);setSchedCohortIdG(null);}}
                      onPortfolio={()=>{setSchedDivisionG(PORTFOLIO_DIVISION);setSchedCohortIdG(null);}}
                      onAll={()=>{setSchedDivisionG(ALL_DIVISIONS);setSchedCohortIdG(null);}}/>
                  )}
                  {v==="admin" && (
                    <nav className="mc-sidectx-list">
                      {(adminSectionsMeta||[
                        {key:"backup",label:t("admin.sec.backup"),count:null},
                        {key:"uploads",label:t("admin.sec.uploads"),count:null},
                        {key:"staff",label:t("admin.sec.staff"),count:null},
                        {key:"activity",label:t("admin.sec.activity"),count:null},
                        {key:"mail",label:t("admin.sec.mail"),count:null},
                      ]).map(s=>(
                        <button key={s.key} className={"mc-sidectx-item"+(adminSection===s.key?" on":"")} onClick={()=>setAdminSection(s.key)}>
                          <span className="lb">{s.label}</span>
                          {s.count>0&&<span className="ct">{s.count}</span>}
                        </button>
                      ))}
                    </nav>
                  )}
                </div>
              )}
            </div>
            );
          })}
        </nav>
        </div>

        <div className="mc-sidebar-bottom">
          <div className="mc-sidebar-tools">
            <div className="mc-themeseg" data-tour="theme" role="group" title={"Screen brightness"}>
              <button className={"mc-themeseg-b"+(theme==="light"?" on":"")} onClick={()=>setTheme("light")}>{"Light"}</button>
              <button className={"mc-themeseg-b"+(theme==="dark"?" on":"")} onClick={()=>setTheme("dark")}>{"Dark"}</button>
            </div>
          </div>
          <div className="mc-sidebar-tools">
            <button data-tour="search" className="mc-sidebar-toolbtn" onClick={()=>setPaletteOpen(true)}>{t("hdr.searchBtn")}</button>
            <div className="mc-tourmenu" style={{marginLeft:0}} onBlur={e=>{ if(!e.currentTarget.contains(e.relatedTarget)) setTourMenuOpen(false); }}>
              <button data-tour="tourmenu" className="mc-sidebar-toolbtn" onClick={()=>setTourMenuOpen(o=>!o)}>{t("hdr.tourMenu")}</button>
              {tourMenuOpen&&(
                <div className="mc-tourmenu-pop" style={{bottom:'calc(100% + 6px)',top:'auto',left:0,right:0}}>
                  <button className="mc-tourmenu-item" onClick={()=>{setShowHeaderTour(true);setTourMenuOpen(false);}}>{t("hdr.tour.header")} <span>{t("hdr.tour.headerSub")}</span></button>
                  {ONBOARD_STEPS[view]&&(
                    <button className="mc-tourmenu-item" onClick={()=>{setOnboardSteps(ONBOARD_STEPS[view]);setTourMenuOpen(false);}}>{t("hdr.tour.screen")} <span>{t("hdr.tour.screenSub")}</span></button>
                  )}
                </div>
              )}
            </div>
            <div className="mc-headstatus-badge" data-tour="dbstatus"
              style={{background:dbStatus==="on"?'var(--green-soft)':dbStatus==="loading"?'rgba(59,142,240,.12)':'rgba(0,0,0,.06)',
                color:dbStatus==="on"?'var(--green)':dbStatus==="loading"?'var(--c-blue)':'var(--faint)'}}>
              {dbStatus==="on"?t("hdr.db.on"):dbStatus==="loading"?t("hdr.db.loading"):t("hdr.db.off")}
            </div>
            <div data-tour="legend" className="mc-legend">
              <span><span className="mc-dot" style={{background:'var(--green)'}}/>{t("hdr.legend.real")}</span>
              <span><span className="mc-dot" style={{background:'var(--blue)'}}/>{t("hdr.legend.web")}</span>
              <MiniHelp topic={MINI_TOPICS.provenance}/>
            </div>
          </div>
          {/* The internal console showed the signed-in account and a sign-out button
              here. There is no account in the demo, only the reviewer identity that
              every screen still reads. */}
          <div className="mc-sidebar-divider"/>
          <div className="mc-whoami">
            <span className="mc-whoami-email">{session.user.email}</span>
            <span className="mc-whoami-role admin">{"Demo"}</span>
          </div>
        </div>
      </aside>
      {view==="teamlist"&&tlDivision&&tlDivision!==PORTFOLIO_LABEL&&(
        <ProjectSubSidebar cohorts={cohorts} tlDivision={tlDivision} cohortId={cohortId}
          onPick={(id)=>{setCohortId(id);setShowAddPanel(false);}}
          canAdd={canManageTeams}
          onNewProject={()=>{setNewDivision(tlDivision);setNewProject("");setNewCo("");setEditCohort(false);}}/>
      )}
      {view==="matching"&&tlDivision&&tlDivision!==PORTFOLIO_LABEL&&!cohortId&&(
        <ProjectSubSidebar cohorts={cohorts} tlDivision={tlDivision} cohortId={cohortId}
          onPick={(id)=>{setCohortId(id);setSel(null);}}
          canAdd={false}/>
      )}
      {view==="scheduling"&&schedDivisionG&&schedDivisionG!==ALL_DIVISIONS&&schedDivisionG!==PORTFOLIO_DIVISION&&!schedCohortIdG&&(
        <ProjectSubSidebar cohorts={cohorts} tlDivision={schedDivisionG} cohortId={schedCohortIdG}
          onPick={(id)=>setSchedCohortIdG(id)}
          canAdd={false}/>
      )}
      <div className="mc-shellmain">
      <div className="mc-shellcontent">

      {view==="home" && <Home alumni={alumni} cohorts={cohorts} requests={requests} matches={matches} go={v=>{if(v==="matching"){setTlDivision(null);setCohortId(null);setSel(null);} setDirOverlayOpen(false); setSchedOverlayOpen(false); viaHeaderNavRef.current=true; setView(v);}} onOpenTodo={reqId=>openRequest(reqId,null,'home')}/>}
      {view==="directory" && <Directory summaries={{head:headSum,prob:probSum,sol:solSum,tar:tarSum}} alumni={alumni} cohorts={cohorts} editAlum={editAlum} updateApplicant={updateApplicantAny} focus={dirFocus} clearFocus={()=>setDirFocus(null)} matchesForAlum={matchesForAlum} matchesForApplicant={matchesForApplicant} alumById={alumById} matches={matches} resetAll={resetAll} getEntries={getEntries} addNote={addNote} deleteNote={deleteNote} userEmail={session?.user?.email} userName={member?.name} isAdmin={isAdmin} investStatusFor={investStatusFor} onBackToMatching={null}/>}
      {dirOverlayOpen && (
        <div className="mc-dir-overlay">
          <Directory summaries={{head:headSum,prob:probSum,sol:solSum,tar:tarSum}} alumni={alumni} cohorts={cohorts} editAlum={editAlum} updateApplicant={updateApplicantAny} focus={dirFocus} clearFocus={()=>setDirFocus(null)} matchesForAlum={matchesForAlum} matchesForApplicant={matchesForApplicant} alumById={alumById} matches={matches} resetAll={resetAll} getEntries={getEntries} addNote={addNote} deleteNote={deleteNote} userEmail={session?.user?.email} userName={member?.name} isAdmin={isAdmin} investStatusFor={investStatusFor} onBackToMatching={()=>setDirOverlayOpen(false)}/>
        </div>
      )}
      {view==="admin" && isAdmin && <AdminPage updatedBy={member?.name||session?.user?.email||null} adminSection={adminSection} setAdminSection={setAdminSection} onSectionsMeta={setAdminSectionsMeta}/>}
      {view==="mail" && (
        <div className="mc-mailpage">
          <div style={{display:'flex',alignItems:'center',gap:6}}>
            <h1 className="mc-drillhead" style={{marginBottom:0}}>{t("mail.title")}</h1>
            <MiniHelp topic={MINI_TOPICS.mailPage}/>
          </div>
          <p className="mc-mailpage-sub">{t("mail.sub")}</p>
          <div className="mc-mailstatline">
            <div className="stat"><b>{mailAllStats.total}</b><span>{t("mail.stat.total")}</span></div>
            <div className="stat"><b style={{color:'var(--green)'}}>{mailAllStats.ok}</b><span>{t("mail.stat.ok")}</span></div>
            {mailAllStats.fail>0&&<div className="stat"><b style={{color:'var(--spark2)'}}>{mailAllStats.fail}</b><span>{t("mail.stat.fail")}</span></div>}
          </div>
          <div className="mc-mailtabs">
            {[["Mentor","Mentors"],["Mentee","Mentees"],["PIC","Staff"]].map(([k,l])=>(
              <button key={k} className={"mc-mailtabs-b"+(mailRoleFilter===k?" on":"")} onClick={()=>setMailRoleFilter(k)}>{l}</button>
            ))}
          </div>
          <div className="mc-mailpage-grid">
            <div className="mc-mailpage-list">
              <div style={{position:'relative',marginBottom:10}}>
                <div className="mc-omni">
                  <span></span>
                  <input value={mailAllQuery} onChange={e=>setMailAllQuery(e.target.value)} placeholder={t("mail.searchPh")}/>
                  {mailAllQuery&&<button className="mc-omnix" onClick={()=>setMailAllQuery("")}>×</button>}
                </div>
                <SmartSearchTray q={mailAllQuery}/>
              </div>
              <div className="mc-mailall-filters">
                <button className={"mc-viewseg-b"+(mailAllFailOnly?" on":"")} onClick={()=>setMailAllFailOnly(f=>!f)}>{t("mail.failedOnly")}</button>
                <MiniHelp topic={MINI_TOPICS.mailRoleBadge}/>
              </div>
              {mailAllFiltered.length===0
                ? <EmptyHint icon="">{mailAllQuery||mailAllFailOnly?t("mail.noMatch"):t("empty.noMail")}</EmptyHint>
                : (
                  <div className="mc-mailwide">
                    <div className="mc-mailwide-hd">
                      <span className={"mc-tag "+(mailRoleFilter==="Mentor"?"info":mailRoleFilter==="Mentee"?"danger":"ok")}>{roleLbl(mailRoleFilter)}</span>
                      <span className="mc-mailcol-count">{(mailByRole[mailRoleFilter]||[]).length}{t("mail.count")}</span>
                    </div>
                    <div className="mc-mailwide-grid">
                      {(mailByRole[mailRoleFilter]||[]).length===0
                        ? <div className="mc-mailcol-empty">{t("mail.colEmpty")}</div>
                        : (mailByRole[mailRoleFilter]||[]).map(m=>(
                          <button key={m.id} className={"mc-mailrow"+(mailDetailId===m.id?" on":"")} onClick={()=>setMailDetailId(m.id)}>
                            <div className="mc-mail-top">
                              {MAIL_KIND[m.kind]&&<Hint text={MAIL_KIND[m.kind].desc||MAIL_KIND[m.kind].label}><span className={"mc-mail-kind "+(MAIL_KIND[m.kind].cls||"")}>{MAIL_KIND[m.kind].label}</span></Hint>}
                              <MailStatusBadge m={m}/>
                              <span className="mc-mail-when">{fmtTs(m.ts)}</span>
                            </div>
                            <div className="mc-mail-subj">{m.subject}</div>
                            <div className="mc-mail-to">{m.toCompany?`${m.toCompany} · `:""}{m.to}</div>
                          </button>
                        ))}
                    </div>
                  </div>
                )}
            </div>
            <div className="mc-mailpage-detail">
              {!mailDetailObj
                ? <div className="mc-emptystate"><Icon name="mail" size={24} />
                    <div className="ttl">{"Email content"}</div>
                    <p>{t("mail.detailEmpty")}</p>
                  </div>
                : (
                  <div className="mc-maildetail">
                    <div className="mc-mail-top">
                      {mailDetailObj.toRole&&<span className="mc-mail-role" style={{color:'#fff',background:mailDetailObj.toRole==="Mentor"?'var(--c-blue)':mailDetailObj.toRole==="Mentee"?'var(--c-red)':'var(--c-green)'}}>{roleLbl(mailDetailObj.toRole)}</span>}
                      {MAIL_KIND[mailDetailObj.kind]&&<Hint text={MAIL_KIND[mailDetailObj.kind].desc||MAIL_KIND[mailDetailObj.kind].label}><span className={"mc-mail-kind "+(MAIL_KIND[mailDetailObj.kind].cls||"")}>{MAIL_KIND[mailDetailObj.kind].label}</span></Hint>}
                      <MailStatusBadge m={mailDetailObj}/>
                    </div>
                    <h2 className="mc-maildetail-subj">{mailDetailObj.subject}</h2>
                    <div className="mc-maildetail-meta">
                      <div><b>{t("mail.from")}</b> the console</div>
                      <div><b>{t("mail.to")}</b> {mailDetailObj.toCompany?`${mailDetailObj.toCompany} · `:""}{mailDetailObj.to}</div>
                      <div><b>{t("mail.sentAt")}</b> {fmtTs(mailDetailObj.ts)}</div>
                      {mailDetailObj.sendOk===false&&<div className="mc-maildetail-err"><b>{t("mail.failReason")}</b> {mailDetailObj.sendError||t("mail.failUnknown")}</div>}
                    </div>
                    {mailDetailObj.body
                      ? <div className="mc-maildetail-noteAI">{t("mail.origNote")}</div>
                      : <div className="mc-maildetail-noteAI" style={{color:'var(--amber)',background:'var(--amber-soft)',borderColor:'transparent'}}>{t("mail.oldNote")}</div>}
                    <div className="mc-maildetail-body" dangerouslySetInnerHTML={{__html:mailDetailObj.body||"<em>(No message body recorded)</em>"}}/>
                    {mailDetailObj.requestId&&(
                      <button className="mc-mail-open" onClick={()=>{setSchedSel(mailDetailObj.requestId);setSchedOverlayOpen(true);}}>{"View related meeting request →"}</button>
                    )}
                  </div>
                )}
            </div>
          </div>
        </div>
      )}

      {reqDraft&&<ReqEmailModal draft={reqDraft} onClose={()=>setReqDraft(null)} onSend={(me,mte,attendee,attendeeNames)=>{requestMatch(reqDraft.applicant,reqDraft.alum,me,mte,attendee,attendeeNames);setReqDraft(null);}}/>}

      {view==="scheduling" && <Scheduling requests={requests} outbox={outbox} alumni={alumni} cohorts={cohorts} role={schedRole} setRole={setSchedRole} sel={schedSel} setSel={setSchedSel} search={schedSearch} setSearch={setSchedSearch} onPropose={proposeSlots} onFinalize={finalizeSlot} onDecline={declineSlots} onOpen={openRequest} getEntries={getEntries} addNote={addNote} deleteNote={deleteNote}  onCancel={onCancel} onReschedule={onReschedule} onMarkMissed={onMarkMissed} onUnmarkMissed={onUnmarkMissed} getEntriesForReq={getEntriesForReq} getOtherEntries={getOtherEntries} onRemind={sendReminder} onOpenDirectory={()=>setView("directory")} onBack={schedBackTo==='home'?()=>{setSchedBackTo(null);setSchedSel(null);setView("home");}:undefined} backLabel={"Back to home"} division={schedDivisionG} onDivisionChange={setSchedDivisionG} cohortId={schedCohortIdG} onCohortChange={setSchedCohortIdG}/>}

      {schedOverlayOpen && (
        <div className="mc-dir-overlay">
          <Scheduling requests={requests} outbox={outbox} alumni={alumni} cohorts={cohorts} role={schedRole} setRole={setSchedRole} sel={schedSel} setSel={setSchedSel} search={schedSearch} setSearch={setSchedSearch} onPropose={proposeSlots} onFinalize={finalizeSlot} onDecline={declineSlots} onOpen={openRequest} getEntries={getEntries} addNote={addNote} deleteNote={deleteNote}  onCancel={onCancel} onReschedule={onReschedule} onMarkMissed={onMarkMissed} onUnmarkMissed={onUnmarkMissed} getEntriesForReq={getEntriesForReq} getOtherEntries={getOtherEntries} onRemind={sendReminder} onOpenDirectory={()=>setView("directory")} onBack={()=>setSchedOverlayOpen(false)} backLabel={t("search.backToMail")}/>
        </div>
      )}

      {view==="teamlist" && (
        <div className="mc-teamlist-right">
          {!cohortId && (
            <div className="mc-emptystate">
              <Icon name="teams" size={24} />
              <div className="ttl">{"Teams"}</div>
              <p>{tlDivision
                ? `'${tlDivision}' selected. Click through to a project on the left to see its teams.`
                : "Expand a division in the list on the left and pick a project to see its teams here."}</p>
            </div>
          )}
          {canManageTeams&&newCo!=null&&createPortal((
            <div className="mc-noteoverlay" onClick={()=>{setNewCo(null);resetCohortForm();}}>
              <div className="mc-notebox" onClick={e=>e.stopPropagation()} style={{maxWidth:'420px',width:'94vw'}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
                  <div className="mc-notehd" style={{marginBottom:0}}>{t("teamlist.newProjTitle")}</div>
                  <button className="mc-x" onClick={()=>{setNewCo(null);resetCohortForm();}}>×</button>
                </div>
                <label className="mc-newco-lbl">{t("teamlist.newProjLabel")}</label>
                <input className="mc-in" autoFocus placeholder={t("teamlist.newProjPh")} value={newProject}
                  onChange={e=>setNewProject(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)createCohort();}}/>
                <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:10}}>
                  <button className="mc-btn sm" onClick={()=>{setNewCo(null);resetCohortForm();}}>{t("act.cancel")}</button>
                  <button className="mc-btn sm" onClick={createCohort}>{t("teamlist.create")}</button>
                </div>
              </div>
            </div>
          ),document.body)}

      {tlDivision && cohortId && cohort && (
      <div className="mc-drillpage" style={{maxWidth:1400}}>
        {cohortId==='portfolio'&&<button className="mc-backbtn" onClick={()=>{setTlDivision(null);setShowAddPanel(false);}}>← {'Back to divisions'}</button>}
        <TlBreadcrumb parts={cohortId==='portfolio'?[
          {label:"Division",onClick:()=>{setTlDivision(null);setCohortId(null);}},
          {label:"Portfolio companies"},
        ]:cohortId==='mentor'?[
          {label:"Division",onClick:()=>{setTlDivision(null);setCohortId(null);}},
          {label:tlDivision,onClick:()=>setCohortId(null)},
          {label:"Mentor"},
        ]:[
          {label:"Division",onClick:()=>{setTlDivision(null);setCohortId(null);}},
          {label:tlDivision,onClick:()=>setCohortId(null)},
          {label:cohort.project||cohort.name},
        ]}/>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:16,flexWrap:'wrap',gap:10}}>
          <h1 className="mc-drillhead" style={{marginBottom:0}}>{cohortId==='portfolio'?'Portfolio companies':cohortId==='mentor'?'Mentor':(cohort.project||cohort.name)}</h1>
          {isAdmin&&cohortId!=='portfolio'&&cohortId!=='mentor'&&(
            <div style={{display:'flex',gap:6}}>
              <button className="mc-btn sm" onClick={()=>{if(editCohort){setEditCohort(false);resetCohortForm();}else startEditCohort();}}>{"Edit project name"}</button>
              <Hint text={cohorts.length<=1?"The last project can't be deleted":"This deletes the project and all its teams"}>
                <button className="mc-btn sm danger" disabled={cohorts.length<=1} onClick={()=>setConfirmCohort(true)}>{"Delete project"}</button>
              </Hint>
            </div>
          )}
        </div>
        {SUPA.storageReady&&cohortSaveStatus!=="idle"&&cohortId!=='portfolio'&&cohortId!=='mentor'&&(
          <div style={{fontSize:11,color:cohortSaveStatus==="error"?'var(--spark2)':'var(--faint)',marginTop:-10,marginBottom:14}}>
            {cohortSaveStatus==="saving"?"Saving…":cohortSaveStatus==="saved"?"✓ Saved":"Save failed — changes may be lost on refresh"}
          </div>
        )}
        {confirmCohort&&createPortal((
          <div className="mc-noteoverlay" onClick={()=>setConfirmCohort(false)}>
            <div className="mc-notebox" onClick={e=>e.stopPropagation()} style={{maxWidth:'420px',width:'94vw'}}>
              <div className="mc-notehd">{"Delete project"}</div>
              <p style={{fontSize:13,color:'var(--tx)',lineHeight:1.6,margin:'0 0 16px'}}>{`Delete the project '${cohort.name}' and its ${applicants.length} teams? This cannot be undone.`}</p>
              <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
                <button className="mc-btn sm" onClick={()=>setConfirmCohort(false)}>{t("act.cancel")}</button>
                <button className="mc-btn sm danger" onClick={deleteCohort}>{"Delete"}</button>
              </div>
            </div>
          </div>
        ),document.body)}
        {isAdmin&&editCohort&&createPortal((
          <div className="mc-noteoverlay" onClick={()=>{setEditCohort(false);resetCohortForm();}}>
            <div className="mc-notebox" onClick={e=>e.stopPropagation()} style={{maxWidth:'420px',width:'94vw'}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:4}}>
                <div className="mc-notehd" style={{marginBottom:0}}>{`Edit '${cohort.name}'`}</div>
                <button className="mc-x" onClick={()=>{setEditCohort(false);resetCohortForm();}}>×</button>
              </div>
              <div style={{display:'flex',flexDirection:'column',gap:9,marginTop:10}}>
                <div>
                  <label className="mc-newco-lbl">{"Division"}</label>
                  <select className="mc-select" value={newDivision} onChange={e=>setNewDivision(e.target.value)}>
                    <option value="">{"Select"}</option>
                    {DIVISIONS.map(d=><option key={d} value={d}>{d}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mc-newco-lbl">{"Project name"}</label>
                  <input className="mc-in" autoFocus value={newProject} onChange={e=>setNewProject(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)saveEditCohort();}}/>
                </div>
                <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
                  <button className="mc-btn sm" onClick={()=>{setEditCohort(false);resetCohortForm();}}>{t("act.cancel")}</button>
                  <button className="mc-btn sm" onClick={saveEditCohort}>{t("act.save")}</button>
                </div>
              </div>
            </div>
          </div>
        ),document.body)}

        {applicants.length>0&&(
          <div className="mc-omni" style={{maxWidth:420,marginBottom:20}}>
            <span></span>
            <input value={appQuery} onChange={e=>{setAppQuery(e.target.value);setTeamPage(1);}} placeholder={"Search by team name"}/>
            {appQuery&&<button className="mc-omnix" onClick={()=>{setAppQuery("");setTeamPage(1);}}>×</button>}
          </div>
        )}



        {(showAddPanel||applicants.length===0)&&(
        <div style={{marginBottom:28,background:'var(--panel)',border:'1px solid var(--line2)',borderRadius:14,padding:24}}>
              {applicants.length===0&&<p style={{fontSize:15,fontWeight:700,marginTop:0,marginBottom:16}}>{"This is a new project! Add teams below to get started."}</p>}
              <div className="mc-addtabs">
                <button className={"mc-addtab"+(addTab==="bulk"?" on":"")} onClick={()=>setAddTab("bulk")}>
                  {"≡ Add multiple at once"}
                  <span style={{marginLeft:6,fontSize:11,fontWeight:700,padding:'2px 6px',borderRadius:5,background:addTab==="bulk"?'rgba(255,255,255,.22)':'var(--green-soft)',color:addTab==="bulk"?'#fff':'var(--green)'}}>{"Recommended"}</span>
                </button>
                <button className={"mc-addtab"+(addTab==="single"?" on":"")} onClick={()=>setAddTab("single")}>{"＋ Add one at a time"}</button>
                <button className={"mc-addtab"+(addTab==="finalists"?" on":"")} onClick={()=>setAddTab("finalists")}>{"Finalists sheet"}</button>

              </div>
              <p style={{fontSize:13,color:'var(--faint)',marginTop:-8,marginBottom:14,lineHeight:1.6}}>
                {addTab==="bulk"&&"Upload an Excel file and AI automatically splits and recognizes each company — this is usually all you need."}
                {addTab==="single"&&"Use this to quickly add just one team. If you have several, \"Add multiple at once\" on the left is faster."}

              </p>
              <div className="mc-addpanel">
                {addTab==="bulk"&&<BulkAddApplicants onAddMany={addManyApplicants} onClose={()=>{}} existingCompanies={applicants.map(a=>a.company)} division={cohort?.division} project={cohort?.project||cohort?.name} cohortId={cohortId} uploaderEmail={session?.user?.email} uploaderName={member?.name}/>}
                {addTab==="single"&&<AddApplicant onAdd={addApplicant} onClose={()=>{}}/>}
                {addTab==="finalists"&&<FinalistsImport existing={applicants} onApply={applyFinalists}/>}
              </div>
        </div>
        )}

        {SUPA.storageReady&&!cohortLoadOk&&(
          <div className="mc-dangerbanner">
            <b>{"Could not load team data from the database - what you see is not the real data"}</b>
            <div className="sub">{"Saving is disabled so the real data is not overwritten. Do not edit teams on this screen - please refresh. If this keeps appearing, check the \"[store] initial load timings\" line in the browser console."}</div>
            <button className="mc-btn" onClick={()=>window.location.reload()}>{"Refresh"}</button>
          </div>
        )}
        {applicants.length>0&&(<>
        <div className="mc-listbar">
          <h2 style={{margin:0}}>{"Team list"} · {`${applicants.length} members`}{appQuery.trim()?` (${teamsFiltered.length} search results)`:""}</h2>
          {applicants.length>0&&(
            <button className="mc-btn sm" onClick={exportTeamsCsv}
              title={"Download every team in this project as CSV with all fields (exactly what is stored)."}>
              <Icon name="download" size={13} />{"Export CSV"}
            </button>
          )}
          {applicants.length>0&&(
            <button className={"mc-btn sm"+(showAddPanel?"":" primary")} onClick={()=>setShowAddPanel(s=>!s)}>
              {showAddPanel
                ? <><Icon name="close" size={13} />{"Close"}</>
                : <><Icon name="plus" size={13} />{"Add team"}</>}
            </button>
          )}
        </div>
        <div className="mc-teamrows">
          {teamsPageItems.map(a=>{
            const sec=displaySector(a);
            return (
            <button key={a.id} className="mc-teamrow" onClick={()=>setTeamModal(a)}>
              <span className="mc-teamrow-name">{a.nameEn||a.company}</span>
              <span className="mc-teamrow-ceo">{a.ceo||"CEO unknown"}</span>
              <span className="mc-teamrow-sec">
                {sec.length
                  ? sec.slice(0,3).map(s=><span key={s} className="mc-chip sec" style={{fontSize:11,padding:'1px 7px'}}>{s}</span>)
                  : <span className="mc-chip sec" style={{fontSize:11,padding:'1px 7px',color:'var(--faint)'}}>{"Industry unknown"}</span>}
                {recTech(a).map(s=><span key={s} className="mc-chip tech" style={{fontSize:11,padding:'1px 7px'}} title={"Technology used"}>{s}</span>)}
              </span>
            </button>
          );})}
        </div>
        {appQuery.trim()&&teamsFiltered.length===0&&<EmptyHint>{`No teams match '${appQuery}'.`}</EmptyHint>}
        {teamsTotalPages>1&&(
          <div className="mc-pager">
            <button disabled={teamPage<=1} onClick={()=>setTeamPage(p=>Math.max(1,p-1))}>‹ {"Previous"}</button>
            {Array.from({length:teamsTotalPages},(_,i)=>i+1).map(p=>(
              <button key={p} className={p===teamPage?"on":""} onClick={()=>setTeamPage(p)}>{p}</button>
            ))}
            <button disabled={teamPage>=teamsTotalPages} onClick={()=>setTeamPage(p=>Math.min(teamsTotalPages,p+1))}>{"Next"} ›</button>
          </div>
        )}
        </>)}

        {teamModal&&<TeamDetailModal applicant={teamModal} canEdit={canManageTeams}
          onClose={()=>setTeamModal(null)}
          onSave={patch=>{updateApplicant(teamModal.id,patch);setTeamModal(null);}}
          onDelete={()=>{removeApplicant(teamModal.id);setTeamModal(null);}}/>}

      </div>
      )}
        </div>
      )}

      {view==="matching" && !matchAllSearch && (
        <div className="mc-teamlist-right">
          {!cohortId && (
            <div className="mc-emptystate">
              <Icon name="match" size={24} />
              <div className="ttl">{"Pick a team to match"}</div>
              <p>{tlDivision
                ? `'${tlDivision}' selected. Click through to a project on the left to see its teams.`
                : "Expand a division in the list on the left and pick a project to see its teams here."}</p>
            </div>
          )}

      {tlDivision && cohortId && cohort && (
      <div className="mc-wrap" style={{maxWidth:'none'}}>
        <aside className="mc-rail">
          <button className="mc-backbtn" onClick={()=>{if(cohortId==='portfolio')setTlDivision(null);else setCohortId(null);setSel(null);}}>← {cohortId==='portfolio'?'Back to divisions':'Back to project list'}</button>
          <TlBreadcrumb parts={cohortId==='portfolio'?[
            {label:"Division",onClick:()=>{setTlDivision(null);setCohortId(null);setSel(null);}},
            {label:"Portfolio companies"},
          ]:cohortId==='mentor'?[
            {label:"Division",onClick:()=>{setTlDivision(null);setCohortId(null);setSel(null);}},
            {label:tlDivision,onClick:()=>{setCohortId(null);setSel(null);}},
            {label:"Mentor"},
          ]:[
            {label:"Division",onClick:()=>{setTlDivision(null);setCohortId(null);setSel(null);}},
            {label:tlDivision,onClick:()=>{setCohortId(null);setSel(null);}},
            {label:cohort.project||cohort.name},
          ]}/>
          <div style={{display:'flex',alignItems:'center',gap:2}}>
            <button className={"mc-precomp"+(embBackfillNeedN>0?"":" ok")} disabled={embBackfillBusy} onClick={backfillEmbeddings} style={{flex:1}}>
              {embBackfillBusy
                ? `Preparing ${embBackfillProg?.phase==="summary"?"summaries":"vectors"}… ${embBackfillProg?.done ?? 0}/${embBackfillProg?.total ?? 0}`
                : embBackfillNeedN>0
                  ? `Prepare matching data · ${embBackfillNeedN} not ready`
                  : "Matching data ready"}
            </button>
            <MiniHelp topic={MINI_TOPICS.embBackfill}/>
          </div>
          {!embBackfillBusy&&embBackfillNeedN>0&&(
            <div className="mc-precomp-todo">
              {`Run this before matching. The ${embBackfillNeedN} not-ready companies get pushed down the list when the wording differs even slightly.`}
            </div>
          )}
          {embBackfillBusy&&embBackfillProg&&(
            <div className="mc-precomp-bar">
              <i style={{width:(embBackfillProg.total?Math.round(embBackfillProg.done/embBackfillProg.total*100):0)+"%"}}/>
              <span>{embBackfillProg.phase==="summary"?"Summaries":"Vectors"} {embBackfillProg.done}/{embBackfillProg.total}</span>
            </div>
          )}
          <div style={{display:'flex',alignItems:'center',gap:2}}>
            <button className={"mc-precomp"+(taxTargets.length>0?"":" ok")} disabled={taxBulkBusy} onClick={runBulkIndustryTax} style={{flex:1}}>
              {taxBulkBusy
                ? `Classifying… ${taxBulkProg?.done ?? 0}/${taxBulkProg?.total ?? 0}`
                : taxTargets.length>0
                  ? `Classify applicants · ${taxTargets.length} unclassified`
                  : "Applicant classification complete"}
            </button>
            <MiniHelp topic={MINI_TOPICS.bulkTax}/>
          </div>
          {!taxBulkBusy&&taxTargets.length>0&&(
            <div className="mc-precomp-todo">
              {`The ${taxTargets.length} unclassified teams get the penalty but never the same-industry bonus — run this before matching.`}
            </div>
          )}
          {taxBulkBusy&&taxBulkProg&&(
            <div className="mc-precomp-bar">
              <i style={{width:(taxBulkProg.total?Math.round(taxBulkProg.done/taxBulkProg.total*100):0)+"%"}}/>
              <span>{"Classifying"} {taxBulkProg.done}/{taxBulkProg.total}</span>
            </div>
          )}
          {!taxBulkBusy&&taxReviewRows.length>0&&(
            <button className="mc-precomp ok" onClick={exportTaxReviewXlsx}>
              {`Download classification as Excel · ${taxReviewRows.length} teams`}
            </button>
          )}
          {cohortId==='mentor'&&<h2>{'Mentors'}</h2>}
          {applicants.length>0&&(
            <div className="mc-omni">
              <span></span>
              <input value={appQuery} onChange={e=>setAppQuery(e.target.value)} placeholder={"Search teams"}/>
              {appQuery&&<button className="mc-omnix" onClick={()=>setAppQuery("")}>×</button>}
            </div>
          )}
          <div className="mc-applist">
          {(appQuery.trim()?applicants.filter(a=>(((a.company||"")+" "+(a.ceo||"")+" "+(a.sector||[]).join(" ")).toLowerCase().includes(appQuery.trim().toLowerCase()))):applicants).map(a=>(
            <div key={a.id} className={"mc-app"+(a.id===selId?" sel":"")} onClick={()=>setSel(a.id)}>
              <div className="body">
                <div className="nm">{a.company}</div>
                <div className="meta">{a.ceo||"—"} · {displaySector(a).length?displaySector(a).slice(0,3).join(' / '):"Industry unknown"}</div>
              </div>
            </div>
          ))}
          </div>
          {applicants.length>0&&appQuery.trim()&&applicants.filter(a=>(((a.company||"")+" "+(a.ceo||"")+" "+(a.sector||[]).join(" ")).toLowerCase().includes(appQuery.trim().toLowerCase()))).length===0&&<EmptyHint>{`No teams matching '${appQuery}'.`}</EmptyHint>}
          {applicants.length===0&&<EmptyHint icon="">{"No teams yet."} <button className="mc-link" onClick={()=>setView("teamlist")}>{"Add from TEAM LIST →"}</button></EmptyHint>}
        </aside>

        <main className="mc-main">
          {!app && (
            <div className="mc-empty">
              <img src={LOGO} alt="" style={{width:52,height:52,marginBottom:8,opacity:.9}}/>
              Pick an applicant team on the left to start matching.
            </div>
          )}
          {app ? (<>

          {/* applicant profile */}
          <section className="mc-prof">
            <div className="mc-profgrid">
              <div className="mc-profleft">
                <div className="co">{app.company}</div>
                <div className="tagline">{headSum[app.id]?headSum[app.id]:((headSum[app.id]===undefined&&!genErr)?<span className="mc-loadtxt" style={{color:'var(--faint)'}}>Generating summary…</span>:(app.history||"—"))}</div>
                <div className="mc-chips">{(displaySector(app).length?displaySector(app):["Unclassified"]).map(s=><span key={s} className="mc-chip sec">{s}</span>)}
                  {recTech(app).map(s=><span key={s} className="mc-chip tech" title={"Technology used"}>{s}</span>)}</div>
                <div className="mc-profcontact">
                  <div>{"CEO"} {app.ceo||"—"}</div>
                  {app.email&&<div>{app.email}</div>}
                  {app.phone&&<div>{app.phone}</div>}
                </div>
                {!app.imported&&<span className={"mc-tag "+(app.custom?"add":"demo")}>{app.custom?"Added manually":"Seeded team"}</span>}
              </div>
              <div className="mc-profright">
                {genErr&&<div style={{margin:'0 0 10px',padding:'7px 10px',background:'var(--spark-soft)',border:'1px solid color-mix(in srgb, var(--c-red) 30%, transparent)',borderRadius:8,color:'#B23',fontSize:11,fontFamily:'var(--body)'}}>Summary generation failed: {genErr}</div>}
                <div className="mc-ps">
                  <div className="cell"><div className="lab p">Problem <span style={{textTransform:'none',letterSpacing:0,color:'var(--dim)',fontWeight:500,fontSize:10.5}}>{"Summary"}</span></div>
                    {probSum[app.id]?probSum[app.id]:(probSumLoading?<span className="mc-loadtxt" style={{color:'var(--faint)'}}>{"Generating Summary…"}</span>:app.problem)}
                  </div>
                  <div className="cell"><div className="lab s">Solution <span style={{textTransform:'none',letterSpacing:0,color:'var(--dim)',fontWeight:500,fontSize:10.5}}>{"Summary"}</span></div>
                    {solSum[app.id]?solSum[app.id]:(solSumLoading?<span className="mc-loadtxt" style={{color:'var(--faint)'}}>{"Generating Summary…"}</span>:app.solution)}
                  </div>
                  <div className="cell"><div className="lab">{"Target customer"} <span style={{textTransform:'none',letterSpacing:0,color:'var(--dim)',fontWeight:500,fontSize:10.5}}>{"Summary"}</span></div>
                    {tarSum[app.id]?tarSum[app.id]:(tarSumLoading?<span className="mc-loadtxt" style={{color:'var(--faint)'}}>{"Generating Summary…"}</span>:app.target)}
                  </div>
                </div>
              </div>
            </div>
            <button className="mc-more" style={{marginTop:12}} onClick={()=>openInDirectory(app.id,"applicant")}>{"More in directory →"}</button>
          </section>





          <section className={"mc-ctrl"+(ctrlOpen?" open":" closed")}>
            <button className="mc-ctrl-toggle" onClick={()=>setCtrlOpen(o=>!o)} aria-expanded={ctrlOpen}>
              <span className="ttl">{"Matching criteria"}</span>
              <span className="sum">{(()=>{
                const labels={sector:"Industry",solution:"Solution",problem:"Problem",target:"Target",exp:"Experience"};
                const on=Object.keys(labels).filter(k=>topicsOn[k]).map(k=>labels[k]);
                const bits=[`by ${on.join("·")}`];
                if(query.trim()) bits.push(`"${query.trim().slice(0,24)}"`);
                const exOn=Object.entries({writeOff:"Write off",exited:"Exit",competitor:"Same industry",mockProfile:"Unverified",noInvestRecord:"No investment record"}).filter(([k])=>excl[k]).map(([,v])=>v);
                if(exOn.length) bits.push(`excl. ${exOn.join("·")}`);
                return bits.join(" · ");
              })()}</span>
              <span className={"chev"+(ctrlOpen?" open":"")}><Icon name="chevron" size={14}/></span>
            </button>
            <div className="mc-ctrl-body">
            <div className="mc-ctrl-lbl">{"What do we match on?"}</div>
            <div className="mc-modes">
              <span className="mc-mode chk on fixed">{"Industry"}
                <span onClick={e=>e.preventDefault()}><MiniHelp topic={MINI_TOPICS.topicSector}/></span>
              </span>
              <MiniHelp topic={MINI_TOPICS.mode}/>
            </div>
            <div className="mc-topicnow">
              {<>Candidates in the <b>same industry category</b> as the team are listed first, regardless of score.
                    If none in that industry are usable, the search widens to all batches.</>}
            </div>
            <div className="mc-exclhd" style={{marginTop:18}}>{"Preferred matching criteria (optional)"}<MiniHelp topic={MINI_TOPICS.matchQuery}/></div>
            <div className="mc-row" style={{marginTop:0}}>
              <div className="mc-search">
                <span style={{color:'var(--faint)'}}></span>
                <input value={query} onChange={e=>setQuery(e.target.value)}
                  placeholder={"Enter your matching criteria — e.g. B2B SaaS sales advice, Japan expansion experience, healthcare regulation…"}/>
              </div>
            </div>
            <div className="mc-exclsec">
              <div>
                <div className="mc-exclhd">{"Matching candidate scope"}</div>
                <select className="mc-select" value={matchPoolScope} onChange={e=>setMatchPoolScope(e.target.value)}>
                  {poolScopeOptions.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </div>
              <div>
                <div className="mc-exclhd">{"Team cohort year range"}</div>
                <div style={{fontSize:11,fontWeight:400,color:'var(--faint)',marginTop:0,marginBottom:8,lineHeight:1.4}}>{"Teams from older cohorts have lower matching success rates"}</div>
                <select className="mc-select" value={recentYearN} onChange={e=>setRecentYearN(Number(e.target.value))}>
                  <option value={0}>{"All years"}</option>
                  <option value={3}>{`Last 3 years only (${Math.max(1,maxCohortYear-2)}–${maxCohortYear})`}</option>
                  <option value={5}>{`Last 5 years only (${Math.max(1,maxCohortYear-4)}–${maxCohortYear})`}</option>
                </select>
              </div>
              <div>
                <div className="mc-exclhd">{"Exclusion conditions"}<MiniHelp topic={MINI_TOPICS.weights}/></div>
                <div className="mc-toggles">
                  {[["writeOff","Exclude write-off teams","exclWriteOff"],["exited","Exclude exited teams","exclExited"],["competitor","Exclude same-industry","exclCompetitor"],["mockProfile","Exclude unverified profiles","exclMock"],["noInvestRecord","Exclude companies with no investment record","exclNoSlab"]].map(([k,l,tk])=>(
                    <label key={k} className="mc-tg"><input type="checkbox" checked={excl[k]} onChange={e=>setExcl(x=>({...x,[k]:e.target.checked}))}/>{l}
                      <span onClick={e=>e.preventDefault()}><MiniHelp topic={MINI_TOPICS[tk]}/></span>
                    </label>
                  ))}
                </div>
              </div>
              <div style={{gridColumn:'1 / -1'}}>
                <div className="mc-exclhd" style={{marginTop:4}}>{"Exclude these industries"}
                  <span style={{fontWeight:400,color:'var(--faint)',marginLeft:8,fontSize:11}}>{"Selected categories never appear in the ranking"}</span>
                </div>
                <div className="mc-industryex">
                  {INDUSTRY_MAJORS.map(m=>{
                    const on=exclMajors.includes(m);
                    return (
                      <button key={m} type="button" className={"mc-industrychip"+(on?" on":"")}
                        onClick={()=>setExclMajors(v=>on?v.filter(x=>x!==m):[...v,m])}>{m}</button>
                    );
                  })}
                  {exclMajors.length>0&&(
                    <button type="button" className="mc-industrychip clear" onClick={()=>setExclMajors([])}>{"Clear all"}</button>
                  )}
                </div>
                <div className="mc-exclhd" style={{marginTop:12}}>{"Exclude these technologies"}
                  <span style={{fontWeight:400,color:'var(--faint)',marginLeft:8,fontSize:11}}>{"Removes companies tagged with the technology, whatever their industry"}</span>
                </div>
                <div className="mc-industryex">
                  {INDUSTRY_TECH.map(t=>{
                    const on=exclTech.includes(t);
                    return (
                      <button key={t} type="button" className={"mc-industrychip"+(on?" on":"")}
                        onClick={()=>setExclTech(v=>on?v.filter(x=>x!==t):[...v,t])}>{t}</button>
                    );
                  })}
                  {exclTech.length>0&&(
                    <button type="button" className="mc-industrychip clear" onClick={()=>setExclTech([])}>{"Clear all"}</button>
                  )}
                </div>
              </div>
              <div style={{gridColumn:'1 / -1'}}>
                {(()=>{ const exlabels={writeOff:"Write-off teams",exited:"Exited teams",competitor:"Same industry",mockProfile:"Unverified profiles",noInvestRecord:"No investment record"};
                  const onKeys=Object.keys(exlabels).filter(k=>excl[k]);
                  const bits=[];
                  if(onKeys.length) bits.push(<>Currently excluding <b>{onKeys.map(k=>exlabels[k]).join(' · ')}</b></>);
                  if(exclMajors.length) bits.push(<>Industries <b>{exclMajors.join(' · ')}</b> excluded</>);
                  if(exclTech.length) bits.push(<>Companies using <b>{exclTech.join(' · ')}</b> also excluded</>);
                  if(!bits.length) return null;
                  return <div className="mc-exclnow">{bits.map((b,i)=><div key={i}>{b}</div>)}</div>;
                })()}
              </div>
            </div>
            </div>
          </section>

          {!analyzed ? (
            <div className="mc-matchprompt">
              <div className="mc-matchprompt-ic"></div>
              <p>{"Run the match to rank every eligible mentor for this team."}</p>
              <button className="mc-btn primary" onClick={runMatch}><Icon name="spark" size={15} />{"Run matching"}</button>
            </div>
          ) : (aiState==="loading") ? (
            <div className="mc-res">
              <div className="mc-skel-label">{"Analyzing matches…"}</div>
              {Array.from({length:4}).map((_,i)=>(
                <div className="mc-skel-card" key={i}>
                  <div className="mc-skel-row">
                    <div className="mc-skel-circle"/>
                    <div style={{flex:1,minWidth:0}}>
                      <div className="mc-skel-line" style={{width:'34%'}}/>
                      <div className="mc-skel-line" style={{width:'72%'}}/>
                      <div className="mc-skel-line" style={{width:'52%',marginBottom:0}}/>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (aiState==="error") ? (
            <div className="mc-matchprompt">
              <div className="mc-matchprompt-ic"></div>
              <p>{"Matching failed."}</p>
              {aiErr&&<p style={{fontSize:12,color:'var(--faint)',fontFamily:'var(--mono)',wordBreak:'break-all'}}>{aiErr}</p>}
              <button className="mc-btn primary" onClick={runMatch}>{"Retry"}</button>
            </div>
          ) : (<>
          {/* status */}
          <div className="mc-status" style={{position:'relative'}}>
            <h2 style={{margin:0}}>{"Top 10 best matches"}</h2>
            <MiniHelp topic={MINI_TOPICS.aiRank}/>
            <button className="mc-btn sm" onClick={runMatch}><Icon name="refresh" size={14} />{"Re-match"}</button>
            {display.length>0&&<button className="mc-btn sm" onClick={exportMatchesCsv} title={"Downloads scores, per-dimension scores and the AI's reasoning as CSV (opens directly in Excel)"}>{"⬇ Export CSV"}</button>}
            <span style={{color:'var(--faint)'}}>· {`${ranked.length} candidates evaluated`}</span>
            {idleNudgeShow&&(
              <div className="mc-idlenudge">
                {"Not sure what to click? Press the "}<b>?</b>{"button on the right for an easy explanation of this screen."}
                <button type="button" onClick={dismissIdleNudge}>{"Got it"}</button>
              </div>
            )}
          </div>
          {poolSummary&&(
            <div className="mc-poolsum">
              <b>{`${poolSummary.total} candidates → ${poolSummary.kept} passed filters → ${poolSummary.scored} ranked`}</b>
              {poolSummary.reasons.length>0&&<span className="why">{"Filtered out: "}{poolSummary.reasons.join(' · ')}</span>}
              {poolSummary.kept<10&&<span className="warn">{"Fewer than 10 candidates passed the filters — if results look weak, the candidate pool is the likely cause, not the AI. Try relaxing the exclusions or widening the scope."}</span>}
              {allBatches&&(
                <span className="warn" style={{display:'block',marginTop:6}}>
                  {batchWidened
                    ? `No candidate in Batch 15+ scored above ${WIDEN_SCORE_THRESHOLD} — for this team only, the search was widened to all batches (including Batch 1-14).`
                    : "For this team only, all batches (including Batch 1-14) are being searched."}
                  {' '}
                  <button className="mc-linkbtn" onClick={()=>setBatchScope(false,false,true)}>
                    {"Back to Batch 15+ only"}
                  </button>
                </span>
              )}
            </div>
          )}

          <div className="mc-directcmp">
            <div className="mc-directcmp-lbl">{"Already have a mentor in mind? — Compare directly with another mentor (even outside the top 10)"}</div>
            <div style={{position:'relative',maxWidth:420}}>
              <input className="mc-in" placeholder={"Search by mentor (portfolio company) name"}
                value={directCompareQuery}
                onChange={e=>{setDirectCompareQuery(e.target.value);setDirectCompareAlumId(null);}}/>
              {directCompareHits.length>0&&!directCompareAlumId&&(
                <div className="mc-directcmp-hits">
                  {directCompareHits.map(a=>(
                    <button key={a.id} className="mc-directcmp-hit" onClick={()=>{setDirectCompareAlumId(a.id);setDirectCompareQuery(a.company);}}>
                      {a.company}<span style={{color:'var(--faint)',marginLeft:6}}>{a.ceo||""}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {directCompareAlumId&&!directCompareResult&&<p style={{fontSize:12,color:'var(--faint)',marginTop:8}}>{"The score will be calculated shortly…"}</p>}
            {directCompareResult&&directCompareResult.noAI&&(
              <div className="mc-directcheck">
                {directCheckState==="idle"&&(<>
                  <p>{"This mentor wasn't scored in this 'AI match' (AI only evaluates top candidates). If this mentor still looks good, you can ask AI separately."}</p>
                  <button className="mc-btn sm" onClick={checkDirectAI}>{"Check just this mentor with AI"}</button>
                </>)}
                {directCheckState==="loading"&&<p style={{color:'var(--faint)'}}>{"AI is analyzing this mentor…"}</p>}
                
                {directCheckState==="error"&&<p style={{color:'var(--spark2)'}}>{"Analysis failed."} <button className="mc-reveal" onClick={checkDirectAI}>{"Retry"}</button></p>}
                {directCheckState==="done"&&directCheckResult&&(
                  <div className="mc-directcheck-res">
                    {(()=>{
                      const dScore=Math.round(weightedAiScore(directCheckResult,weights) ?? directCheckResult.score);
                      const madeIt=top10MinScore!=null && dScore>=top10MinScore;
                      return <p><b>{`AI analysis result: ${dScore} pts`}</b>{top10MinScore!=null
                        ? (madeIt
                            ? ` — Higher than the current TOP 10 cutoff (${top10MinScore} pts). It may appear in the list once the candidate pool changes.`
                            : ` — The current TOP 10 cutoff is ${top10MinScore} pts, so this didn't make the cut.`)
                        : ' — Not included in the TOP 10.'}</p>;
                    })()}
                    {directCheckResult.reason&&<p className="mc-directcheck-sub">{directCheckResult.reason}</p>}
                    {directCheckResult.pros&&<p className="mc-directcheck-sub">{directCheckResult.pros}</p>}
                    {directCheckResult.watch&&<p className="mc-directcheck-sub">! {directCheckResult.watch}</p>}
                  </div>
                )}
              </div>
            )}
          </div>
          {directCompareResult&&!directCompareResult.noAI&&(
            <div className="mc-res" style={{marginBottom:18}}>
              <ResultCard key={"direct-"+directCompareResult.r.a.id} r={directCompareResult.r} pct={directCompareResult.pct} rank="★" ai={directCompareResult.ai} app={app}
                reqStatus={app?((openReqForPair(app.id,directCompareResult.r.a.id)||{}).status||null):null}
                confirmedCount={app?matches.filter(m=>m.applicantId===app.id&&m.alumId===directCompareResult.r.a.id).length:0}
                onRequest={()=>app&&setReqDraft({applicant:app,alum:directCompareResult.r.a})}
                onMore={()=>openInDirectory(directCompareResult.r.a.id,directCompareResult.r.a._kind==='team'?"applicant":"alum",true)}
                experienceCount={alumLoad[directCompareResult.r.a.id]||0} investInfo={investStatusFor(directCompareResult.r.a.company)}
                whyCache={whyCache} onWhySaved={saveWhy}/>
            </div>
          )}

          <div className="mc-res">
            {display.map((x,i)=><ResultCard key={x.r.a.id} r={x.r} pct={x.pct} rank={i+1} ai={x.ai} app={app} reqStatus={app?((openReqForPair(app.id,x.r.a.id)||{}).status||null):null} confirmedCount={app?matches.filter(m=>m.applicantId===app.id&&m.alumId===x.r.a.id).length:0} experienceCount={alumLoad[x.r.a.id]||0} investInfo={investStatusFor(x.r.a.company)} sameIndustry={x.sameIndustry} nearIndustry={x.nearIndustry} crossIndustry={x.crossIndustry} crossByTaxonomy={x.crossByTaxonomy} industryUnknown={x.industryUnknown} industryInferred={x.industryInferred} notes={x.notes} onRequest={()=>app&&setReqDraft({applicant:app,alum:x.r.a})} onMore={()=>openInDirectory(x.r.a.id,x.r.a._kind==='team'?"applicant":"alum",true)} whyCache={whyCache} onWhySaved={saveWhy}/>)}
            {display.length===0&&<EmptyHint icon="">{"Too many exclusion conditions. Please turn some off."}</EmptyHint>}
          </div>

          </>)}
          </>) : null}
          <footer className="mc-foot">
            <b>{"Scoring ·"}</b> {"Five axes — industry, solution, problem, target, experience — each blending keyword and vector similarity, then reranked with an industry adjustment. Industry alignment is judged from the taxonomy, never from shared vocabulary, so two companies that merely use the same technology are not treated as sharing a market."}<br/>
            <b>{"No model call ·"}</b> {"Scoring, classification, summaries and rationales all run locally and deterministically. The same team against the same pool always produces the same ranking."}<br/>
            <b>{"Data ·"}</b> {"Every company, founder, email address and meeting in this build is invented. Nothing here is a real record."}
          </footer>
        </main>
      </div>
      )}
        </div>
      )}

      {view==="matching" && matchAllSearch && (
        <div className="mc-drillpage">
          <button className="mc-backbtn" onClick={()=>{setMatchAllSearch(false);setMatchAllQuery("");}}>{t("drill.backToDivisions")}</button>
          <h1 className="mc-drillhead">{t("search.poolTitle")}</h1>
          <p className="mc-drillsub">{t("matching.poolSub")}</p>
          <input className="mc-in" autoFocus placeholder={t("matching.poolSearchPh")} value={matchAllQuery} onChange={e=>setMatchAllQuery(e.target.value)} style={{marginBottom:14,maxWidth:420}}/>
          <div className="mc-allsearch-list">
            {(()=>{
              const q=matchAllQuery.trim().toLowerCase();
              const all=cohorts.flatMap(c=>c.applicants.map(a=>({a,c})));
              const hits=q?all.filter(({a})=>(a.company||"").toLowerCase().includes(q)):all;
              if(!hits.length) return <div className="mc-obx-empty">{q?t("drill.noSearchResult"):t("matching.noTeams")}</div>;
              return hits.slice(0,60).map(({a,c})=>{
                const isPf=c.id==='portfolio';
                return (
                  <button key={a.id} className="mc-drow" onClick={()=>{setTlDivision(c.division||ALL_DIVISIONS);setCohortId(c.id);setSel(a.id);setMatchAllSearch(false);setMatchAllQuery("");}}>
                    <span className="mc-drow-co"><b>{a.company}</b>{a.ceo?<span className="mc-faint"> · {a.ceo}</span>:null}</span>
                    <span className="mc-drow-meta">{isPf?t("matching.rowPortfolio"):`${c.division}${c.division&&(c.project||c.name)?' · ':''}${c.project||c.name}`}</span>
                    <span className="mc-drow-open">{t("matching.rowMatch")}</span>
                  </button>
                );
              });
            })()}
          </div>
        </div>
      )}
      </div>
      </div>
      </div>
      <nav className="mc-bottomnav">
        {[["home","home","HOME"],["teamlist","teams","TEAMS"],["matching","match","MATCH"],["scheduling","calendar","MEET"],["mail","mail","MAIL"],["directory","book","FIND"]].map(([v,ic,l])=>(
          <button key={v} className={"mc-bottomnav-b"+(view===v?" on":"")} onClick={()=>{if(v==="matching"||v==="teamlist"){setTlDivision(null);setCohortId(null);setSel(null);setShowAddPanel(false);setTeamModal(null);setMatchAllSearch(false);setMatchAllQuery("");} if(v==="scheduling"){setSchedDivisionG(null);setSchedCohortIdG(null);} setDirOverlayOpen(false); setSchedOverlayOpen(false); viaHeaderNavRef.current=true; setView(v);}}>
            <span className="ic"><Icon name={ic} size={19} /></span><span className="lb">{l}</span>
          </button>
        ))}
      </nav>
    </div>
    </div>
    {helpTopic && <HelpSidePanel key={helpTopic.title} topic={helpTopic} onClose={()=>setHelpTopic(null)}/>}
    {showHeaderTour && <HeaderTour onClose={dismissHeaderTour}/>}
    {!showHeaderTour && onboardSteps && <OnboardingModal key={view} view={view} steps={onboardSteps} onClose={dismissOnboard}/>}
    </div>
    </TourActiveContext.Provider>
    </HelpPanelCtx.Provider>
  );
}
