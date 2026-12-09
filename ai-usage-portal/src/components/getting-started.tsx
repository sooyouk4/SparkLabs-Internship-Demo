"use client";

import { useState } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";

const STEPS = [
  {
    title: "What are you building with AI?",
    body: 'If your code or agent needs to call an AI API directly, register it under "Projects". Tools you simply sign in to, such as Claude.ai or ChatGPT, need no registration at all.',
  },
  {
    title: "You will get an email once it is approved",
    body: 'Business Support approves the project and sets its monthly limit. You will be emailed, and can then copy your division\'s key from the "API Keys" menu.',
  },
  {
    title: "Do not wait if it is urgent",
    body: 'If you genuinely cannot wait for approval, anyone can get a key straight away with "Emergency issue" on the "API Keys" screen. You only need to give a reason.',
  },
];

/**
 * The three-step walkthrough.
 *
 * It used to open by itself on a first visit and write a flag to localStorage
 * so it would not come back. A dashboard's first job is to show its data, and a
 * popup over that data is something to dismiss before the work starts. It is
 * now a menu item: it opens when someone asks for it, and it opens every time.
 */
export default function GettingStarted() {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const isLast = step === STEPS.length - 1;

  function close() {
    setOpen(false);
    setStep(0);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="u-no-press w-full text-left px-3 py-[7px] rounded-lg text-[13px] font-medium text-[var(--text-muted)] hover:text-[var(--text-strong)] hover:bg-[var(--surface-muted)]"
      >
        Getting started
      </button>

      <Modal open={open} onClose={close} title="Getting started" widthClassName="w-[440px]">
        <div>
          <div className="u-meta text-[11px] text-[var(--text-faint)] mb-1">
            Step {step + 1} of {STEPS.length}
          </div>
          <h2 className="text-[15px]">{STEPS[step].title}</h2>
          <p className="text-[13px] text-[var(--text-muted)] mt-2 leading-relaxed">{STEPS[step].body}</p>
        </div>

        <div className="flex items-center gap-1.5" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full ${
                i === step ? "w-6 bg-[var(--accent)]" : "w-1.5 bg-[var(--border-strong)]"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={close}>
            Close
          </Button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <Button type="button" variant="secondary" size="sm" onClick={() => setStep((s) => s - 1)}>
                Back
              </Button>
            )}
            {isLast ? (
              <Link href="/guide" onClick={close}>
                <Button type="button" variant="primary" size="sm">
                  Open the guide
                </Button>
              </Link>
            ) : (
              <Button type="button" variant="primary" size="sm" onClick={() => setStep((s) => s + 1)}>
                Next
              </Button>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
