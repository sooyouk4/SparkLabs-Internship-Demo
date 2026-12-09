"use client";

import { useState, useTransition } from "react";
import { generateReportNow } from "@/app/reports/actions";
import Button from "@/components/ui/Button";

export default function ReportGenerateButton() {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-2 items-start">
      <Button
        type="button"
        variant="primary"
        disabled={isPending}
        onClick={() =>
          startTransition(async () => {
            setError(null);
            const result = await generateReportNow();
            if (!result.ok) setError(result.error);
          })
        }
      >
        {isPending ? "Generating… (up to 30 seconds)" : "Generate report now"}
      </Button>
      {error && <p className="text-sm text-[var(--alarm)]">{error}</p>}
    </div>
  );
}
