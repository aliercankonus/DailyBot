import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { loadFundingCsv, saveFundingCsv } from "../src/data/funding.js";

describe("funding CSV with settlement mark prices", () => {
  it("round-trips time, rate and mark price; reads old two-column files", async () => {
    const dir = await mkdtemp(join(tmpdir(), "fcsv-"));
    const p = join(dir, "X-funding.csv");
    await saveFundingCsv(p, [{ time: 1, rate: 0.0001, markPrice: 50_000.5 }, { time: 2, rate: -0.0002 }]);
    expect(await readFile(p, "utf8")).toContain("time,rate,markPrice");
    expect(await loadFundingCsv(p)).toEqual([{ time: 1, rate: 0.0001, markPrice: 50_000.5 }, { time: 2, rate: -0.0002 }]);
    const old = join(dir, "old.csv");
    await writeFile(old, "time,rate\n1,0.0001\n");
    expect(await loadFundingCsv(old)).toEqual([{ time: 1, rate: 0.0001 }]);
  });
});
