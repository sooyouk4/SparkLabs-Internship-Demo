// Column templates for the in-memory demo database.
//
// Every row is normalised against these defaults so that filters such as
// `.eq("is_emergency", false)` behave the same way they would against a real
// table, where a column always exists even when it has never been written.

// Rows are dynamically shaped, exactly as they were when they came back from the
// database client. Callers narrow the fields they use at the point of use.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type Row = Record<string, any>;

export const TABLE_DEFAULTS: Record<string, Row> = {
  teams: {
    id: null,
    name: "",
    blocked: false,
    reason_requested_at: null,
  },
  projects: {
    id: null,
    name: "",
    team_id: null,
    owner_name: "",
    owner_email: "",
    description: "",
    approval_status: "pending",
    estimated_savings_krw: null,
    impact_note: null,
    ai_advisory_note: null,
    requested_limit_usd: null,
    requested_anthropic_limit_usd: null,
    requested_openai_limit_usd: null,
    wants_openrouter: false,
    wants_anthropic: false,
    wants_openai: false,
    wants_gemini: false,
    wants_resend: false,
    url: null,
    links: [],
    created_by: null,
    created_at: null,
    approved_by: null,
    approved_at: null,
  },
  api_keys: {
    id: null,
    service: "OpenRouter",
    label: "",
    masked_key: "",
    full_key: null,
    team_id: null,
    project_id: null,
    provider_hash: null,
    limit_usd: null,
    scope: null,
    status: "active",
    is_emergency: false,
    emergency_confirmed: false,
    emergency_confirmed_by: null,
    emergency_confirmed_at: null,
    emergency_reason: null,
    emergency_requested_at: null,
    created_by: null,
    created_on: null,
    created_at: null,
  },
  usage_logs: {
    id: null,
    provider: "",
    model: "ALL",
    tokens_in: null,
    tokens_out: null,
    cost_usd: null,
    occurred_at: null,
    via: null,
    team_id: null,
  },
  portal_settings: {
    key: "",
    value: "",
    updated_by: null,
    updated_at: null,
  },
  subscriptions: {
    id: null,
    name: "",
    category: "Other",
    team_id: null,
    monthly_cost_krw: 0,
    owner_name: null,
  },
  provider_accounts: {
    id: null,
    provider: "",
    kind: "",
    label: "",
    secret_value: "",
    active: true,
    created_by: null,
    created_at: null,
  },
  key_copy_log: {
    id: null,
    api_key_id: null,
    project_id: null,
    copied_by: "",
    purpose: "",
    copied_at: null,
  },
  topup_requests: {
    id: null,
    requester_name: "",
    team_id: null,
    project_id: null,
    reason: "",
    requested_amount: null,
    requested_at: null,
    status: "pending",
  },
  team_leads: {
    id: null,
    team_id: null,
    email: "",
    added_by: null,
  },
  reports: {
    id: null,
    period_label: "",
    content: "",
    anomalies: [],
    generated_by: "",
    created_at: null,
  },
  subscription_usage_log: {
    id: null,
    subscription_id: null,
    project_id: null,
    used_by: "",
    purpose: "",
    used_at: null,
  },
  login_log: {
    id: null,
    email: "",
    logged_in_at: null,
  },
  reconciliations: {
    id: null,
    period_label: "",
    tracked_total_krw: 0,
    actual_total_krw: 0,
    diff_krw: 0,
    note: null,
    confirmed_by: "",
    created_at: null,
  },
  project_name_changes: {
    id: null,
    project_id: null,
    old_name: "",
    new_name: "",
    reason: "",
    changed_by: "",
    changed_at: null,
  },
  payments: {
    id: null,
    team_id: null,
    amount_krw: 0,
    service_name: "",
    billed_month: "",
  },
  exchange_rates: {
    rate_date: "",
    usd_krw: 0,
    source: "manual",
    fetched_at: null,
  },
  free_credits: {
    id: null,
    provider: "",
    amount_usd: 0,
    granted_on: null,
    expires_on: null,
    note: null,
  },
  agents: {
    id: null,
    name: "",
    team_id: null,
    project_id: null,
  },
};

// Tables keyed by something other than a generated `id` column.
export const PRIMARY_KEY: Record<string, string> = {
  portal_settings: "key",
  exchange_rates: "rate_date",
};

export function normaliseRow(table: string, row: Row): Row {
  const defaults = TABLE_DEFAULTS[table];
  return defaults ? { ...defaults, ...row } : { ...row };
}
