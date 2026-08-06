import React, { useState, useEffect, useRef } from "react";
import * as SUPA from "./demo-store.js";
import { BRAND } from "./demo-data.js";
import { sendMail, tplToMentee, tplToMentorFromMentee, tplStuck, tplConfirmed, tplRelacjaRescheduled } from "./mailer.js";

// Program-team inbox that receives a copy of every coordination event.
const RELACJA = SUPA.DEMO_USER.email;

const C = {
  spark: "#FF5C5C", ink: "#17181F", tx: "#3A3D48", faint: "#9AA0AA",
  line: "#E6E7EB", green: "#0ABF74", greenDk: "#067A4A", blue: "#3B8EF0", soft: "#F7F7F9",
};
const wrapS = {
  fontFamily: "-apple-system,'Apple SD Gothic Neo',sans-serif",
  maxWidth: 560, margin: "0 auto", padding: "40px 20px", color: C.ink,
};
const wrapWideS = { ...wrapS, maxWidth: 760 };

// Shown on every state of this page. Someone can arrive here straight from a
// link with no other context, so the notice has to travel with the page.
function DemoNotice() {
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: "0 0 14px", padding: "8px 11px",
      border: "1px solid #D8DAE2", borderLeft: "3px solid #2E6BE6", borderRadius: 8, background: "#F4F6F9",
      fontSize: 11.5, lineHeight: 1.55, color: "#585B70" }}>
      <span style={{ display: "inline-flex", padding: "2px 8px", borderRadius: 999, border: "1px solid #2E6BE6",
        color: "#2E6BE6", fontSize: 10, fontWeight: 700, letterSpacing: ".04em", whiteSpace: "nowrap" }}>DEMO</span>
      <span>Public demo — every company, person and meeting here is invented, and nothing you do on this page
        sends an email or leaves your browser.</span>
    </div>
  );
}
const cardS = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 14, padding: 24, boxShadow: "0 2px 14px rgba(0,0,0,.05)" };
const btnS = (bg) => ({
  width: "100%", padding: "13px 18px", borderRadius: 10, border: "none",
  background: bg, color: "#fff", fontSize: 15, fontWeight: 700, cursor: "pointer", marginTop: 10,
});

const DURATIONS = [30, 45, 60, 90, 120];
const selS = {
  flex: 1, padding: "10px 8px", border: "1px solid #E6E7EB", borderRadius: 8,
  fontSize: 15, fontWeight: 600, background: "#fff", cursor: "pointer",
  appearance: "auto", minWidth: 0,
};

function genSlots(win, duration) {
  const out = [];
  const [sh, sm] = String(win.start).split(":").map(Number);
  const [eh, em] = String(win.end).split(":").map(Number);
  let cur = sh * 60 + sm;
  const end = eh * 60 + em;
  while (cur + duration <= end) {
    const hh = String(Math.floor(cur / 60)).padStart(2, "0");
    const mm = String(cur % 60).padStart(2, "0");
    out.push(`${win.date} ${hh}:${mm}`);
    cur += duration;
  }
  return out;
}
function slotsByDate(windows, duration) {
  const map = {};
  for (const w of windows || []) {
    for (const s of genSlots(w, duration)) {
      const [d, t] = s.split(" ");
      (map[d] = map[d] || []).push(t);
    }
  }
  Object.values(map).forEach((arr) => arr.sort());
  return map;
}
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function prettyDateHeader(ds) {
  const [y, m, d] = ds.split("-").map(Number);
  const dow = DOW[new Date(y, m - 1, d).getDay()];
  return `${dow} ${d} ${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][m - 1]}`;
}

const navS = {
  width: 32, height: 32, borderRadius: 8, border: "1px solid #E6E7EB",
  background: "#fff", fontSize: 18, fontWeight: 700, color: "#3A3D48", lineHeight: 1,
};

const HELP_TOPICS_SP = {
  propose: {
    title: "Proposing times",
    description: `Press and drag across the calendar to paint the times you are free. Dragging over a painted block again clears it.

The more you paint, the easier it is for the other side to find something that works. If you are the mentor, choose the meeting length first.

When you are done, "Send these times" passes them along. The meeting is confirmed as soon as the other side picks one.`,
  },
  confirm: {
    title: "Confirming a time",
    description: `Pick one of the times the other side offered.

Tap a time to select it, then "Confirm this time" to lock it in. Both sides get a confirmation email with the video link.

If none of them work, use the button at the bottom to propose your own times instead, or ask the programme team to sort it out.`,
  },
  confirmed: {
    title: "Confirmed meeting",
    description: `The meeting is set. The date, time and video link are shown above — join at the link when the time comes.

If you can no longer make it, "Reschedule" releases this slot and lets you propose new times.`,
  },
  rescheduleConfirm: {
    title: "Confirming a reschedule",
    description: `Confirming here cancels the agreed time and its calendar entry, and takes you straight to picking new times.

If you landed here by accident, "No, leave it as it is" backs out with nothing changed.`,
  },
  stuck: {
    title: "Being coordinated",
    description: `The times the two sides offered did not overlap, so the programme team is arranging one directly. Nothing is needed from you — they will be in touch shortly.`,
  },
  cancelled: {
    title: "Cancelled request",
    description: `This request has been cancelled and the link no longer works. Reply to the original email if you have questions.`,
  },
  waiting: {
    title: "Waiting on the other side",
    description: `It is the other side\u2019s turn to pick or confirm a time, so there is nothing for you to do right now. You will get an email as soon as they do.`,
  },
};

const helpBtnS = {
  position: "fixed", right: 18, bottom: 18, zIndex: 300,
  width: 44, height: 44, borderRadius: "50%", border: "none",
  background: C.spark, color: "#fff", fontSize: 19, fontWeight: 800,
  cursor: "pointer", boxShadow: "0 4px 14px rgba(0,0,0,.2)",
};
const helpPanelS = {
  position: "fixed", right: 18, bottom: 70, zIndex: 300,
  width: 320, maxWidth: "88vw", maxHeight: "68vh",
  background: "#fff", border: `1px solid ${C.line}`, borderRadius: 14,
  boxShadow: "0 10px 34px rgba(0,0,0,.2)",
  display: "flex", flexDirection: "column", overflow: "hidden",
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

// Help bubble. The original opened a small chat backed by a model; the demo
// shows the written explanation for the topic instead, since nothing here calls
// out to a network.
function HelpTip({ topic }) {
  const [open, setOpen] = useState(false);
  const body = topic.description || topic.text || "";

  return (
    <>
      <button style={helpBtnS} onClick={() => setOpen((o) => !o)} title="Help">?</button>
      {open && (
        <div style={helpPanelS}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: `1px solid ${C.line}`, fontSize: 12.5, fontWeight: 700, color: C.tx }}>
            <span>{topic.title || "Help"}</span>
            <button onClick={() => setOpen(false)} style={{ border: "none", background: "none", color: C.faint, cursor: "pointer", fontSize: 15 }} aria-label="Close">✕</button>
          </div>
          <div style={{ flex: 1, overflowY: "auto", padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
            {String(body).split(/\n\s*\n/).filter((x) => x.trim()).map((p, i) => (
              <div key={i} style={{ fontSize: 12.5, lineHeight: 1.65, padding: "8px 10px", borderRadius: 9, whiteSpace: "pre-wrap", background: "#F4F8FF", color: C.tx }}>
                {stripMd(p)}
              </div>
            ))}
            <div style={{ fontSize: 11.5, lineHeight: 1.6, color: C.faint, padding: "0 2px" }}>
              This is a public demo. Every company, person and meeting shown here is fictional.
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const GRID_STEP = 30;
const GRID_START = 7 * 60;    // 07:00
const GRID_END = 23 * 60;     // 23:00
const GRID_ROWS = (() => { const r = []; for (let m = GRID_START; m < GRID_END; m += GRID_STEP) r.push(m); return r; })();
const minToHHMM = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const hhmmToMin = (s) => { const [h, m] = String(s).split(":").map(Number); return h * 60 + m; };

function windowsToCells(windows) {
  const set = new Set();
  for (const w of windows || []) {
    let cur = hhmmToMin(w.start); const end = hhmmToMin(w.end);
    while (cur < end) { set.add(w.date + "|" + cur); cur += GRID_STEP; }
  }
  return set;
}
function cellsToWindows(cells) {
  const byDate = {};
  for (const key of cells) {
    const [date, m] = key.split("|");
    (byDate[date] = byDate[date] || []).push(Number(m));
  }
  const out = [];
  for (const date of Object.keys(byDate)) {
    const mins = byDate[date].sort((a, b) => a - b);
    let segStart = mins[0], prev = mins[0];
    for (let i = 1; i <= mins.length; i++) {
      const cur = mins[i];
      if (cur === prev + GRID_STEP) { prev = cur; continue; }
      out.push({ date, start: minToHHMM(segStart), end: minToHHMM(prev + GRID_STEP) });
      if (i < mins.length) { segStart = cur; prev = cur; }
    }
  }
  return out;
}

const startOfWeek = (d) => { const x = new Date(d); x.setDate(x.getDate() - x.getDay()); x.setHours(0, 0, 0, 0); return x; };

function WeekGrid({ weekStart, maxD, windows, setWindows, blocked = [] }) {
  const [cells, setCells] = useState(() => windowsToCells(windows));
  const dragModeRef = useRef(null);
  const draggingRef = useRef(false);

  useEffect(() => { setWindows(cellsToWindows(cells)); }, [cells]); // eslint-disable-line
  useEffect(() => {
    const end = () => { draggingRef.current = false; dragModeRef.current = null; };
    window.addEventListener("mouseup", end);
    window.addEventListener("touchend", end);
    return () => { window.removeEventListener("mouseup", end); window.removeEventListener("touchend", end); };
  }, []);

  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d; });
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const isDisabled = (d) => d <= today || d > maxD;

  const cellKey = (ds, m) => `${ds}|${m}`;
  const isPainted = (ds, m) => cells.has(cellKey(ds, m));
  const isBlockedCell = (ds, m) => blocked.some((w) => typeof w !== "string" && w.date === ds && m >= hhmmToMin(w.start) && m < hhmmToMin(w.end));

  const paint = (ds, m, mode) => {
    setCells((prev) => { const next = new Set(prev); const k = cellKey(ds, m); if (mode) next.add(k); else next.delete(k); return next; });
  };
  const onStart = (ds, m, disabled) => {
    if (disabled) return;
    const mode = !isPainted(ds, m);
    dragModeRef.current = mode; draggingRef.current = true;
    paint(ds, m, mode);
  };
  const onEnter = (ds, m, disabled) => {
    if (disabled || !draggingRef.current || dragModeRef.current === null) return;
    paint(ds, m, dragModeRef.current);
  };
  const onTouchMove = (e) => {
    if (!draggingRef.current) return;
    const t = e.touches && e.touches[0]; if (!t) return;
    const el = document.elementFromPoint(t.clientX, t.clientY);
    if (el && el.dataset && el.dataset.date) onEnter(el.dataset.date, Number(el.dataset.min), el.dataset.disabled === "1");
  };

  return (
    <div>
      <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8 }}>
        {days[0].getMonth() + 1}/{days[0].getDate()} – {days[6].getMonth() + 1}/{days[6].getDate()}
      </div>
      <div style={{ fontSize: 11.5, color: C.faint, marginBottom: 8 }}>
        Press and drag to paint the times you are free. Drag over a painted block again to clear it.
      </div>
      <div style={{ overflowX: "auto" }} onTouchMove={onTouchMove}>
        <div style={{ display: "grid", gridTemplateColumns: "40px repeat(7, minmax(38px, 1fr))", userSelect: "none", minWidth: 400 }}>
          <div />
          {days.map((d) => {
            const disabled = isDisabled(d);
            return (
              <div key={ymd(d)} style={{ textAlign: "center", fontSize: 11, fontWeight: 800, padding: "2px 0", color: disabled ? "#D7D9DE" : C.ink }}>
                <div>{d.getDate()}</div>
                <div style={{ fontSize: 10, fontWeight: 700, color: disabled ? "#D7D9DE" : d.getDay() === 0 ? "#FF5C5C" : d.getDay() === 6 ? C.blue : C.faint }}>{DOW[d.getDay()]}</div>
              </div>
            );
          })}
          {GRID_ROWS.map((m) => (
            <React.Fragment key={m}>
              <div style={{ fontSize: 9.5, color: C.faint, textAlign: "right", paddingRight: 4, position: "relative", top: -5 }}>
                {m % 60 === 0 ? minToHHMM(m) : ""}
              </div>
              {days.map((d) => {
                const ds = ymd(d);
                const disabled = isDisabled(d);
                const painted = !disabled && isPainted(ds, m);
                const blockedHint = !disabled && !painted && isBlockedCell(ds, m);
                return (
                  <div
                    key={ds + m}
                    data-date={ds} data-min={m} data-disabled={disabled ? "1" : "0"}
                    onMouseDown={() => onStart(ds, m, disabled)}
                    onMouseEnter={() => onEnter(ds, m, disabled)}
                    onTouchStart={(e) => { if (disabled) return; e.preventDefault(); onStart(ds, m, disabled); }}
                    style={{
                      height: 14, cursor: disabled ? "default" : "pointer", touchAction: "none",
                      borderTop: m % 60 === 0 ? "1px solid #E6E7EB" : "1px solid #F2F2F4",
                      borderLeft: "1px solid #F2F2F4",
                      background: disabled ? "#FAFAFB" : painted ? C.blue : blockedHint ? "#FFF6D9" : "#fff",
                    }}
                  />
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}

function MiniMonthCal({ monthCur, setMonthCur, selectedDate, setSelectedDate, weekStart, today, maxD, windows }) {
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const first = new Date(monthCur.getFullYear(), monthCur.getMonth(), 1);
  const daysInMonth = new Date(monthCur.getFullYear(), monthCur.getMonth() + 1, 0).getDate();
  const cells = []; for (let i = 0; i < first.getDay(); i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(monthCur.getFullYear(), monthCur.getMonth(), d));
  const weekEnd = new Date(weekStart); weekEnd.setDate(weekStart.getDate() + 6);
  const hasWindow = (ds) => (windows || []).some((w) => w.date === ds);
  const canPrevMonth = monthCur.getFullYear() > today.getFullYear() || (monthCur.getFullYear() === today.getFullYear() && monthCur.getMonth() > today.getMonth());
  const nextMonthFirst = new Date(monthCur.getFullYear(), monthCur.getMonth() + 1, 1);
  const canNextMonth = nextMonthFirst <= maxD;

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
        <button type="button" onClick={() => setMonthCur((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))} disabled={!canPrevMonth}
          style={{ ...navS, opacity: canPrevMonth ? 1 : .3, cursor: canPrevMonth ? "pointer" : "default" }}>‹</button>
        <div style={{ fontSize: 14, fontWeight: 800 }}>{monthCur.toLocaleString("en-GB", { month: "long", year: "numeric" })}</div>
        <button type="button" onClick={() => setMonthCur((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))} disabled={!canNextMonth}
          style={{ ...navS, opacity: canNextMonth ? 1 : .3, cursor: canNextMonth ? "pointer" : "default" }}>›</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2, marginBottom: 4 }}>
        {DOW.map((w, i) => (
          <div key={w} style={{ textAlign: "center", fontSize: 10, fontWeight: 700, color: i === 0 ? "#FF5C5C" : i === 6 ? C.blue : C.faint }}>{w}</div>
        ))}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 2 }}>
        {cells.map((d, i) => {
          if (!d) return <div key={"e" + i} />;
          const ok = d > today && d <= maxD;
          const ds = ymd(d);
          const sel = ds === ymd(selectedDate);
          const inWeek = ok && d >= weekStart && d <= weekEnd;
          const has = hasWindow(ds);
          const dow = d.getDay();
          return (
            <button key={ds} type="button" disabled={!ok} onClick={() => setSelectedDate(d)} style={{
              padding: "8px 0", borderRadius: 7, fontSize: 12.5, position: "relative",
              cursor: ok ? "pointer" : "default",
              fontWeight: sel ? 800 : 500,
              border: sel ? `1.5px solid ${C.spark}` : "1px solid transparent",
              background: sel ? "#FFECEC" : inWeek ? "#EEF4FE" : "transparent",
              color: !ok ? "#D7D9DE" : sel ? C.spark : dow === 0 ? "#FF5C5C" : dow === 6 ? C.blue : C.ink,
            }}>
              {d.getDate()}
              {has && <span style={{ position: "absolute", bottom: 3, left: "50%", transform: "translateX(-50%)", width: 4, height: 4, borderRadius: "50%", background: C.blue }} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SchedulingPicker({ windows, setWindows, blocked = [] }) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  const maxD = new Date(today); maxD.setDate(today.getDate() + 30);
  const [selectedDate, setSelectedDate] = useState(tomorrow);
  const [monthCur, setMonthCur] = useState(() => new Date(tomorrow.getFullYear(), tomorrow.getMonth(), 1));
  const weekStart = startOfWeek(selectedDate);

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 22 }}>
      <div style={{ flex: "0 1 230px", minWidth: 220 }}>
        <MiniMonthCal monthCur={monthCur} setMonthCur={setMonthCur} selectedDate={selectedDate} setSelectedDate={setSelectedDate}
          weekStart={weekStart} today={today} maxD={maxD} windows={windows} />
      </div>
      <div style={{ flex: "1 1 320px", minWidth: 280, borderLeft: `1px solid ${C.line}`, paddingLeft: 22 }}>
        <WeekGrid weekStart={weekStart} maxD={maxD} windows={windows} setWindows={setWindows} blocked={blocked} />
      </div>
    </div>
  );
}


export default function SchedulePage({ token }) {
  const [state, setState] = useState({ loading: true });
  const [windows, setWindows] = useState([]);
  const [durationMin, setDurationMin] = useState(60);
  const [choice, setChoice] = useState(null);
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    (async () => {
      const r = await SUPA.fetchRequestByToken(token);
      if (!r) return setState({ loading: false, notFound: true });
      setState({ loading: false, ...r });
    })();
  }, [token]);

  if (state.loading) return <div style={wrapS}><p style={{ color: C.faint }}>Loading…</p></div>;
  if (state.notFound) {
    return (
      <div style={wrapS}><div style={cardS}>
        <h2 style={{ marginTop: 0 }}>This link is not valid</h2>
        <p style={{ color: C.tx, fontSize: 14 }}>It has either expired or was mistyped. Reply to the original email and we will send a new one.</p>
      </div></div>
    );
  }

  const { role, req } = state;

  if (done) {
    return (
      <div style={wrapS}><div style={cardS}>
        <div style={{ fontSize: 34, marginBottom: 8 }}>✅</div>
        <h2 style={{ margin: "0 0 8px" }}>{done.title}</h2>
        <p style={{ color: C.tx, fontSize: 14, lineHeight: 1.7 }}>{done.body}</p>
      </div></div>
    );
  }

  const proposedBy = req.proposedBy || null;
  const other = (who) => (who === "Mentor" ? "Mentee" : "Mentor");

  const submitProposal = async (proposer) => {
    if (!windows.length) return;
    const wins = [...windows].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
    const slotCount = wins.reduce((n, w) => n + genSlots(w, durationMin).length, 0);
    if (slotCount === 0) return alert(`None of the blocks you painted is long enough for a ${durationMin}-minute meeting. Paint a wider block, or shorten the meeting.`);
    setBusy(true);
    const dur = proposer === "Mentor" ? durationMin : (req.durationMin || durationMin);
    await SUPA.updateRequest(req.id, { status: "Times proposed", proposedSlots: wins, proposedBy: proposer, durationMin: dur });
    const updated = { ...req, proposedSlots: wins, proposedBy: proposer, durationMin: dur };

    if (proposer === "Mentor") {
      const m = tplToMentee(updated);
      await sendMail({ to: req.menteeEmail, subject: m.subject, html: m.html });
      await SUPA.insertOutbox({ requestId: req.id, to: req.menteeEmail, toRole: "Mentee", kind: "notify", subject: m.subject, body: "" });
      setDone({ title: "Your times have been sent", body: `${req.menteeCompany} received ${wins.length} window(s), giving ${slotCount} bookable slot(s). You will get an email once they confirm one.` });
    } else {
      const m = tplToMentorFromMentee(updated);
      await sendMail({ to: req.mentorEmail, subject: m.subject, html: m.html });
      await SUPA.insertOutbox({ requestId: req.id, to: req.mentorEmail, toRole: "Mentor", kind: "notify", subject: m.subject, body: "" });
      await SUPA.insertOutbox({ requestId: req.id, to: RELACJA, toRole: "PIC", kind: "notify", subject: `[Northwind Labs] ${req.menteeCompany} proposed their own times`, body: "" });
      setDone({ title: "Your times have been sent", body: `${req.mentorCompany} received ${wins.length} window(s), giving ${slotCount} bookable slot(s). The meeting is confirmed as soon as they pick one.` });
    }
    setBusy(false);
  };

  const confirmChoice = async () => {
    if (!choice) return;
    setBusy(true);
    await SUPA.updateRequest(req.id, { status: "Scheduled", finalSlot: choice });

    // The original created a real Google Meet room through the Calendar API and
    // put the join link in the confirmation email. There is no calendar here, so
    // the link is generated locally from the request id — stable, shareable
    // inside the demo, and pointing at a reserved example domain.
    const meetLink = `https://meet.example.test/${req.id}`;

    const updated = { ...req, finalSlot: choice, meetLink };
    await SUPA.insertMatch({
      requestId: req.id, applicantId: req.menteeId, applicantCompany: req.menteeCompany,
      alumId: req.mentorId, alumCompany: req.mentorCompany, ts: new Date().toISOString(),
    });
    const cm = tplConfirmed(updated, "Mentor");
    await sendMail({ to: req.mentorEmail, subject: cm.subject, html: cm.html });
    await SUPA.insertOutbox({ requestId: req.id, to: req.mentorEmail, toRole: "Mentor", kind: "confirmed", subject: cm.subject, body: `The meeting is confirmed for ${choice}.` });
    const ce = tplConfirmed(updated, "Mentee");
    await sendMail({ to: req.menteeEmail, subject: ce.subject, html: ce.html });
    await SUPA.insertOutbox({ requestId: req.id, to: req.menteeEmail, toRole: "Mentee", kind: "confirmed", subject: ce.subject, body: `The meeting is confirmed for ${choice}.` });
    await sendMail({ to: RELACJA, subject: cm.subject, html: cm.html });
    await SUPA.insertOutbox({ requestId: req.id, to: RELACJA, toRole: "PIC", kind: "confirmed", subject: cm.subject, body: "" });
    setBusy(false);
    setDone({ title: "The meeting is confirmed", body: `You are set for ${choice}.${meetLink ? " The video link is in your confirmation email." : ""}` });
  };

  const declineToStuck = async (byWho) => {
    setBusy(true);
    await SUPA.updateRequest(req.id, { status: "Stuck" });
    const s = tplStuck(req, byWho);
    await sendMail({ to: RELACJA, subject: s.subject, html: s.html });
    await SUPA.insertOutbox({ requestId: req.id, to: RELACJA, toRole: "PIC", kind: "stuck", subject: s.subject, body: "" });
    setBusy(false);
    setDone({ title: "Handed over to the programme team", body: "The two sets of times did not overlap, so the programme team will arrange one directly and be in touch shortly." });
  };

  const wantsReschedule = new URLSearchParams(window.location.search).get("reschedule") === "1";

  const startReschedule = async () => {
    setBusy(true);
    const prevSlot = req.finalSlot;
    try { await SUPA.deleteMatch(req.id); } catch (e) { console.error("[reschedule] could not remove the match:", e); }

    await SUPA.updateRequest(req.id, { status: "Requested", proposedSlots: [], proposedBy: null, finalSlot: null, prevSlot });

    const info = { ...req, prevSlot };
    const rl = tplRelacjaRescheduled(info, role);
    await sendMail({ to: RELACJA, subject: rl.subject, html: rl.html });
    await SUPA.insertOutbox({ requestId: req.id, to: RELACJA, toRole: "PIC", kind: "rescheduled", subject: rl.subject, body: "" });

    setState((s) => ({ ...s, req: { ...s.req, status: "Requested", proposedSlots: [], proposedBy: null, finalSlot: null, prevSlot } }));
    setBusy(false);
    window.history.replaceState(null, "", window.location.pathname);
  };


  if (req.status === "Cancelled") {
    return (
      <>
      <div style={wrapS}><div style={cardS}>
        <div style={{ fontSize: 34, marginBottom: 8 }}>🚫</div>
        <h2 style={{ margin: "0 0 8px" }}>This request was cancelled</h2>
        <p style={{ color: C.tx, fontSize: 14, lineHeight: 1.7 }}>
          <b>{req.menteeCompany}</b> ↔ <b>{req.mentorCompany}</b><br />
          This mentoring request has been cancelled, and the link no longer works.
        </p>
        <p style={{ color: C.faint, fontSize: 12.5 }}>Reply to the original email if you have questions.</p>
      </div></div>
      <HelpTip topic={HELP_TOPICS_SP.cancelled}/>
      </>
    );
  }

  if (req.status === "Stuck") {
    return (
      <>
      <div style={wrapS}><div style={cardS}>
        <div style={{ fontSize: 34, marginBottom: 8 }}>🤝</div>
        <h2 style={{ margin: "0 0 8px" }}>We are arranging this one directly</h2>
        <p style={{ color: C.tx, fontSize: 14, lineHeight: 1.7 }}>
          <b>{req.menteeCompany}</b> ↔ <b>{req.mentorCompany}</b><br />
          The times offered on both sides did not overlap, so the programme team is finding one. We will be in touch shortly.
        </p>
      </div></div>
      <HelpTip topic={HELP_TOPICS_SP.stuck}/>
      </>
    );
  }

  if (req.status === "Scheduled" && wantsReschedule) {
    return (
      <>
      <div style={wrapS}>
        <div style={{ fontSize: 12, fontWeight: 800, color: C.spark, letterSpacing: 1, marginBottom: 6 }}>{BRAND.toUpperCase()}</div>
        <DemoNotice />
        <h1 style={{ fontSize: 22, margin: "0 0 6px" }}>Reschedule this meeting?</h1>
        <div style={cardS}>
          <p style={{ color: C.tx, fontSize: 14, lineHeight: 1.7, marginTop: 0 }}>
            <b>{req.menteeCompany}</b> ↔ <b>{req.mentorCompany}</b><br />
            Currently confirmed for <b style={{ color: C.green }}>{req.finalSlot}</b>
          </p>
          <div style={{ background: "#FFF6D9", border: "1px solid #E8C766", borderRadius: 8, padding: "11px 13px", fontSize: 12.5, color: "#7A6200", lineHeight: 1.6 }}>
            Continuing <b>cancels</b> that time and its calendar entry, and takes you straight to picking new ones.
          </div>
          <button disabled={busy} onClick={startReschedule} style={{ ...btnS(C.spark), marginTop: 16 }}>
            {busy ? "Working…" : "Yes, let me pick new times"}
          </button>
          <button disabled={busy} onClick={() => { window.location.search = ""; }}
            style={{ width: "100%", padding: "11px 18px", borderRadius: 10, marginTop: 8, cursor: "pointer",
              border: `1px solid ${C.line}`, background: "#fff", color: C.faint, fontSize: 13 }}>
            No, leave it as it is
          </button>
        </div>
      </div>
      <HelpTip topic={HELP_TOPICS_SP.rescheduleConfirm}/>
      </>
    );
  }

  if (req.status === "Scheduled") {
    return (
      <>
      <div style={wrapS}><div style={cardS}>
        <div style={{ fontSize: 34, marginBottom: 8 }}>✅</div>
        <h2 style={{ margin: "0 0 8px" }}>Your meeting is confirmed</h2>
        <p style={{ color: C.tx, fontSize: 14 }}>
          <b>{req.menteeCompany}</b> ↔ <b>{req.mentorCompany}</b><br />
          <span style={{ color: C.green, fontWeight: 700, fontSize: 16 }}>{req.finalSlot}</span>
        </p>
        {req.meetLink && (
          <div style={{ background: "#F4F8FF", border: "1px solid #C9DDF9", borderRadius: 10, padding: "12px 14px", margin: "14px 0" }}>
            <div style={{ fontSize: 11, fontWeight: 800, color: C.blue, marginBottom: 5 }}>GOOGLE MEET</div>
            <a href={req.meetLink} target="_blank" rel="noreferrer"
              style={{ fontSize: 14, fontWeight: 700, color: C.blue, textDecoration: "none", wordBreak: "break-all" }}>
              {req.meetLink}
            </a>
          </div>
        )}
        <hr style={{ border: "none", borderTop: `1px solid ${C.line}`, margin: "18px 0" }} />
        <a href="?reschedule=1" style={{ fontSize: 13, color: C.spark, fontWeight: 700, textDecoration: "none" }}>
          Reschedule →
        </a>
      </div></div>
      <HelpTip topic={HELP_TOPICS_SP.confirmed}/>
      </>
    );
  }

  const iAmProposer = req.status === "Requested" || rejecting;
  const iAmConfirmer = req.status === "Times proposed" && proposedBy && role === other(proposedBy);

  if (iAmProposer) {
    const blocked = req.blockedSlots || [];
    const previewCount = windows.reduce((n, w) => n + genSlots(w, durationMin).length, 0);
    const isMentor = role === "Mentor";
    return (
      <>
      <div style={wrapWideS}>
        <div style={{ fontSize: 12, fontWeight: 800, color: C.spark, letterSpacing: 1, marginBottom: 6 }}>{BRAND.toUpperCase()}</div>
        <DemoNotice />
        <h1 style={{ fontSize: 22, margin: "0 0 6px" }}>When are you free?</h1>
        <p style={{ color: C.tx, fontSize: 14, marginBottom: 20 }}>
          {isMentor
            ? <>A mentoring session with <b>{req.menteeCompany}</b>. Choose how long it should run and paint the times that suit you; they will pick one from what you offer.</>
            : <>A session with <b>{req.mentorCompany}</b>. Paint the times that suit you and they will pick one from what you offer.</>}
        </p>
        {rejecting && (
          <div style={{ background: "#EAFAF3", border: "1px solid rgba(10,191,116,.3)", borderRadius: 8, padding: "10px 12px", fontSize: 12.5, color: "#067A4A", marginBottom: 14 }}>
            None of the times offered worked. <b>Paint the times that do</b> and the mentor will confirm one of them.
          </div>
        )}
        <div style={cardS}>
          {isMentor ? (
            <div style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Meeting length</div>
              <select value={durationMin} onChange={(e) => setDurationMin(Number(e.target.value))} style={{ ...selS, width: "100%" }}>
                {DURATIONS.map((d) => <option key={d} value={d}>{d} min</option>)}
              </select>
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: C.faint, marginBottom: 12 }}>Meeting length: <b style={{ color: C.tx }}>{req.durationMin || 60} min</b></div>
          )}

          <SchedulingPicker windows={windows} setWindows={setWindows} blocked={blocked} />

          {windows.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Painted windows ({windows.length}) · {previewCount} bookable slots</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {[...windows].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).map((w, i) => (
                  <span key={w.date + w.start + i} style={{ fontSize: 12, fontWeight: 700, padding: "5px 9px", borderRadius: 7, background: "#EEF4FE", color: C.blue }}>
                    {w.date.slice(5).replace("-", "/")} {w.start}~{w.end}
                  </span>
                ))}
              </div>
            </div>
          )}

          <button disabled={!windows.length || busy} onClick={() => submitProposal(role)}
            style={{ ...btnS(windows.length ? C.spark : "#D7D9DE"), cursor: windows.length ? "pointer" : "default" }}>
            {busy ? "Sending…" : "Send these times →"}
          </button>
        </div>
      </div>
      <HelpTip topic={HELP_TOPICS_SP.propose}/>
      </>
    );
  }

  if (iAmConfirmer) {
    const duration = req.durationMin || 60;
    const byDate = slotsByDate(req.proposedSlots, duration);
    const dates = Object.keys(byDate).sort();
    const proposerCompany = proposedBy === "Mentor" ? req.mentorCompany : req.menteeCompany;
    const isMentorConfirming = role === "Mentor";

    return (
      <>
      <div style={wrapS}>
        <div style={{ fontSize: 12, fontWeight: 800, color: C.spark, letterSpacing: 1, marginBottom: 6 }}>{BRAND.toUpperCase()}</div>
        <DemoNotice />
        <h1 style={{ fontSize: 22, margin: "0 0 6px" }}>Pick a meeting time</h1>
        <p style={{ color: C.tx, fontSize: 14, marginBottom: 20 }}>
          {proposedBy === "Mentor"
            ? <><b>{proposerCompany}</b> offered the times below. Choose one that works ({duration} min).</>
            : <><b>{proposerCompany}</b> proposed the times below. Picking one confirms the meeting ({duration} min).</>}
        </p>
        <div style={cardS}>
          {dates.length === 0 && (
            <p style={{ color: C.faint, fontSize: 13 }}>None of the proposed windows is long enough for this meeting. Reply to the email and we will sort it out.</p>
          )}
          {dates.map((d) => (
            <div key={d} style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 13, fontWeight: 800, marginBottom: 8, color: C.ink }}>{prettyDateHeader(d)}</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {byDate[d].map((t) => {
                  const s = `${d} ${t}`;
                  const on = choice === s;
                  return (
                    <button key={s} onClick={() => setChoice(s)} style={{
                      padding: "10px 14px", borderRadius: 8, cursor: "pointer",
                      border: `1.5px solid ${on ? C.spark : C.line}`,
                      background: on ? "#FFECEC" : "#fff", color: on ? C.spark : C.ink,
                      fontWeight: on ? 700 : 600, fontSize: 14,
                    }}>{t}</button>
                  );
                })}
              </div>
            </div>
          ))}
          <button disabled={!choice || busy} onClick={confirmChoice}
            style={{ ...btnS(choice ? C.green : "#D7D9DE"), cursor: choice ? "pointer" : "default" }}>
            {busy ? "Confirming…" : "Confirm this time"}
          </button>

          {isMentorConfirming ? (
            <button disabled={busy} onClick={() => declineToStuck("Mentor")}
              style={{ width: "100%", padding: "11px 18px", borderRadius: 10, marginTop: 8, cursor: "pointer",
                border: `1px solid ${C.line}`, background: "#fff", color: C.faint, fontSize: 13 }}>
              None of these work · ask the programme team to help
            </button>
          ) : (
            <button disabled={busy} onClick={() => { setWindows([]); setChoice(null); setRejecting(true); }}
              style={{ width: "100%", padding: "11px 18px", borderRadius: 10, marginTop: 8, cursor: "pointer",
                border: `1px solid ${C.line}`, background: "#fff", color: C.faint, fontSize: 13 }}>
              None of these work · let me propose times
            </button>
          )}
        </div>
      </div>
      <HelpTip topic={HELP_TOPICS_SP.confirm}/>
      </>
    );
  }

  const waitingFor =
    req.status === "Requested" ? `Once ${req.mentorCompany} picks their available times,`
    : proposedBy === "Mentor" ? `Once ${req.menteeCompany} confirms a time,`
    : `Once ${req.mentorCompany} confirms a time,`;
  return (
    <>
    <div style={wrapS}><div style={cardS}>
      <h2 style={{ marginTop: 0 }}>Nothing to do right now</h2>
      <p style={{ color: C.tx, fontSize: 14 }}>{waitingFor} you will get an email.</p>
    </div></div>
    <HelpTip topic={HELP_TOPICS_SP.waiting}/>
    </>
  );
}
