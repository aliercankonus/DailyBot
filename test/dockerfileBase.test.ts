// Review D3 (2026-12-08): a floating base tag broke the main image build (postgresql16-client vanished
// from the newer Alpine). Every stage must start from a digest-pinned image.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Dockerfile base image (review D3)", () => {
  it("every FROM is pinned by sha256 digest, all stages on the same base", () => {
    const froms = readFileSync("Dockerfile", "utf8").split("\n").filter((l) => /^FROM\s/i.test(l));
    expect(froms.length).toBeGreaterThan(0);
    const bases = froms.map((l) => l.split(/\s+/)[1]!);
    for (const b of bases) expect(b).toMatch(/^[\w./-]+:[\w.-]+@sha256:[0-9a-f]{64}$/);
    expect(new Set(bases).size).toBe(1);
  });
});
