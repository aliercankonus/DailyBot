// Minimal in-memory S3 stand-in for the CI image check (PUT once / GET / HEAD / ListObjectsV2).
// It does not check signatures; test/backup.test.ts covers signing against a checking fake.
import http from "node:http";
const objects = new Map();
http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const u = new URL(req.url, "http://x");
  const key = decodeURIComponent(u.pathname);
  if (!String(req.headers.authorization ?? "").startsWith("AWS4-HMAC-SHA256 ")) { res.writeHead(403); return res.end(); }
  if (req.method === "PUT") {
    if (objects.has(key)) { res.writeHead(403); return res.end("<Error><Code>ObjectLocked</Code></Error>"); }
    objects.set(key, Buffer.concat(chunks)); res.writeHead(200); return res.end();
  }
  if (req.method === "GET" && u.searchParams.get("list-type") === "2") {
    const p = u.searchParams.get("prefix") ?? "";
    const base = `${key}/${p}`;
    const subs = [...new Set([...objects.keys()].filter((k) => k.startsWith(base) && k.slice(base.length).includes("/")).map((k) => k.slice(base.length).split("/")[0]))];
    res.writeHead(200);
    return res.end(`<ListBucketResult>${subs.map((s) => `<CommonPrefixes><Prefix>${p}${s}/</Prefix></CommonPrefixes>`).join("")}<IsTruncated>false</IsTruncated></ListBucketResult>`);
  }
  const o = objects.get(key);
  if (!o) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-length": o.length });
  res.end(req.method === "HEAD" ? undefined : o);
}).listen(Number(process.env.PORT ?? 9000), "127.0.0.1");
