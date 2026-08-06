"use server";

import { revalidatePath } from "next/cache";
import { resetDemoDatabase } from "@/lib/demo-data/store";

// Replaces sign-out in the demo build. Everything the visitor changed while
// browsing — approvals, issued keys, settings, uploads — is discarded and the
// original fixtures are rebuilt.
export async function resetDemo() {
  resetDemoDatabase();
  revalidatePath("/", "layout");
}
