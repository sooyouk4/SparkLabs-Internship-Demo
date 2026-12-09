// In-memory database for the demo.
//
// The store lives for the lifetime of the server process, so anything the
// visitor changes — approving a request, issuing a key, editing settings,
// uploading a spreadsheet — persists while they browse and disappears when the
// process restarts or when they use "Reset Demo".

import { buildSeedData } from "@/lib/demo-data/seed";
import { normaliseRow, type Row } from "@/lib/demo-data/schema";
import { activeDataset, applyDataset } from "@/lib/demo-data/stress";

type Database = Map<string, Row[]>;

// Hung off globalThis so that the development server's module reloading does
// not silently hand out a second, empty copy of the database.
const globalRef = globalThis as typeof globalThis & { __demoDatabase?: Database };

function build(): Database {
  // In a normal run this is the seed data and nothing else; the stress
  // datasets only exist when DEMO_DATASET is set in development.
  const dataset = activeDataset();
  const seeded = dataset ? applyDataset(buildSeedData(), dataset) : buildSeedData();
  const db: Database = new Map();
  for (const [table, rows] of Object.entries(seeded)) {
    db.set(
      table,
      rows.map((row) => normaliseRow(table, row))
    );
  }
  return db;
}

export function getDatabase(): Database {
  if (!globalRef.__demoDatabase) {
    globalRef.__demoDatabase = build();
  }
  return globalRef.__demoDatabase;
}

export function getTable(name: string): Row[] {
  const db = getDatabase();
  let rows = db.get(name);
  if (!rows) {
    rows = [];
    db.set(name, rows);
  }
  return rows;
}

export function setTable(name: string, rows: Row[]): void {
  getDatabase().set(name, rows);
}

export function resetDemoDatabase(): void {
  globalRef.__demoDatabase = build();
}

let idCounter = 0;
export function nextId(table: string): string {
  idCounter += 1;
  return `${table}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}
