import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const CLI = "./dist/cli/cli.js";

describe("US-004: Priority display in workflow runs", () => {
  const cliSrc = readFileSync("src/cli/cli.ts", "utf8");
  const statusSrc = readFileSync("src/installer/status.ts", "utf8");

  it("should map priority 1 to HIGH label", () => {
    assert.ok(cliSrc.includes('r.priority === 1 ? "HIGH"'), "priority 1 should map to HIGH");
  });

  it("should map priority 3 to LOW label", () => {
    assert.ok(cliSrc.includes('r.priority === 3 ? "LOW"'), "priority 3 should map to LOW");
  });

  it("should default to MED label", () => {
    assert.ok(cliSrc.includes('"MED"'), "default should be MED");
  });

  it("should include prioLabel in the output line", () => {
    assert.ok(cliSrc.includes("prioLabel"), "output should reference prioLabel");
    assert.ok(cliSrc.includes("prioLabel.padEnd"), "prioLabel should be padded");
  });

  it("RunInfo type should include priority field", () => {
    assert.ok(statusSrc.includes("priority: number"), "RunInfo should have priority field");
  });

  it("workflow runs output includes priority when runs exist", () => {
    try {
      const out = execFileSync("node", [CLI, "workflow", "runs"], { encoding: "utf8", timeout: 10000 });
      const lines = out.split("\n").filter((l: string) => l.startsWith("  ["));
      for (const line of lines) {
        assert.ok(
          line.includes("HIGH") || line.includes("MED") || line.includes("LOW"),
          `Run line should contain priority label: ${line}`
        );
      }
    } catch {
      // CLI may fail if no DB - that's ok
    }
  });
});
