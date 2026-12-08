import tarfile, io, base64, hashlib, os
D = os.environ.get("IN", "/in")
fs = ["manifest.json", "raw.jsonl", "exchangeinfo-raw.json", "COMPLETED"]
for f in fs:
    p = os.path.join(D, f)
    print("SHA %s %s %d" % (f, hashlib.sha256(open(p, "rb").read()).hexdigest(), os.path.getsize(p)), flush=True)
b = io.BytesIO()
with tarfile.open(fileobj=b, mode="w:xz", preset=9) as t:
    for f in fs:
        t.add(os.path.join(D, f), arcname=f)
d = base64.b64encode(b.getvalue()).decode()
W = 15000
n = (len(d) + W - 1) // W
print("B64 %d %d %s" % (len(d), n, hashlib.sha256(b.getvalue()).hexdigest()), flush=True)
for i in range(n):
    print("R%04d %s" % (i, d[i * W:(i + 1) * W]), flush=True)
print("END %d" % n, flush=True)
