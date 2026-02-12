import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

// Import directly from compiled modules
const { getDb } = await import("../dist/db.js");
const { claimStep } = await import("../dist/installer/step-ops.js");

const TEST_AGENT = "test-priority-integration-agent-" + crypto.randomUUID().slice(0, 8);
const TEST_WORKFLOW = "test-workflow";

function insertRun(priority: number, createdAt?: string): string {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = createdAt ?? new Date().toISOString();
  db.prepare(
    "INSERT INTO runs (id, workflow_id, task, status, context, priority, created_at, updated_at) VALUES (?, ?, ?, 'running', '{}', ?, ?, ?)"
  ).run(id, TEST_WORKFLOW, `test task p${priority}`, priority, now, now);
  return id;
}

function insertStep(runId: string, agentId: string, stepIndex: number = 0): string {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO steps (id, run_id, step_id, agent_id, step_index, input_template, expects, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, '', 'pending', ?, ?)"
  ).run(id, runId, `step-${stepIndex}`, agentId, stepIndex, `template for ${runId}`, now, now);
  return id;
}

function cleanup(runIds: string[]): void {
  const db = getDb();
  for (const runId of runIds) {
    db.prepare("DELETE FROM steps WHERE run_id = ?").run(runId);
    db.prepare("DELETE FROM runs WHERE id = ?").run(runId);
  }
}

describe("US-006: Integration tests for priority-based step claiming", () => {
  const runIds: string[] = [];

  // Clean up after each test
  beforeEach(() => {
    cleanup(runIds);
    runIds.length = 0;
  });

  it("claims step from higher-priority (1) run before lower-priority (3) run", () => {
    // Create low-priority run first, then high-priority run
    const lowRunId = insertRun(3);
    runIds.push(lowRunId);
    const lowStepId = insertStep(lowRunId, TEST_AGENT);

    const highRunId = insertRun(1);
    runIds.push(highRunId);
    const highStepId = insertStep(highRunId, TEST_AGENT);

    // Claim should return the high-priority run's step
    const result = claimStep(TEST_AGENT);
    assert.ok(result.found, "Should find a step");
    assert.equal(result.runId, highRunId, "Should claim from priority-1 run first");
    assert.equal(result.stepId, highStepId, "Should return the high-priority step");

    // Clean up running step
    const db = getDb();
    db.prepare("UPDATE steps SET status = 'done' WHERE id = ?").run(highStepId);
    db.prepare("UPDATE runs SET status = 'completed' WHERE id = ?").run(highRunId);

    // Now claim again — should get the low-priority one
    const result2 = claimStep(TEST_AGENT);
    assert.ok(result2.found, "Should find another step");
    assert.equal(result2.runId, lowRunId, "Should claim from priority-3 run second");

    // Cleanup
    db.prepare("UPDATE steps SET status = 'done' WHERE id = ?").run(lowStepId);
    db.prepare("UPDATE runs SET status = 'completed' WHERE id = ?").run(lowRunId);
  });

  it("claims older run first when priorities are equal", () => {
    // Create two runs with same priority but different timestamps
    const olderRunId = insertRun(2, "2025-01-01T00:00:00.000Z");
    runIds.push(olderRunId);
    const olderStepId = insertStep(olderRunId, TEST_AGENT);

    const newerRunId = insertRun(2, "2025-06-01T00:00:00.000Z");
    runIds.push(newerRunId);
    insertStep(newerRunId, TEST_AGENT);

    const result = claimStep(TEST_AGENT);
    assert.ok(result.found, "Should find a step");
    assert.equal(result.runId, olderRunId, "Should claim from older run first");

    // Cleanup
    const db = getDb();
    db.prepare("UPDATE steps SET status = 'done' WHERE id = ?").run(olderStepId);
    db.prepare("UPDATE runs SET status = 'completed' WHERE id = ?").run(olderRunId);

    const result2 = claimStep(TEST_AGENT);
    assert.ok(result2.found, "Should find second step");
    assert.equal(result2.runId, newerRunId, "Should claim from newer run second");

    // Cleanup
    db.prepare("DELETE FROM steps WHERE run_id IN (?, ?)").run(olderRunId, newerRunId);
    db.prepare("DELETE FROM runs WHERE id IN (?, ?)").run(olderRunId, newerRunId);
  });

  it("default priority is 2 when not specified in INSERT", () => {
    const db = getDb();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    // Insert without specifying priority — should default to 2
    db.prepare(
      "INSERT INTO runs (id, workflow_id, task, status, context, created_at, updated_at) VALUES (?, ?, ?, 'running', '{}', ?, ?)"
    ).run(id, TEST_WORKFLOW, "test default priority", now, now);
    runIds.push(id);

    const row = db.prepare("SELECT priority FROM runs WHERE id = ?").get(id) as { priority: number };
    assert.equal(row.priority, 2, "Default priority should be 2");

    // Cleanup
    db.prepare("DELETE FROM runs WHERE id = ?").run(id);
  });

  it("priority 1 run created later still beats priority 3 run created earlier", () => {
    // Low priority created way earlier
    const lowRunId = insertRun(3, "2020-01-01T00:00:00.000Z");
    runIds.push(lowRunId);
    insertStep(lowRunId, TEST_AGENT);

    // High priority created much later
    const highRunId = insertRun(1, "2026-01-01T00:00:00.000Z");
    runIds.push(highRunId);
    insertStep(highRunId, TEST_AGENT);

    const result = claimStep(TEST_AGENT);
    assert.ok(result.found);
    assert.equal(result.runId, highRunId, "Priority trumps creation time");

    // Cleanup
    const db = getDb();
    db.prepare("DELETE FROM steps WHERE run_id IN (?, ?)").run(lowRunId, highRunId);
    db.prepare("DELETE FROM runs WHERE id IN (?, ?)").run(lowRunId, highRunId);
  });
});
