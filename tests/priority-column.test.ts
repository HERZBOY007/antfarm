import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

// We test by importing getDb which triggers migration, but we need to test
// against the actual DB. Instead, let's test the migration logic directly
// by creating a temp DB and simulating.

describe("priority column migration", () => {
  const tmpDir = path.join(os.tmpdir(), `antfarm-test-priority-${Date.now()}`);
  const dbPath = path.join(tmpDir, "test.db");
  let db: DatabaseSync;

  beforeEach(() => {
    fs.mkdirSync(tmpDir, { recursive: true });
    db = new DatabaseSync(dbPath);
    db.exec("PRAGMA journal_mode=WAL");
    db.exec("PRAGMA foreign_keys=ON");
    // Create runs table WITHOUT priority (simulating old schema)
    db.exec(`
      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        workflow_id TEXT NOT NULL,
        task TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'running',
        context TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        notify_url TEXT
      );
    `);
  });

  afterEach(() => {
    try { db.close(); } catch {}
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("adds priority column with default 2", () => {
    // Insert a row before migration
    db.prepare(
      "INSERT INTO runs (id, workflow_id, task, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("r1", "wf1", "test task", "running", "2026-01-01", "2026-01-01");

    // Run migration (same logic as db.ts)
    const cols = db.prepare("PRAGMA table_info(runs)").all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c: { name: string }) => c.name));
    if (!colNames.has("priority")) {
      db.exec("ALTER TABLE runs ADD COLUMN priority INTEGER NOT NULL DEFAULT 2");
    }

    // Verify existing row got default
    const row = db.prepare("SELECT priority FROM runs WHERE id = ?").get("r1") as { priority: number };
    assert.equal(row.priority, 2);
  });

  it("migration is idempotent - running twice does not error", () => {
    const runMigration = () => {
      const cols = db.prepare("PRAGMA table_info(runs)").all() as Array<{ name: string }>;
      const colNames = new Set(cols.map((c: { name: string }) => c.name));
      if (!colNames.has("priority")) {
        db.exec("ALTER TABLE runs ADD COLUMN priority INTEGER NOT NULL DEFAULT 2");
      }
    };

    assert.doesNotThrow(() => {
      runMigration();
      runMigration();
    });
  });

  it("priority column is INTEGER NOT NULL DEFAULT 2", () => {
    db.exec("ALTER TABLE runs ADD COLUMN priority INTEGER NOT NULL DEFAULT 2");

    // Insert without specifying priority
    db.prepare(
      "INSERT INTO runs (id, workflow_id, task, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("r1", "wf1", "task", "running", "2026-01-01", "2026-01-01");

    const row = db.prepare("SELECT priority FROM runs WHERE id = ?").get("r1") as { priority: number };
    assert.equal(row.priority, 2);

    // Can set to 1 (HIGH) and 3 (LOW)
    db.prepare("UPDATE runs SET priority = ? WHERE id = ?").run(1, "r1");
    const high = db.prepare("SELECT priority FROM runs WHERE id = ?").get("r1") as { priority: number };
    assert.equal(high.priority, 1);

    db.prepare("UPDATE runs SET priority = ? WHERE id = ?").run(3, "r1");
    const low = db.prepare("SELECT priority FROM runs WHERE id = ?").get("r1") as { priority: number };
    assert.equal(low.priority, 3);
  });

  it("getDb() includes priority column after migration", async () => {
    db.close();

    const { getDb } = await import("../dist/db.js");
    const prodDb = getDb() as DatabaseSync;
    const cols = prodDb.prepare("PRAGMA table_info(runs)").all() as Array<{ name: string }>;
    const colNames = new Set(cols.map((c: { name: string }) => c.name));
    assert.ok(colNames.has("priority"), "runs table should have priority column");
  });
});
