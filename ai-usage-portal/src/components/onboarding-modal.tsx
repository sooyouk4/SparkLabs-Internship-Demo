"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import Button from "@/components/ui/Button";

const STORAGE_KEY = "portal_onboarding_seen_v1";

const STEPS = [
  {
    title: "1. What are you building with AI?",
    body: 'If your code or agent needs to call an AI API directly, register it under "Projects". Tools you simply sign in to, such as Claude.ai or ChatGPT, need no registration at all.',
  },
  {
    title: "2. You will get an email once it is approved",
    body: 'Business Support approves the project and sets its monthly limit. You will be emailed, and can then copy your division\'s key from the "API Keys" menu.',
  },
  {
    title: "3. Do not wait if it is urgent",
    body: 'If you genuinely cannot wait for approval, anyone can get a key straight away with "Emergency issue" on the "API Keys" screen. You only need to give a reason.',
  },
];

// Whether the visitor has already seen the walkthrough lives in localStorage,
// which is an external store rather than React state. Subscribing to it keeps
// the server render empty and lets the client fill it in on hydration.
function subscribeToSeenFlag(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function hasSeenOnboarding() {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return true;
  }
}

// The server cannot know, so it renders as though the walkthrough is done.
function hasSeenOnboardingOnServer() {
  return true;
}

export default function OnboardingModal() {
  const seen = useSyncExternalStore(subscribeToSeenFlag, hasSeenOnboarding, hasSeenOnboardingOnServer);
  const [dismissed, setDismissed] = useState(false);
  const [step, setStep] = useState(0);

  const open = !seen && !dismissed;

  function close() {
    setDismissed(true);
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
    }
  }

  if (!open) return null;

  const isLast = step === STEPS.length - 1;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-zinc-900 border border-[var(--border)] shadow-xl p-6 flex flex-col gap-4">
        <div>
          <div className="text-xs text-[var(--text-faint)] mb-1">
            AI Usage Portal · {step + 1}/{STEPS.length}
          </div>
          <h2 className="text-base font-semibold">{STEPS[step].title}</h2>
          <p className="text-sm text-[var(--text-muted)] mt-2 leading-relaxed">{STEPS[step].body}</p>
        </div>

        <div className="flex items-center gap-1.5">
          {STEPS.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${
                i === step ? "w-6 bg-[var(--accent)]" : "w-1.5 bg-black/10 dark:bg-white/15"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between">
          <Button type="button" variant="ghost" size="sm" onClick={close}>
            Skip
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
      </div>
    </div>
  );
}
