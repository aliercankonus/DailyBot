import { describe, expect, it } from "vitest";
import { parse } from "pg-connection-string";
import { withDb } from "../src/backup/run.js";

// withDb must change only the database: node-postgres must read the same user, password, host and port.
const PASSWORDS = [
  "plain", "p@ss:w0rd", "a+b=c&d!e~f*", "with space", "pct%zz", "pct%41literal", "unicodé-ß",
  "Pa@ss:w0rd+=&!~*$x pct%zz", "x%zz y:z=w", "%E9bad",
];

describe("withDb", () => {
  for (const pw of PASSWORDS) {
    for (const u of [`postgres://bk:${pw}@db:5432/trader`, `postgres://bk:${encodeURIComponent(pw)}@db:5432/trader?sslmode=require`]) {
      it(`keeps the credentials of ${JSON.stringify(u)}`, () => {
        let a: ReturnType<typeof parse>;
        try { a = parse(u); } catch { expect(() => parse(withDb(u, "trader_gc"))).toThrow(); return; }
        const b = parse(withDb(u, "trader_gc"));
        expect(b.database).toBe("trader_gc");
        expect({ ...b, database: a.database }).toEqual(a);
      });
    }
  }
  it("works without a path and keeps the query", () => {
    expect(withDb("postgres://u:p@h:5432", "x")).toBe("postgres://u:p@h:5432/x");
    expect(withDb("postgres://u:p@h/old?sslmode=require", "new")).toBe("postgres://u:p@h/new?sslmode=require");
  });
});
