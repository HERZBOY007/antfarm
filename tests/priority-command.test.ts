import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";

const CLI = path.resolve(import.meta.dirname, "../dist/cli/cli.js");

function run(...args: string[]): { stdout: string; exitCode: number } {
  try {
    const stdout = execFileSync("node", [CLI, ...args], {
      encoding: "utf-8",
      timeout: 10_000,
      env: { ...process.env, ANTFARM_DB: ":memory:" },
    });
    return { stdout, exitCode: 0 };
  } catch (err: any) {
    return { stdout: (err.stdout ?? "") + (err.stderr ?? ""), exitCode: err.status ?? 1 };
  }
}

// Helper: create a run and return its ID
function createRun(): string {
  const { stdout } = run("workflow", "run", "bug-fix", "test task");
  const match = stdout.match(/Run:\s*([a-f0-9-]+)/);
  assert.ok(match, "Should output run ID");
  return match![1];
}

describe("workflow priority command", () => {
  it("should update priority to HIGH (1)", () => {
    const runId = createRun();
    const result = run("workflow", "priority", runId, "1");
    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes("priority set to HIGH (1)"));
  });

  it("should update priority to LOW (3)", () => {
    const runId = createRun();
    const result = run("workflow", "priority", runId, "3");
    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes("priority set to LOW (3)"));
  });

  it("should reject invalid priority 4", () => {
    const runId = createRun();
    const result = run("workflow", "priority", runId, "4");
    assert.equal(result.exitCode, 1);
    assert.ok(result.stdout.includes("Invalid priority"));
  });

  it("should reject invalid priority 0", () => {
    const runId = createRun();
    const result = run("workflow", "priority", runId, "0");
    assert.equal(result.exitCode, 1);
    assert.ok(result.stdout.includes("Invalid priority"));
  });

  it("should error on nonexistent run", () => {
    const result = run("workflow", "priority", "nonexistent-id-000", "1");
    assert.equal(result.exitCode, 1);
    assert.ok(result.stdout.includes("Run not found"));
  });

  it("should support run ID prefix matching", () => {
    const runId = createRun();
    const prefix = runId.slice(0, 8);
    const result = run("workflow", "priority", prefix, "2");
    assert.equal(result.exitCode, 0);
    assert.ok(result.stdout.includes("priority set to MEDIUM (2)"));
  });

  it("should show priority command in usage", () => {
    const result = run("workflow");
    assert.ok(result.stdout.includes("workflow priority"));
  });
});
