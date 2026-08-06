// ============================================================================
//  mailer.js — builds every notification the console sends, and "sends" it.
//
//  In the internal product `sendMail` posted to a serverless function that held
//  the transactional-email provider's key. In this demo nothing leaves the
//  browser: sendMail resolves immediately and the caller records the message in
//  the local outbox, so the Mail screen, the delivery-status badges and the
//  per-request mail history all still work end to end.
//
//  Every button in every template renders through the single `cta` in wrap(),
//  which is what keeps them visually identical across twenty templates.
//
//  Token substitution: {{menteeCompany}}, {{mentorCompany}}, {{mentorRep}},
//  {{menteeIntro}}, {{previousSlot}}. Empty values degrade to a shorter but
//  still grammatical sentence rather than leaving a dangling placeholder.
// ============================================================================

import { BRAND } from "./demo-data.js";

const SITE = typeof window !== "undefined" ? window.location.origin : "";

// Magic links: the token is the key. It opens exactly one request, with no login.
export const mentorLink = (token) => `${SITE}/schedule/${token}`;
export const menteeLink = (token) => `${SITE}/schedule/${token}`;
export const rescheduleLink = (token) => `${SITE}/schedule/${token}?reschedule=1`;

// ---- helpers that keep a sentence natural when a value is missing ----------
const mentorRep = (r) => (r.mentorCeo ? `${r.mentorCeo} of ${r.mentorCompany}` : r.mentorCompany);
const menteeIntro = (r) => (r.menteeOneliner ? `${r.menteeCompany} — ${r.menteeOneliner}` : r.menteeCompany);
const mentorSalutation = (r) => (r.mentorCeo ? `Hello ${r.mentorCeo},` : `Hello ${r.mentorCompany},`);
const menteeSalutation = (r) => (r.menteeAttendee ? `Hello ${r.menteeAttendee},` : `Hello ${r.menteeCompany},`);

const ACCENT = "#2E6BE6";

/** Shared HTML shell — header, body, one button, fallback link, footer. */
const wrap = (title, body, cta) => `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;color:#17181F">
  <div style="font-size:13px;font-weight:800;color:${ACCENT};letter-spacing:1px;margin-bottom:6px">${BRAND.toUpperCase()}</div>
  <h1 style="font-size:20px;margin:0 0 16px;line-height:1.4">${title}</h1>
  <div style="font-size:14px;line-height:1.75;color:#3A3D48">${body}</div>
  ${
    cta
      ? `<div style="margin:26px 0">
    <a href="${cta.url}" style="display:inline-block;background:${ACCENT};color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px">${cta.label}</a>
  </div>
  <div style="font-size:11px;color:#9AA0AA;word-break:break-all">If the button does not open, copy this address:<br>${cta.url}</div>`
      : ""
  }
  <hr style="border:none;border-top:1px solid #E6E7EB;margin:24px 0">
  <div style="font-size:11px;color:#9AA0AA">${BRAND} · This mailbox is not monitored.<br>
  Demo build — all names, companies and meetings in this message are fictional.</div>
</div>`;

/** Confirmed time + video link block, shared by the confirmation templates. */
const meetBlock = (r, slotLabel) => `
  <p style="font-size:17px;font-weight:700;color:#0F9D6B;margin:14px 0">${slotLabel}${
    r.durationMin ? ` <span style="font-size:13px;font-weight:600;color:#6B7280">(${r.durationMin} min)</span>` : ""
  }</p>
  ${
    r.meetLink
      ? `<div style="background:#F4F8FF;border:1px solid #C9DDF9;border-radius:10px;padding:14px 16px;margin:16px 0">
      <div style="font-size:12px;font-weight:700;color:${ACCENT};margin-bottom:6px">VIDEO CALL</div>
      <a href="${r.meetLink}" style="font-size:15px;font-weight:700;color:${ACCENT};text-decoration:none">${r.meetLink}</a>
      <div style="font-size:11.5px;color:#6B7280;margin-top:8px">Join at the link above at the scheduled time.</div>
    </div>`
      : ""
  }`;

// ============================================================================
//  Templates the program team can edit from the admin screen (subject + body
//  text only). Buttons and the schedule block are structural and stay fixed,
//  because the flow depends on them. {{tokens}} are substituted at send time.
// ============================================================================
export const EDITABLE_MAIL_TEMPLATES = [
  {
    key: "toMentor",
    label: "To mentor — meeting request (first contact)",
    tokens: ["menteeCompany", "menteeIntro"],
    subject: `[${BRAND}] Meeting request from {{menteeCompany}} — please pick your available times`,
    body: `We're setting up a conversation between two teams in the portfolio. These sessions work best as an open exchange of experience rather than a formal meeting.

Requesting team: {{menteeIntro}}

Use the button below to select a few times that work for you, and {{menteeCompany}} will confirm one of them.

Once the time is confirmed, both sides receive a calendar invitation with a video link.

Thank you.`,
  },
  {
    key: "toMentee",
    label: "To mentee — mentor proposed times",
    tokens: ["mentorCompany", "mentorRep"],
    subject: `[${BRAND}] Pick a meeting time with {{mentorCompany}}`,
    body: `{{mentorRep}} has shared their available times.

Use the button below to choose one. Selecting a time confirms the meeting immediately.

If none of them work, choose "Propose different times" on the same page and pick a few that do.

Once confirmed, both sides receive a calendar invitation with a video link.

Thank you.`,
  },
  {
    key: "toMentorFromMentee",
    label: "To mentor — mentee proposed new times",
    tokens: ["menteeCompany"],
    subject: `[${BRAND}] {{menteeCompany}} proposed new meeting times`,
    body: `{{menteeCompany}} could not make any of the times you offered and has proposed some alternatives.

Use the button below to pick one of their times. Selecting a time confirms the meeting immediately.

Thank you.`,
  },
  {
    key: "confirmedMentor",
    label: "Meeting confirmed — mentor",
    tokens: ["menteeCompany"],
    subject: `[${BRAND}] Meeting confirmed — {{mentorCompany}} × {{menteeCompany}}`,
    body: `Your meeting with {{menteeCompany}} is confirmed for the time below.

The invitation has been added to your calendar. The session will be recorded so notes can be shared afterwards.

If you need to move it, use the button below to request a change.

Thank you.`,
  },
  {
    key: "confirmedMentee",
    label: "Meeting confirmed — mentee",
    tokens: ["mentorRep"],
    subject: `[${BRAND}] Meeting confirmed — {{mentorCompany}} × {{menteeCompany}}`,
    body: `Your meeting with {{mentorRep}} is confirmed for the time below.

The invitation has been added to your calendar. The session will be recorded so notes can be shared afterwards.

If you need to move it, use the button below to request a change.

Thank you.`,
  },
  {
    key: "cancelledConfirmed",
    label: "Meeting cancelled (was confirmed)",
    tokens: [],
    subject: `[${BRAND}] Meeting cancelled — {{menteeCompany}} × {{mentorCompany}}`,
    body: `The calendar invitation has been cancelled as well. Apologies for the disruption.

Reply to this message if you have any questions.`,
  },
  {
    key: "cancelledUnconfirmed",
    label: "Meeting request cancelled (before confirmation)",
    tokens: ["menteeCompany"],
    subject: `[${BRAND}] Meeting request cancelled — {{menteeCompany}} × {{mentorCompany}}`,
    body: `The meeting request has been withdrawn before a time was confirmed, so there is nothing further to do.

Apologies for the back and forth, and thank you for considering it.`,
  },
  {
    key: "mentorReminder",
    label: "To mentor — request reminder (after 3 days)",
    tokens: ["menteeCompany", "menteeIntro"],
    subject: `[${BRAND}] Reminder: {{menteeCompany}} is waiting on your availability`,
    body: `A few days ago we asked whether you could meet {{menteeIntro}}.

If you have a moment, the button below takes you straight to the time picker. It takes about a minute.

If the timing does not work at all, replying to say so is genuinely helpful — we will let the team know.`,
  },
  {
    key: "menteeReminder",
    label: "To mentee — time selection reminder (after 3 days)",
    tokens: ["mentorCompany", "mentorRep"],
    subject: `[${BRAND}] Reminder: pick a time with {{mentorCompany}}`,
    body: `{{mentorRep}} shared availability a few days ago and is waiting on your choice.

Use the button below to confirm one of the proposed times, or propose different ones.`,
  },
  {
    key: "menteeRescheduleReminder",
    label: "To mentee — rescheduled time reminder (after 3 days)",
    tokens: ["mentorRep", "previousSlot"],
    subject: `[${BRAND}] Reminder: confirm the new time with {{mentorCompany}}`,
    body: `The meeting originally set for {{previousSlot}} was moved, and {{mentorRep}} has offered new times.

Use the button below to confirm one of them.`,
  },
  {
    key: "mentorFromMenteeReminder",
    label: "To mentor — mentee's proposed time reminder (after 3 days)",
    tokens: ["menteeCompany"],
    subject: `[${BRAND}] Reminder: {{menteeCompany}} proposed times for you`,
    body: `{{menteeCompany}} proposed some alternative times a few days ago.

Use the button below to pick one, or reply if none of them work.`,
  },
  {
    key: "menteeReschedule",
    label: "To mentee — mentor requested a reschedule",
    tokens: ["mentorRep", "previousSlot"],
    subject: `[${BRAND}] {{mentorCompany}} needs to move the meeting`,
    body: `{{mentorRep}} can no longer make {{previousSlot}} and has offered new times.

Use the button below to choose one. If none of them work, propose your own on the same page.`,
  },
  {
    key: "confirmedRescheduledMentor",
    label: "Rescheduled meeting confirmed — mentor",
    tokens: ["menteeCompany", "previousSlot"],
    subject: `[${BRAND}] New time confirmed — {{mentorCompany}} × {{menteeCompany}}`,
    body: `The meeting with {{menteeCompany}} has moved from {{previousSlot}} to the time below.

Your calendar invitation has been updated.`,
  },
  {
    key: "confirmedRescheduledMentee",
    label: "Rescheduled meeting confirmed — mentee",
    tokens: ["mentorRep", "previousSlot"],
    subject: `[${BRAND}] New time confirmed — {{mentorCompany}} × {{menteeCompany}}`,
    body: `The meeting with {{mentorRep}} has moved from {{previousSlot}} to the time below.

Your calendar invitation has been updated.`,
  },
  {
    key: "rescheduleToMentor",
    label: "To mentor — reschedule requested by the program team",
    tokens: ["menteeCompany", "previousSlot"],
    subject: `[${BRAND}] Please pick a new time with {{menteeCompany}}`,
    body: `The meeting set for {{previousSlot}} needs to be moved.

Use the button below to select a few new times, and {{menteeCompany}} will confirm one.

Apologies for the change.`,
  },
  {
    key: "rescheduleToMentee",
    label: "To mentee — reschedule notice from the program team",
    tokens: ["mentorRep", "previousSlot"],
    subject: `[${BRAND}] The meeting with {{mentorCompany}} is being rescheduled`,
    body: `The meeting set for {{previousSlot}} needs to be moved.

We have asked {{mentorRep}} for new times and will write again as soon as they come back. Nothing is needed from you right now.

Apologies for the change.`,
  },
  {
    key: "stuckToMentor",
    label: "To mentor — coordination handed to the program team",
    tokens: ["menteeCompany"],
    subject: `[${BRAND}] We'll take over scheduling with {{menteeCompany}}`,
    body: `None of the times either side offered lined up, so we are stepping in to find one directly.

Nothing is needed from you right now — we will come back with a proposal.

Thank you for your patience.`,
  },
  {
    key: "stuckToMentee",
    label: "To mentee — coordination in progress",
    tokens: ["mentorRep"],
    subject: `[${BRAND}] We're arranging a time with {{mentorCompany}} directly`,
    body: `The times proposed so far have not lined up with {{mentorRep}}'s availability, so we are coordinating directly.

Nothing is needed from you right now — we will come back with a proposal.

Thank you for your patience.`,
  },
  {
    key: "menteeRepropose",
    label: "To mentee — propose your own times",
    tokens: ["mentorCompany", "mentorRep", "menteeCompany"],
    subject: `[${BRAND}] Please propose times for {{mentorCompany}}`,
    body: `None of {{mentorRep}}'s proposed times worked for you.

Use the button below to select a few times that do, and we will pass them along.`,
  },
  {
    key: "declinedToMentor",
    label: "To mentor — mentee asked for different times",
    tokens: ["menteeCompany"],
    subject: `[${BRAND}] {{menteeCompany}} asked for different times`,
    body: `{{menteeCompany}} could not make any of the times you offered.

Use the button below to select a few alternatives.`,
  },
];

// ---------------------------------------------------------------------------
//  Overrides edited in the admin screen, loaded once at startup by App.jsx.
// ---------------------------------------------------------------------------
const templateOverrides = {};
export function setMailTemplateOverrides(map) {
  Object.keys(templateOverrides).forEach((k) => delete templateOverrides[k]);
  Object.assign(templateOverrides, map || {});
}

const fillTokens = (text, ctx) => String(text || "").replace(/\{\{(.+?)\}\}/g, (_, k) => ctx[k.trim()] ?? "");

// Blank lines separate paragraphs, so the editable body reads as plain text to
// whoever is editing it while still rendering as proper HTML.
const textToParagraphs = (text) =>
  String(text || "")
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p>${p.trim().replace(/</g, "&lt;").replace(/\n/g, "<br>")}</p>`)
    .join("\n");

function renderEditable(key, ctx) {
  const meta = EDITABLE_MAIL_TEMPLATES.find((t) => t.key === key);
  const ov = templateOverrides[key];
  const subject = fillTokens(ov?.subject || meta.subject, ctx);
  const bodyHtml = textToParagraphs(fillTokens(ov?.body || meta.body, ctx));
  return { subject, bodyHtml };
}

/** Context every template gets, so any token resolves in any template. */
const ctxOf = (r) => ({
  menteeCompany: r.menteeCompany || "",
  mentorCompany: r.mentorCompany || "",
  mentorRep: mentorRep(r),
  menteeIntro: menteeIntro(r),
  previousSlot: r.prevSlot || "the original time",
});

/* ============================ mentor-facing ============================ */

export const tplToMentor = (r) => {
  const { subject, bodyHtml } = renderEditable("toMentor", ctxOf(r));
  return { subject, html: wrap(mentorSalutation(r), bodyHtml, { url: mentorLink(r.mentorToken), label: "Pick your available times →" }) };
};

export const tplToMentorReminder = (r) => {
  const { subject, bodyHtml } = renderEditable("mentorReminder", ctxOf(r));
  return { subject, html: wrap(mentorSalutation(r), bodyHtml, { url: mentorLink(r.mentorToken), label: "Pick your available times →" }) };
};

export const tplToMentorFromMentee = (r) => {
  const { subject, bodyHtml } = renderEditable("toMentorFromMentee", ctxOf(r));
  return { subject, html: wrap(mentorSalutation(r), bodyHtml, { url: mentorLink(r.mentorToken), label: "Choose a meeting time →" }) };
};

export const tplToMentorFromMenteeReminder = (r) => {
  const { subject, bodyHtml } = renderEditable("mentorFromMenteeReminder", ctxOf(r));
  return { subject, html: wrap(mentorSalutation(r), bodyHtml, { url: mentorLink(r.mentorToken), label: "Choose a meeting time →" }) };
};

export const tplStuckToMentor = (r) => {
  const { subject, bodyHtml } = renderEditable("stuckToMentor", ctxOf(r));
  return { subject, html: wrap(mentorSalutation(r), bodyHtml, null) };
};

export const tplDeclined = (r) => {
  const { subject, bodyHtml } = renderEditable("declinedToMentor", ctxOf(r));
  return { subject, html: wrap("Please propose different times", bodyHtml, { url: mentorLink(r.mentorToken), label: "Pick your available times →" }) };
};

/* ============================ mentee-facing ============================ */

export const tplToMentee = (r) => {
  // A request that already had a confirmed slot is a reschedule and gets the
  // reschedule wording — otherwise the mentee sees a plain "pick a time" note
  // with no acknowledgement that a time had already been agreed.
  if (r.prevSlot) {
    const { subject, bodyHtml } = renderEditable("menteeReschedule", ctxOf(r));
    return { subject, html: wrap(menteeSalutation(r), bodyHtml, { url: menteeLink(r.menteeToken), label: "Choose a new time →" }) };
  }
  const { subject, bodyHtml } = renderEditable("toMentee", ctxOf(r));
  return { subject, html: wrap(menteeSalutation(r), bodyHtml, { url: menteeLink(r.menteeToken), label: "Choose a meeting time →" }) };
};

export const tplToMenteeReminder = (r) => {
  const key = r.prevSlot ? "menteeRescheduleReminder" : "menteeReminder";
  const { subject, bodyHtml } = renderEditable(key, ctxOf(r));
  return { subject, html: wrap(menteeSalutation(r), bodyHtml, { url: menteeLink(r.menteeToken), label: "Choose a meeting time →" }) };
};

export const tplStuckToMentee = (r) => {
  const { subject, bodyHtml } = renderEditable("stuckToMentee", ctxOf(r));
  return { subject, html: wrap(menteeSalutation(r), bodyHtml, null) };
};

export const tplToMenteeRepropose = (r) => {
  const { subject, bodyHtml } = renderEditable("menteeRepropose", ctxOf(r));
  return { subject, html: wrap(menteeSalutation(r), bodyHtml, { url: menteeLink(r.menteeToken), label: "Propose your times →" }) };
};

/* ============================ both sides ============================ */

export const tplConfirmed = (r, who) => {
  const isMentor = who === "Mentor";
  const token = isMentor ? r.mentorToken : r.menteeToken;

  if (r.prevSlot) {
    const { subject, bodyHtml } = renderEditable(isMentor ? "confirmedRescheduledMentor" : "confirmedRescheduledMentee", ctxOf(r));
    return {
      subject,
      html: wrap(isMentor ? mentorSalutation(r) : menteeSalutation(r), `${bodyHtml}${meetBlock(r, r.finalSlot)}`, {
        url: rescheduleLink(token),
        label: "View the new time →",
      }),
    };
  }

  const { subject, bodyHtml } = renderEditable(isMentor ? "confirmedMentor" : "confirmedMentee", ctxOf(r));
  return {
    subject,
    html: wrap(
      isMentor ? mentorSalutation(r) : menteeSalutation(r),
      `<p style="font-weight:700;margin:6px 0">${r.mentorCompany} × ${r.menteeCompany}</p>
       ${meetBlock(r, r.finalSlot)}
       ${bodyHtml}`,
      { url: rescheduleLink(token), label: "View the meeting →" }
    ),
  };
};

export const tplRescheduleToMentor = (r, who) => {
  if (who === "Mentor") {
    const { subject, bodyHtml } = renderEditable("rescheduleToMentor", ctxOf(r));
    return { subject, html: wrap(mentorSalutation(r), bodyHtml, { url: mentorLink(r.mentorToken), label: "Pick your available times →" }) };
  }
  const { subject, bodyHtml } = renderEditable("rescheduleToMentee", ctxOf(r));
  return { subject, html: wrap(menteeSalutation(r), bodyHtml, null) };
};

export const tplCancelled = (r) => {
  const key = r.finalSlot ? "cancelledConfirmed" : "cancelledUnconfirmed";
  const { subject, bodyHtml } = renderEditable(key, ctxOf(r));
  const title = r.finalSlot ? "The meeting has been cancelled" : "The meeting request has been withdrawn";
  return { subject, html: wrap(title, bodyHtml, null) };
};

/* ============================ program-team notices ============================ */
//  Internal status notices rather than participant-facing mail, so these are not
//  editable from the admin screen — they carry state, not tone.

export const tplRelacjaRequested = (r) => ({
  subject: `[${BRAND}] Request sent — ${r.menteeCompany} → ${r.mentorCompany}`,
  html: wrap(
    "The mentor has been asked",
    `<p>A meeting request from <b>${r.menteeCompany}</b> has gone out to <b>${r.mentorCompany}</b>.</p>
     <p>Waiting on the mentor to propose times.</p>`,
    null
  ),
});

export const tplRelacjaCancelled = (r) => ({
  subject: `[${BRAND}] Cancelled — ${r.menteeCompany} × ${r.mentorCompany}`,
  html: wrap(
    "A meeting was cancelled",
    `<p><b>${r.menteeCompany}</b> × <b>${r.mentorCompany}</b></p>
     <p>${
       r.finalSlot
         ? `The confirmed time (<b>${r.finalSlot}</b>) was cancelled and both sides have been notified.`
         : "The request was withdrawn before a time was confirmed."
     }</p>`,
    null
  ),
});

export const tplRelacjaRescheduled = (r, byWho) => ({
  subject: `[${BRAND}] Rescheduled — ${r.menteeCompany} × ${r.mentorCompany}`,
  html: wrap(
    "A confirmed meeting was moved",
    `<p><b>${r.menteeCompany}</b> × <b>${r.mentorCompany}</b></p>
     <p>Previous time: <b>${r.prevSlot || "-"}</b><br>Requested by: <b>${byWho}</b></p>
     <p>A fresh request for times has gone out and the calendar entry was removed. The request is back to <b>Requested</b>.</p>`,
    null
  ),
});

export const tplRelacjaStuck = (r) => ({
  subject: `[${BRAND}] Needs coordination — ${r.mentorCompany} × ${r.menteeCompany}`,
  html: wrap(
    "Scheduling needs a hand",
    `<p>Neither side could make the other's proposed times, so this one needs manual coordination.</p>
     <p>Mentor: ${r.mentorCeo ? `${r.mentorCeo} · ` : ""}${r.mentorCompany}</p>
     <p>Mentee: ${r.menteeCompany}</p>
     <p>Times already ruled out: ${r.blockedSlots && r.blockedSlots.length ? r.blockedSlots.join(", ") : "see the console"}</p>`,
    { url: `${SITE}/`, label: "Open in the console →" }
  ),
});

export const tplStuck = (r, byWho) => ({
  subject: `[${BRAND}] Scheduling stuck — ${r.menteeCompany} × ${r.mentorCompany}`,
  html: wrap(
    "Scheduling needs a hand",
    `<p><b>${r.menteeCompany}</b> × <b>${r.mentorCompany}</b></p>
     <p>The two sides could not find a common time. <b>${byWho}</b> was the last to report no availability.</p>
     <p>Please contact both teams directly. The request now shows as <b>Stuck</b> in the console.</p>`,
    null
  ),
});

// ============================================================================
//  Sending.
//
//  The original posted to a serverless function that held the email provider's
//  API key. The demo does not send anything: this resolves immediately and the
//  caller writes the message to the local outbox, which is what the Mail screen
//  reads. Keeping the async signature means no call site had to change.
// ============================================================================
export async function sendMail({ to, subject }) {
  console.info("[mail] simulated send (demo build — nothing leaves the browser):", { to, subject });
  return { ok: true, simulated: true, sentTo: to };
}
