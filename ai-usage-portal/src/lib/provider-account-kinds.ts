export const PROVIDER_ACCOUNT_KINDS = [
  { value: "admin_cost", label: "Cost-reporting admin key (dashboard spend totals)" },
  { value: "chat", label: "Key for the AI assistant" },
  { value: "usage_key", label: "Account-wide usage lookup key" },
  { value: "provisioning", label: "Provisioning key for issuing division proxy keys" },
  { value: "llm", label: "Key for writing the monthly report" },
] as const;

export const KIND_LABELS: Record<string, string> = Object.fromEntries(
  PROVIDER_ACCOUNT_KINDS.map((k) => [k.value, k.label])
);
