export function maskSecretForDisplay(service: string, value: string): string {
  const trimmed = value.trim();

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed?.type === "service_account") {
        return `{service account JSON · ${parsed.client_email ?? "no email"}}`;
      }
      return "{JSON registered}";
    } catch {
    }
  }

  const prefix =
    service === "Anthropic"
      ? "sk-ant-"
      : service === "OpenAI"
        ? "sk-"
        : service === "Gemini"
          ? "AIza"
          : "re_";
  return `${prefix}${"•".repeat(12)}${trimmed.slice(-4)}`;
}
