export type UsageValueFormat = "usd" | "krw" | "requests" | "tokens";

export function formatUsageValue(n: number, format: UsageValueFormat) {
  if (format === "krw") return `₩${Math.round(n).toLocaleString("en-US")}`;
  if (format === "requests") return `${n.toLocaleString("en-US")} requests`;
  if (format === "tokens") return `${n.toLocaleString("en-US")} tokens`;
  return `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatUsageValueParts(n: number, format: UsageValueFormat): { number: string; unit: string } {
  if (format === "krw") return { number: `₩${Math.round(n).toLocaleString("en-US")}`, unit: "" };
  if (format === "requests") return { number: n.toLocaleString("en-US"), unit: "" };
  if (format === "tokens") return { number: n.toLocaleString("en-US"), unit: "Tokens" };
  return { number: `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, unit: "" };
}
