import { redirect } from "next/navigation";

export default function SubscriptionUsageRedirect() {
  redirect("/usage/claude");
}
