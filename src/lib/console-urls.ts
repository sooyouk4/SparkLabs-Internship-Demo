export type ConsoleService = "Anthropic" | "OpenAI" | "Resend" | "Gemini";

export const CONSOLE_KEYS_URL: Record<ConsoleService, string> = {
  Anthropic: "https://console.anthropic.com/settings/keys",
  OpenAI: "https://platform.openai.com/api-keys",
  Resend: "https://resend.com/api-keys",
  Gemini: "https://aistudio.google.com/apikey",
};

export const CONSOLE_SCOPES_URL: Record<ConsoleService, string> = {
  Anthropic: "https://console.anthropic.com/settings/workspaces",
  OpenAI: "https://platform.openai.com/settings/organization/projects",
  Resend: "https://resend.com/api-keys",
  Gemini: "https://aistudio.google.com/apikey",
};

export const GCP_BILLING_URL = "https://console.cloud.google.com/billing/linkedaccount";

export function scopeLabel(service: ConsoleService): string | null {
  if (service === "Anthropic") return "Workspace";
  if (service === "OpenAI") return "Project";
  if (service === "Gemini") return "GCP project";
  return null;
}
