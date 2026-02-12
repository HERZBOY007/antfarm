import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const cli = resolve(import.meta.dirname, "../dist/cli/cli.js");

function run(...args: string[]): { stdout: string; exitCode: number } {
  try {
    const stdout = execFileSync("node", [cli, ...args], {
      encoding: "utf-8",
      timeout: 10_000,
    });
    return { stdout, exitCode: 0 };
  } catch (err: any) {
    return { stdout: (err.stdout ?? "") + (err.stderr ?? ""), exitCode: err.status ?? 1 };
  }
}

describe("US-002: --priority flag in workflow run", () => {
  it("creates a run with default priority 2 when no --priority flag", () => {
    const { stdout, exitCode } = run("workflow", "run", "feature-dev", "test default priority");
    assert.equal(exitCode, 0, `Expected exit 0, got: ${stdout}`);
    assert.ok(stdout.includes("Run:"), "Should print run info");
  });

  it("creates a run with priority 1 when --priority 1", () => {
    const { stdout, exitCode } = run("workflow", "run", "feature-dev", "test high priority", "--priority", "1");
    assert.equal(exitCode, 0, `Expected exit 0, got: ${stdout}`);
    assert.ok(stdout.includes("Run:"), "Should print run info");
  });

  it("creates a run with priority 3 when --priority 3", () => {
    const { stdout, exitCode } = run("workflow", "run", "feature-dev", "test low priority", "--priority", "3");
    assert.equal(exitCode, 0, `Expected exit 0, got: ${stdout}`);
    assert.ok(stdout.includes("Run:"), "Should print run info");
  });

  it("errors on invalid priority 5", () => {
    const { stdout, exitCode } = run("workflow", "run", "feature-dev", "test bad priority", "--priority", "5");
    assert.equal(exitCode, 1, "Should exit with code 1");
    assert.ok(stdout.includes("Invalid priority"), `Should mention invalid priority: ${stdout}`);
  });

  it("errors on invalid priority 0", () => {
    const { stdout, exitCode } = run("workflow", "run", "feature-dev", "test bad priority", "--priority", "0");
    assert.equal(exitCode, 1, "Should exit with code 1");
    assert.ok(stdout.includes("Invalid priority"), `Should mention invalid priority: ${stdout}`);
  });

  it("errors on non-numeric priority", () => {
    const { stdout, exitCode } = run("workflow", "run", "feature-dev", "test bad priority", "--priority", "high");
    assert.equal(exitCode, 1, "Should exit with code 1");
    assert.ok(stdout.includes("Invalid priority"), `Should mention invalid priority: ${stdout}`);
  });
});
