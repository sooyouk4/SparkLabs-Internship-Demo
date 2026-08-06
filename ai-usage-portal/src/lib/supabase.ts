// Local, in-memory stand-in for the database client.
//
// The screens in this portal were written against a PostgREST-style query
// builder, so this module keeps exactly that shape — `.from(...).select(...)`
// with the same filters, ordering, embedded relations and `{ data, error }`
// result envelope. Keeping the interface identical means every page, server
// action and aggregation module works unchanged while reading from local
// fixtures instead of a network service.
//
// No credentials, no configuration and no outbound requests are involved.

/* eslint-disable @typescript-eslint/no-explicit-any */
import { getTable, setTable, nextId } from "@/lib/demo-data/store";
import { normaliseRow, PRIMARY_KEY, type Row } from "@/lib/demo-data/schema";

type QueryError = { message: string; code?: string };
type Result<T> = { data: T; error: QueryError | null };

// The rows themselves stay loosely typed, matching how the untyped database
// client behaved: every screen narrows the columns it reads at the point of use.

type Comparator = (row: Row) => boolean;

type Mode = "select" | "insert" | "update" | "upsert" | "delete";

function compareValues(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1; // nulls sort last
  if (b === null || b === undefined) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
}

function likeToRegExp(pattern: string, caseInsensitive: boolean): RegExp {
  const escaped = pattern
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/%/g, ".*")
    .replace(/_/g, ".");
  return new RegExp(`^${escaped}$`, caseInsensitive ? "i" : "");
}

// The projection string may contain embedded relations written as
// `alias:foreign_key(columns)` — for example `teams:team_id(name)`.
type Projection =
  | { kind: "all" }
  | { kind: "columns"; columns: string[]; embeds: { alias: string; foreignKey: string; columns: string[] }[] };

function splitTopLevel(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of input) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      if (current.trim()) parts.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

function parseProjection(select?: string): Projection {
  if (!select || select.trim() === "*") return { kind: "all" };
  const columns: string[] = [];
  const embeds: { alias: string; foreignKey: string; columns: string[] }[] = [];
  for (const part of splitTopLevel(select)) {
    const aliased = part.match(/^([a-z0-9_]+)\s*:\s*([a-z0-9_]+)\s*\((.*)\)$/i);
    if (aliased) {
      embeds.push({ alias: aliased[1], foreignKey: aliased[2], columns: splitTopLevel(aliased[3]) });
      continue;
    }
    const plain = part.match(/^([a-z0-9_]+)\s*\((.*)\)$/i);
    if (plain) {
      embeds.push({
        alias: plain[1],
        foreignKey: `${plain[1].replace(/s$/, "")}_id`,
        columns: splitTopLevel(plain[2]),
      });
      continue;
    }
    columns.push(part);
  }
  return { kind: "columns", columns, embeds };
}

// The alias in every embedded relation this portal uses is also the name of the
// table the foreign key points at, so it doubles as the lookup target.
function resolveEmbed(alias: string, foreignKey: string, columns: string[], row: Row): Row | null {
  const value = row[foreignKey];
  if (value === null || value === undefined) return null;
  const match = getTable(alias).find((candidate) => candidate.id === value);
  if (!match) return null;
  if (columns.length === 1 && columns[0] === "*") return { ...match };
  const out: Row = {};
  for (const column of columns) out[column] = match[column];
  return out;
}

function project(rows: Row[], projection: Projection): Row[] {
  if (projection.kind === "all") return rows.map((row) => ({ ...row }));
  return rows.map((row) => {
    const out: Row = {};
    for (const column of projection.columns) {
      if (column === "*") Object.assign(out, row);
      else out[column] = row[column];
    }
    for (const embed of projection.embeds) {
      out[embed.alias] = resolveEmbed(embed.alias, embed.foreignKey, embed.columns, row);
    }
    return out;
  });
}

// One term of an `.or(...)` filter, e.g. `expires_on.gte.2026-08-05`.
function parseOrTerm(term: string): Comparator {
  const [column, operator, ...rest] = term.split(".");
  const value = rest.join(".").replace(/^"(.*)"$/, "$1");
  switch (operator) {
    case "is":
      return (row) => (value === "null" ? row[column] === null || row[column] === undefined : row[column] === value);
    case "eq":
      return (row) => String(row[column]) === value;
    case "gte":
      return (row) => row[column] !== null && String(row[column]) >= value;
    case "lte":
      return (row) => row[column] !== null && String(row[column]) <= value;
    case "gt":
      return (row) => row[column] !== null && String(row[column]) > value;
    case "lt":
      return (row) => row[column] !== null && String(row[column]) < value;
    case "like":
      return (row) => typeof row[column] === "string" && likeToRegExp(value, false).test(row[column] as string);
    case "ilike":
      return (row) => typeof row[column] === "string" && likeToRegExp(value, true).test(row[column] as string);
    default:
      return () => false;
  }
}

class QueryBuilder<T = any[]> implements PromiseLike<Result<T>> {
  private filters: Comparator[] = [];
  private orderings: { column: string; ascending: boolean }[] = [];
  private limitCount: number | null = null;
  private projection: Projection = { kind: "all" };
  private selected = false;
  private singleMode: "none" | "single" | "maybe" = "none";
  private mode: Mode = "select";
  private payload: Row[] = [];
  private conflictColumn: string | null = null;

  constructor(private readonly table: string) {}

  // ----------------------------------------------------------------- verbs

  select(columns?: string): this {
    this.projection = parseProjection(columns);
    this.selected = true;
    return this;
  }

  insert(values: Row | Row[]): this {
    this.mode = "insert";
    this.payload = Array.isArray(values) ? values : [values];
    return this;
  }

  update(values: Row): this {
    this.mode = "update";
    this.payload = [values];
    return this;
  }

  upsert(values: Row | Row[], options?: { onConflict?: string }): this {
    this.mode = "upsert";
    this.payload = Array.isArray(values) ? values : [values];
    this.conflictColumn = options?.onConflict ?? PRIMARY_KEY[this.table] ?? "id";
    return this;
  }

  delete(): this {
    this.mode = "delete";
    return this;
  }

  // --------------------------------------------------------------- filters

  eq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] === value);
    return this;
  }
  neq(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== value);
    return this;
  }
  gt(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== null && compareValues(row[column], value) > 0);
    return this;
  }
  gte(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== null && compareValues(row[column], value) >= 0);
    return this;
  }
  lt(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== null && compareValues(row[column], value) < 0);
    return this;
  }
  lte(column: string, value: unknown): this {
    this.filters.push((row) => row[column] !== null && compareValues(row[column], value) <= 0);
    return this;
  }
  in(column: string, values: unknown[]): this {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }
  is(column: string, value: unknown): this {
    this.filters.push((row) =>
      value === null ? row[column] === null || row[column] === undefined : row[column] === value
    );
    return this;
  }
  not(column: string, operator: string, value: unknown): this {
    this.filters.push((row) => {
      if (operator === "is") {
        return value === null ? row[column] !== null && row[column] !== undefined : row[column] !== value;
      }
      if (operator === "eq") return row[column] !== value;
      if (operator === "in") return !(value as unknown[]).includes(row[column]);
      return true;
    });
    return this;
  }
  like(column: string, pattern: string): this {
    const regex = likeToRegExp(pattern, false);
    this.filters.push((row) => typeof row[column] === "string" && regex.test(row[column] as string));
    return this;
  }
  ilike(column: string, pattern: string): this {
    const regex = likeToRegExp(pattern, true);
    this.filters.push((row) => typeof row[column] === "string" && regex.test(row[column] as string));
    return this;
  }
  or(expression: string): this {
    const terms = splitTopLevel(expression).map(parseOrTerm);
    this.filters.push((row) => terms.some((term) => term(row)));
    return this;
  }
  match(criteria: Row): this {
    for (const [column, value] of Object.entries(criteria)) this.eq(column, value);
    return this;
  }

  // ------------------------------------------------------------- modifiers

  order(column: string, options?: { ascending?: boolean }): this {
    this.orderings.push({ column, ascending: options?.ascending !== false });
    return this;
  }
  limit(count: number): this {
    this.limitCount = count;
    return this;
  }
  single(): QueryBuilder<any> {
    this.singleMode = "single";
    return this as unknown as QueryBuilder<any>;
  }
  maybeSingle(): QueryBuilder<any> {
    this.singleMode = "maybe";
    return this as unknown as QueryBuilder<any>;
  }

  // ------------------------------------------------------------- execution

  private matching(rows: Row[]): Row[] {
    return rows.filter((row) => this.filters.every((filter) => filter(row)));
  }

  private applyOrderAndLimit(rows: Row[]): Row[] {
    let out = rows;
    if (this.orderings.length > 0) {
      out = [...out].sort((a, b) => {
        for (const { column, ascending } of this.orderings) {
          const cmp = compareValues(a[column], b[column]);
          if (cmp !== 0) return ascending ? cmp : -cmp;
        }
        return 0;
      });
    }
    if (this.limitCount !== null) out = out.slice(0, this.limitCount);
    return out;
  }

  private stamp(row: Row): Row {
    const now = new Date().toISOString();
    for (const column of ["created_at", "occurred_at", "copied_at", "used_at", "logged_in_at", "requested_at", "changed_at"]) {
      if (column in row && !row[column]) row[column] = now;
    }
    return row;
  }

  private run(): Result<unknown> {
    const rows = getTable(this.table);
    const key = PRIMARY_KEY[this.table] ?? "id";
    let affected: Row[] = [];

    if (this.mode === "insert") {
      affected = this.payload.map((values) => {
        const row = normaliseRow(this.table, values);
        if (key === "id" && (row.id === null || row.id === undefined)) row.id = nextId(this.table);
        return this.stamp(row);
      });
      rows.push(...affected);
    } else if (this.mode === "upsert") {
      const conflict = this.conflictColumn ?? key;
      affected = this.payload.map((values) => {
        const existing = rows.find((row) => row[conflict] === values[conflict]);
        if (existing) {
          Object.assign(existing, values);
          return existing;
        }
        const row = normaliseRow(this.table, values);
        if (key === "id" && (row.id === null || row.id === undefined)) row.id = nextId(this.table);
        rows.push(this.stamp(row));
        return row;
      });
    } else if (this.mode === "update") {
      affected = this.matching(rows);
      for (const row of affected) Object.assign(row, this.payload[0]);
    } else if (this.mode === "delete") {
      affected = this.matching(rows);
      const removed = new Set(affected);
      setTable(
        this.table,
        rows.filter((row) => !removed.has(row))
      );
    } else {
      affected = this.applyOrderAndLimit(this.matching(rows));
    }

    // Write verbs only return rows when the caller chained `.select()`.
    if (this.mode !== "select" && !this.selected) return { data: null, error: null };

    const projected = project(affected, this.projection);

    if (this.singleMode === "single") {
      if (projected.length !== 1) {
        return {
          data: null,
          error: { message: projected.length === 0 ? "No rows found" : "More than one row returned" },
        };
      }
      return { data: projected[0], error: null };
    }
    if (this.singleMode === "maybe") return { data: projected[0] ?? null, error: null };
    return { data: projected, error: null };
  }

  then<TResult1 = Result<T>, TResult2 = never>(
    onfulfilled?: ((value: Result<T>) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ): PromiseLike<TResult1 | TResult2> {
    let outcome: Result<unknown>;
    try {
      outcome = this.run();
    } catch (err) {
      outcome = { data: null, error: { message: String(err instanceof Error ? err.message : err) } };
    }
    return Promise.resolve(outcome as Result<T>).then(onfulfilled, onrejected);
  }
}

export function supabaseAdmin() {
  return {
    from(table: string) {
      return new QueryBuilder(table);
    },
  };
}
