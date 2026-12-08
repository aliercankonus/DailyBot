import sys, re, base64, hashlib, io, tarfile, os
txt = open(sys.argv[1]).read(); out = sys.argv[2]
m = re.search(r"B64 (\d+) (\d+) ([0-9a-f]{64})", txt); L, n, h = int(m[1]), int(m[2]), m[3]
parts = dict(re.findall(r"R(\d{4}) ([A-Za-z0-9+/=]+)", txt))
miss = [i for i in range(n) if "%04d" % i not in parts]
if miss: sys.exit("missing chunks %d of %d (first %s)" % (len(miss), n, miss[:5]))
d = "".join(parts["%04d" % i] for i in range(n)); assert len(d) == L, (len(d), L)
raw = base64.b64decode(d); assert hashlib.sha256(raw).hexdigest() == h, "archive sha mismatch"
os.makedirs(out, exist_ok=True)
with tarfile.open(fileobj=io.BytesIO(raw), mode="r:xz") as t:
    for mbr in t.getmembers():
        assert mbr.isfile() and "/" not in mbr.name and mbr.name in ("manifest.json","raw.jsonl","exchangeinfo-raw.json","COMPLETED"), mbr.name
        open(os.path.join(out, mbr.name), "wb").write(t.extractfile(mbr).read())
for s in re.findall(r"SHA (\S+) ([0-9a-f]{64}) (\d+)", txt):
    got = hashlib.sha256(open(os.path.join(out, s[0]), "rb").read()).hexdigest()
    print(s[0], "OK" if got == s[1] else "MISMATCH", s[1][:16], s[2])
