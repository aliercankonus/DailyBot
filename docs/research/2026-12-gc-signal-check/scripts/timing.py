#!/usr/bin/env python3
"""Read-only analysis: seconds between candle close and created_at for the 742 recorded GC decisions.
Input: timing.txt = pasted output of the hPanel SELECT (symbol|candle_open_time|created_at_ms).
Uses recorded.txt / recomputed.txt (same folder) to mark MATCH vs DATA_DIFFERS.
Usage: python3 -I timing.py > timing_out.txt"""
import os, statistics as st
os.chdir(os.path.dirname(os.path.abspath(__file__)))
DEP = 1796252820000  # 0496ae9 first release run, 2026-12-02 23:07 UTC
rec = {'|'.join(l.split('|')[:2]): l.strip() for l in open('recorded.txt') if l.strip()}
got = {'|'.join(l.split('|')[:2]): l.strip() for l in open('recomputed.txt') if l.strip()}
T = {}
for l in open('timing.txt'):
    p = l.strip().split('|')
    if len(p) == 3 and p[1].isdigit(): T[p[0] + '|' + p[1]] = (int(p[2]) - (int(p[1]) + 3_600_000)) / 1000
assert set(T) == set(rec), f'key mismatch: {len(set(T) ^ set(rec))}'
rows = [(k, T[k], 'DIFF' if rec[k] != got[k] else 'MATCH', 'old' if int(k.split('|')[1]) < DEP else '0496ae9') for k in rec]
def q(v):
    v = sorted(v); n = len(v)
    return f"n={n} min={v[0]:.1f} p10={v[int(.1*(n-1))]:.1f} median={st.median(v):.1f} p90={v[int(.9*(n-1))]:.1f} max={v[-1]:.1f}" if v else 'n=0'
print('seconds after candle close (created_at - close)')
for img in ('old', '0496ae9', 'all'):
    for c in ('MATCH', 'DIFF'):
        v = [s for _, s, cc, i in rows if cc == c and (img == 'all' or i == img)]
        print(f'{img:8} {c:5} {q(v)}')
print('\nDIFF share by delay bucket (all images):')
B = [(-1e9, 1), (1, 2), (2, 3), (3, 5), (5, 10), (10, 30), (30, 60), (60, 1e9)]
for lo, hi in B:
    v = [cc for _, s, cc, _ in rows if lo <= s < hi]
    d = sum(c == 'DIFF' for c in v)
    print(f'[{lo if lo > -1e8 else "-inf"}, {hi if hi < 1e8 else "inf"}) s: rows {len(v):4} DIFF {d:3} ({(d/len(v)*100 if v else 0):.1f}%)')
print('\nthe 20 DIFF rows:')
for k, s, c, i in sorted(rows, key=lambda r: r[1]):
    if c == 'DIFF': print(f'  {k}  {s:7.2f}s  {i}')
# rank test: are DIFF delays smaller than MATCH delays? (Mann-Whitney U, normal approximation)
a = [s for _, s, c, _ in rows if c == 'DIFF']; b = [s for _, s, c, _ in rows if c == 'MATCH']
allv = sorted([(x, 0) for x in a] + [(x, 1) for x in b]); ranks = {}
i = 0
while i < len(allv):
    j = i
    while j + 1 < len(allv) and allv[j + 1][0] == allv[i][0]: j += 1
    for k in range(i, j + 1): ranks.setdefault(allv[k][0], (i + j) / 2 + 1)
    i = j + 1
R = sum(ranks[x] for x in a); n1, n2 = len(a), len(b); U = R - n1 * (n1 + 1) / 2
mu = n1 * n2 / 2; sd = (n1 * n2 * (n1 + n2 + 1) / 12) ** .5
print(f'\nMann-Whitney: U={U:.0f}, z={(U-mu)/sd:.2f} (negative = DIFF rows recorded earlier after the close)')
