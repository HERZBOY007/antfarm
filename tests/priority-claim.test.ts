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

describe("US-003: Priority-based step claiming", () => {
  // We can verify the SQL change by examining the source or by integration test.
  // Let's do a source-level check that the ORDER BY clause is present.

  it("claimStep SQL includes ORDER BY r.priority ASC, r.created_at ASC", async () => {
    const fs = await import("node:fs");
    const source = fs.readFileSync(
      resolve(import.meta.dirname, "../src/installer/step-ops.ts"),
      "utf-8"
    );
    assert.ok(
      source.includes("ORDER BY r.priority ASC, r.created_at ASC"),
      "claimStep query must order by priority then created_at"
    );
  });

  it("compiled JS includes the ORDER BY clause", async () => {
    const fs = await import("node:fs");
    const compiled = fs.readFileSync(
      resolve(import.meta.dirname, "../dist/installer/step-ops.js"),
      "utf-8"
    );
    assert.ok(
      compiled.includes("ORDER BY r.priority ASC, r.created_at ASC"),
      "compiled claimStep query must order by priority then created_at"
    );
  });

  it("step claim returns NO_WORK when no pending steps exist", () => {
    // Claim for a non-existent agent should return NO_WORK
    const result = run("step", "claim", "test-nonexistent-agent-xyz");
    assert.equal(result.stdout.trim(), "NO_WORK");
  });

  it("ORDER BY appears before LIMIT 1 in claimStep query", async () => {
    const fs = await import("node:fs");
    const source = fs.readFileSync(
      resolve(import.meta.dirname, "../src/installer/step-ops.ts"),
      "utf-8"
    );
    const orderIdx = source.indexOf("ORDER BY r.priority ASC, r.created_at ASC");
    const limitIdx = source.indexOf("LIMIT 1", orderIdx);
    assert.ok(orderIdx > 0, "ORDER BY must exist");
    assert.ok(limitIdx > orderIdx, "ORDER BY must come before LIMIT 1");
  });
});
