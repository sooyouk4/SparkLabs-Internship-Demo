"use client";

import { useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import { toast } from "@/components/toast-region";

export default function CopyButton({
  value,
  /** Names what was copied, for the announcement — e.g. "Project ID". */
  label,
}: {
  value: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    setCopied(true);
    // The button's own label change is a visual cue only; the announcement
    // goes through the live region, which is what a screen reader hears.
    toast(label ? `${label} copied` : "Copied");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1500);
  }

  return (
    <Button type="button" variant="secondary" size="sm" onClick={handleCopy}>
      {/* "Copied" is wider than "Copy", so the button would grow and nudge
          whatever sits beside it. Both labels occupy the same cell and the
          inactive one is hidden, which fixes the width at the wider word. */}
      <span className="grid place-items-center">
        <span className="col-start-1 row-start-1 invisible" aria-hidden="true">
          Copied
        </span>
        <span className="col-start-1 row-start-1">{copied ? "Copied" : "Copy"}</span>
      </span>
    </Button>
  );
}
