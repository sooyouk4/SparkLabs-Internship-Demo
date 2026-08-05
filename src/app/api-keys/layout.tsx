import { ReactNode } from "react";
import HelpTip from "@/components/help-tip";
import PageHeader from "@/components/ui/PageHeader";

export const dynamic = "force-dynamic";

export default function ApiKeysLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          <>
            API Keys
            <HelpTip text="Choosing a division in the sidebar opens its list of project keys and the issuing screen." />
          </>
        }
        subtitle="Choose a division in the sidebar to view its project keys or issue a new one."
      />
      {children}
    </div>
  );
}
