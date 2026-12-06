#!/bin/bash
# r0_probe.py v9.1 test runner. CLI only, against mock.py (a local fapi imitation); no real Binance. Scaled schedule:
# offsets 0..10 s, reference +10 s, near +8 s; two-read rule later >= 4 s, gap >= 2 s (run arguments, fixed in the
# manifest). EVERY scenario asserts its expected exit codes, INTEGRITY status and a message. The script exits 1 if
# any assertion fails, 0 only if all pass. Run: ./runtests.sh > RESULTS.txt; echo $?
cd "$(dirname "$0")"; P=../r0/r0_probe.py; OFF=0,1,2,3,4,5,6,8,10; R="--rule-settle 4 --rule-gap 2"
echo "script sha256 $(sha256sum $P | cut -c1-64)"
rm -rf out; mkdir out; port=8900; N=0; F=0
ok()  { N=$((N+1)); if [ "$2" = "$3" ]; then printf '  PASS %-26s %-12s = %s\n' "$1" "$4" "$2"; else F=$((F+1)); printf '  FAIL %-26s %-12s got %s, expected %s\n' "$1" "$4" "$2" "$3"; fi; }
has() { N=$((N+1)); if cat $2 2>/dev/null | grep -Eq -- "$3"; then printf '  PASS %-26s message      /%s/\n' "$1" "$3"; else F=$((F+1)); printf '  FAIL %-26s message      /%s/ not found\n' "$1" "$3"; fi; }
state() { grep -m1 '^INTEGRITY' "$1" 2>/dev/null | cut -d' ' -f2; }
expect() {  # name run_rc analyze_rc state pattern   (run_rc "-" = not checked: no run in this scenario)
  echo "$1"; [ "$2" != "-" ] && ok $1 "$RC" "$2" run_rc; ok $1 "$AR" "$3" analyze_rc; ok $1 "$(state out/$1.analysis)" "$4" INTEGRITY
  [ -n "$5" ] && has $1 "out/$1.analysis out/$1/STOPPED out/$1.stderr" "$5"; }
mock() { port=$((port+1)); python3 -I mock.py $1 $port $2 & MP=$!; sleep 0.6; }
one() {  # mode name [runner...]: mock, run, analyze
  mock $1 out/$2.served; d=out/$2; shift 2
  ${@:-python3 -I $P} run --out $d --hours 0.001 --base http://127.0.0.1:$port --offsets $OFF $R 2>$d.stderr; RC=$?
  kill $MP 2>/dev/null; wait $MP 2>/dev/null
  python3 -I $P analyze --out $d > $d.analysis 2>&1; AR=$?; }

echo "=== normal run; --base reaches the mock; request count = records; analyze completes; seals"
one ok ok; expect ok 0 0 PASS "expected kline observations [0-9]+: \{'VALID': [0-9]+\}"
ok ok "$(python3 -I -c "import json;print(json.load(open('out/ok/manifest.json'))['base'])")" "http://127.0.0.1:$port" manifest_base
ok ok "$(cat out/ok.served)" "$(wc -l < out/ok/raw.jsonl | tr -d ' ')" served=records
ok ok "$(awk '{for(i=1;i<NF;i++) if($i=="requests") print $(i+1)}' out/ok/COMPLETED)" "$(wc -l < out/ok/raw.jsonl | tr -d ' ')" completed=recs
has ok out/ok.stderr "^manifest.json sha256 [0-9a-f]{64}"; has ok out/ok.stderr "^COMPLETED: manifest_sha256 [0-9a-f]{64} raw_sha256 [0-9a-f]{64}"
has ok out/ok.analysis "file seal COMPLETED: raw.jsonl matches"; has ok out/ok.analysis "wall-clock steps detected 0"
has ok out/ok.analysis "^FINALITY: NOT PROVEN by R0"; has ok out/ok.analysis "^METHOD: TEST \(not the production source and method: base 'http://127.0.0.1:[0-9]+' is not https://fapi.binance.com"
python3 -I $P analyze --out out/ok --rule-settle 4 > /dev/null 2>&1; ok ok $? 2 analyze_with_method_arg
echo "  mock served $(cat out/ok.served); raw.jsonl $(wc -l < out/ok/raw.jsonl) records; $(grep -m1 'method (from' out/ok.analysis | sed 's/^ *//')"

echo "=== pure unit tests (classify_time/obs_interval boundaries, clock_step and sampling, schemas, kline body, files), run twice"
python3 -I test_classify.py $P > out/unit1.txt; b1=$?; python3 -I test_classify.py $P > out/unit2.txt; b2=$?
sed 's/^/    /' out/unit1.txt; ok unit "$b1" 0 rc_first; ok unit "$b2" 0 rc_second
ok unit "$(cmp -s out/unit1.txt out/unit2.txt && echo identical || echo differ)" identical determinism

echo "=== protocol and safety (run must stop with exit 3; analysis FAILED)"
for spec in "429|HTTP 429" "418|HTTP 418" "403|HTTP 403" "retry|Retry-After=30" "5xx|10 consecutive failures" \
  "weight_high|used weight 1300" "weight_missing|header missing or invalid \(None\)" "weight_bad|invalid \('abc'\)" \
  "exinfo_500|exchangeInfo HTTP 500" "exinfo_nolimit|REQUEST_WEIGHT/MINUTE limit" "spotinfo|not USD-M perpetuals"; do
  m=${spec%%|*}; one $m $m; expect $m 3 2 FAILED "${spec#*|}"; has $m out/$m/STOPPED "raw_sha256 [0-9a-f]{64}"; done

echo "=== observation quality"
one time_fail time_fail;             expect time_fail 0 1 INCOMPLETE "'NO_SERVER_TIME': [1-9]"
one time_skew_early time_skew_early; expect time_skew_early 0 1 INCOMPLETE "'EARLY': [1-9]"
one time_uncertain time_uncertain;   expect time_uncertain 0 1 INCOMPLETE "'TIME_UNCERTAIN': [1-9]"
one kline_delay kline_delay;         expect kline_delay 0 1 INCOMPLETE "'LATE': [1-9]"
one kline_missing kline_missing;     expect kline_missing 0 1 INCOMPLETE "'NO_CANDLE': [1-9]"
one slow slow;                       expect slow 0 0 PASS "\{'VALID': [0-9]+\}"
one only_ref only_ref;               expect only_ref 0 1 INCOMPLETE "INSUFFICIENT_COMPARISON [1-9]"
one change_at_ref change_at_ref;     expect change_at_ref 0 0 PASS "STILL_CHANGING_AT_REFERENCE .*: [1-9]"
one plateau plateau;                 expect plateau 0 0 PASS "differing from the reference [1-9][0-9]* pairs"

echo "=== wall-clock steps during a real run (monotonic clock untouched; wrapper clockjump.py)"
one ok clock_jump_fwd  python3 -I clockjump.py $P 800 6.3;  expect clock_jump_fwd 0 1 INCOMPLETE "wall clock stepped [1-9]"
one ok clock_jump_back python3 -I clockjump.py $P -800 6.3; expect clock_jump_back 0 1 INCOMPLETE "wall clock stepped [1-9]"
one ok clock_jump_small python3 -I clockjump.py $P 3 6.3;   expect clock_jump_small 0 0 PASS "wall-clock steps detected 0"
echo "=== scheduler pauses inside the wall read (no real clock change; wrapper schedjitter.py): must NOT be a step"
one ok sched_pause_20ms python3 -I schedjitter.py $P 20;     expect sched_pause_20ms 0 0 PASS "wall-clock steps detected 0"
has sched_pause_20ms out/sched_pause_20ms/raw.jsonl '"mono_send_unc_ms": (1[0-9]|2[0-9])\.'
one ok sched_pause_50ms python3 -I schedjitter.py $P 50;     expect sched_pause_50ms 0 0 PASS "wall-clock steps detected 0"

echo "=== start-up and run level"
python3 -I $P run --out out/noserver --hours 0.001 --base http://127.0.0.1:8999 --offsets $OFF 2>/dev/null; RC=$?
echo noserver; ok noserver $RC 3 run_rc; has noserver out/noserver/STOPPED "exchangeInfo HTTP None"
for spec in "hours0|--hours 0 --offsets $OFF|hours must be finite" "offsets_one|--hours 0.001 --offsets 5|at least two offsets" \
  "offsets_dup|--hours 0.001 --offsets 0,1,1,2|unique and strictly" "offsets_desc|--hours 0.001 --offsets 0,3,2|unique and strictly" \
  "offsets_neg|--hours 0.001 --offsets=-1,2|integers in 0..3000" "hours_nan|--hours nan --offsets $OFF|got nan" \
  "hours_inf|--hours inf --offsets $OFF|got inf" "settle_nan|--hours 0.001 --offsets $OFF --rule-settle nan|rule settle" \
  "gap_neg|--hours 0.001 --offsets $OFF --rule-gap=-1|rule gap" "gap_inf|--hours 0.001 --offsets $OFF --rule-gap inf|rule gap" \
  "offsets_text|--hours 0.001 --offsets 0,x|must be integers" "hours_1e308|--hours 1e308 --offsets $OFF|<= 168" \
  "hours_169|--hours 169 --offsets $OFF|<= 168" "offsets_201|--hours 1 --offsets $(seq -s, 0 200)|at most 200 offsets" \
  "offset_3001|--hours 1 --offsets 0,3001|0..3000" "offset_huge|--hours 1 --offsets 0,$(printf '9%.0s' {1..40})|0..3000" \
  "too_many_obs|--hours 168 --offsets $(seq -s, 0 199)|too many planned observations" \
  "settle_601|--hours 1 --offsets $OFF --rule-settle 601|rule settle" "gap_1e308|--hours 1 --offsets $OFF --rule-gap 1e308|rule gap"; do
  IFS='|' read -r n args pat <<< "$spec"; python3 -I $P run --out out/$n --base http://127.0.0.1:1 $args > out/$n.msg 2>&1; RC=$?
  echo $n; ok $n $RC 1 run_rc; ok $n "$([ -e out/$n ] && echo yes || echo no)" no dir_created; has $n out/$n.msg "$pat"; done
mock ok; python3 -I $P run --out out/noclose --hours 0.0001 --base http://127.0.0.1:$port --offsets $OFF 2>/dev/null; RC=$?; kill $MP
echo no_close; ok no_close $RC 3 run_rc; has no_close out/noclose/STOPPED "no hourly close"
mock ok; python3 -I $P run --out out/killed --hours 0.001 --base http://127.0.0.1:$port --offsets $OFF $R 2>/dev/null & pp=$!; sleep 4; kill $pp; wait $pp 2>/dev/null; kill $MP
python3 -I $P analyze --out out/killed > out/killed.analysis 2>&1; AR=$?; expect killed - 1 INCOMPLETE "no COMPLETED marker"
has killed out/killed.analysis "file seal: not verifiable \(no end marker\)"
mock ok; (sleep 3.5; kill $MP) &
python3 -I $P run --out out/serverdies --hours 0.001 --base http://127.0.0.1:$port --offsets $OFF $R 2>/dev/null; RC=$?
python3 -I $P analyze --out out/serverdies > out/serverdies.analysis 2>&1; AR=$?; expect serverdies 3 2 FAILED "consecutive failures"
python3 -I $P run --out out/ok --hours 0.001 --base http://127.0.0.1:1 --offsets $OFF > out/existing_dir.msg 2>&1; RC=$?
echo existing_dir; ok existing_dir $RC 1 run_rc; has existing_dir out/existing_dir.msg "refusing to start"

echo "=== tampered copies of out/ok. t = seal left as it was (must be rejected early on the seal);"
echo "    tr = file AND seal rewritten (a forger), so the checks behind the seal are exercised"
t()  { rm -rf out/$1; cp -r out/ok out/$1; eval "$2"; python3 -I $P analyze --out out/$1 > out/$1.analysis 2>&1; AR=$?; expect $1 - $3 $4 "$5"; }
tr_() { t "$1" "$2; python3 -I tamper.py out/$1 reseal" "$3" "$4" "$5"; }
T="python3 -I tamper.py"
t   manifest_value_changed   "$T out/manifest_value_changed manifest rule_settle_s 3" 2 FAILED "manifest.json changed after the run"
t   manifest_reformatted     "$T out/manifest_reformatted manifest_reformat"         2 FAILED "manifest.json changed after the run"
t   raw_value_changed        "$T out/raw_value_changed raw_close 99999"              2 FAILED "raw.jsonl changed after the run"
t   raw_list_line_unsealed   "$T out/raw_list_line_unsealed raw_append '[]'"         2 FAILED "nothing was parsed: files rejected on the seal"
t   seal_missing             "$T out/seal_missing strip_seal"                         2 FAILED "COMPLETED has no manifest.json seal"
t   stopped_manifest_changed "rm -rf out/stopped_manifest_changed; cp -r out/429 out/stopped_manifest_changed; $T out/stopped_manifest_changed manifest rule_gap_s 3" 2 FAILED "manifest.json changed after the run: STOPPED seal"
t   stale_STOPPED            "echo '20990101T000000Z-deadbeef 2099-01-01 00:00:00 UTC requests 1  old' > out/stale_STOPPED/STOPPED" 2 FAILED "STOPPED has no manifest.json seal"
t   no_raw                   "rm out/no_raw/raw.jsonl"                                2 FAILED "required file\(s\) missing: raw.jsonl"
t   no_manifest              "rm out/no_manifest/manifest.json"                       2 FAILED "required file\(s\) missing: manifest.json"
t   no_exinfo_raw            "rm out/no_exinfo_raw/exchangeinfo-raw.json"             2 FAILED "missing: exchangeinfo-raw.json"
t   exinfo_changed           "echo x >> out/exinfo_changed/exchangeinfo-raw.json"     2 FAILED "exchangeinfo-raw.json does not match"
t   count_mismatch           "sed -i 's/requests [0-9]*/requests 999/' out/count_mismatch/COMPLETED" 2 FAILED "COMPLETED says 999 records"
t   dup_kline                "$T out/dup_kline dup kline"                             2 FAILED "logical duplicate records .*kline"
t   dup_time                 "$T out/dup_time dup time"                               2 FAILED "logical duplicate records .*time"
tr_ mixed_run_ids            "head -2 out/ok/raw.jsonl | tail -1 | sed 's/\"run_id\": \"[^\"]*\"/\"run_id\": \"OTHER\"/' >> out/mixed_run_ids/raw.jsonl" 2 FAILED "records with another run_id"
tr_ seq_gap                  "sed -i 10d out/seq_gap/raw.jsonl"                       2 FAILED "missing sequence numbers"
tr_ seq_dup                  "sed -n 10p out/ok/raw.jsonl >> out/seq_dup/raw.jsonl"   2 FAILED "duplicated sequence numbers"
tr_ zero_expected            "$T out/zero_expected manifest_json planned_closes '[]'" 2 FAILED "zero expected observations"
tr_ bad_manifest_offsets     "$T out/bad_manifest_offsets manifest_json offsets '[10]'" 2 FAILED "at least two offsets"
tr_ manifest_settle_nan      "$T out/manifest_settle_nan manifest rule_settle_s nan"  2 FAILED "rule settle must be finite"
tr_ manifest_gap_zero        "$T out/manifest_gap_zero manifest rule_gap_s 0"         2 FAILED "rule gap must be finite"
tr_ manifest_no_rule         "$T out/manifest_no_rule manifest rule_settle_s DEL"     2 FAILED "rule settle must be finite"
tr_ manifest_hours_inf       "$T out/manifest_hours_inf manifest hours inf"           2 FAILED "hours must be finite"
tr_ manifest_window_nan      "$T out/manifest_window_nan manifest window_s nan"       2 FAILED "slot window invalid"
tr_ manifest_clock_tol_nan   "$T out/manifest_clock_tol_nan manifest clock_step_tol_ms nan" 2 FAILED "clock step tolerance invalid"
tr_ manifest_is_list         "$T out/manifest_is_list manifest_replace '[]'"          2 FAILED "manifest.json structure invalid: not an object"
tr_ manifest_exinfo_text     "$T out/manifest_exinfo_text manifest_json exchange_info '\"x\"'" 2 FAILED "structure invalid: exchange_info"
tr_ raw_list_line            "$T out/raw_list_line raw_append '[]'"                   2 FAILED "fail the record schema .*not an object \(list\)"
tr_ raw_not_json             "$T out/raw_not_json raw_append '{oops'"                 2 FAILED "fail the record schema .*not valid JSON"
tr_ raw_seq_text             "$T out/raw_seq_text raw_set seq '\"5\"'"                2 FAILED "field seq missing or not a positive integer"
tr_ raw_recv_missing         "$T out/raw_recv_missing raw_set recv_ms DEL"            2 FAILED "field recv_ms missing"
tr_ raw_send_nan             "$T out/raw_send_nan raw_set send_ms NaN"                2 FAILED "field send_ms missing or not a finite number"
tr_ raw_mono_backwards       "$T out/raw_mono_backwards raw_set mono_recv_ms 0"       2 FAILED "monotonic clock runs backwards"
tr_ raw_kind_unknown         "$T out/raw_kind_unknown raw_set kind '\"other\"'"       2 FAILED "unknown kind"
echo "    Binance kline body schema (file AND seal rewritten, so only the body check can catch it)"
for op in not_array element_not_array row11 row13 close_nan price_text price_number trades_float trades_text closetime_wrong target_twice \
          close_underscore close_space close_unicode_digit ignore_object ohlc_bad; do
  tr_ body_$op "$T out/body_$op raw_body $op" 2 FAILED "fail the Binance kline schema \(BAD_RESPONSE"; done
echo "    unreadable files (a directory in place of the file; runs as root, so permission bits cannot be tested here)"
t   unreadable_manifest      "rm out/unreadable_manifest/manifest.json; mkdir out/unreadable_manifest/manifest.json" 2 FAILED "not readable: manifest.json not a regular file"
t   unreadable_raw           "rm out/unreadable_raw/raw.jsonl; mkdir out/unreadable_raw/raw.jsonl" 2 FAILED "not readable: raw.jsonl not a regular file"
t   unreadable_exinfo        "rm out/unreadable_exinfo/exchangeinfo-raw.json; mkdir out/unreadable_exinfo/exchangeinfo-raw.json" 2 FAILED "exchangeinfo-raw.json not a regular file"
t   unreadable_completed     "rm out/unreadable_completed/COMPLETED; mkdir out/unreadable_completed/COMPLETED" 2 FAILED "COMPLETED not a regular file"
echo "    STOPPED unreadable: the failure report itself must not crash (fail_now reads STOPPED)"
t   stopped_is_dir           "mkdir out/stopped_is_dir/STOPPED" 2 FAILED "STOPPED not a regular file"
has stopped_is_dir out/stopped_is_dir.analysis "STOPPED: \(present but not readable: not a regular file\)"
t   stopped_broken_symlink   "ln -s /nonexistent out/stopped_broken_symlink/STOPPED" 2 FAILED "STOPPED not a regular file"
t   stopped_not_utf8         "printf '\\xff\\xfe' > out/stopped_not_utf8/STOPPED" 2 FAILED "STOPPED unreadable: UnicodeDecodeError"
t   stopped_dir_plus_missing "mkdir out/stopped_dir_plus_missing/STOPPED; rm out/stopped_dir_plus_missing/raw.jsonl" 2 FAILED "STOPPED: \(present but not readable"
for n in stopped_is_dir stopped_broken_symlink stopped_not_utf8 stopped_dir_plus_missing; do
  ok $n "$(grep -c Traceback out/$n.analysis)" 0 no_traceback; done
t   raw_broken_symlink       "rm out/raw_broken_symlink/raw.jsonl; ln -s /nonexistent out/raw_broken_symlink/raw.jsonl" 2 FAILED "raw.jsonl not a regular file"
t   raw_not_utf8             "printf '\\xff\\xfe\\n' >> out/raw_not_utf8/raw.jsonl; python3 -I tamper.py out/raw_not_utf8 reseal" 2 FAILED "raw.jsonl not readable during the analysis"
echo "    found by the fuzz run: a forged huge seq once built range(1, seq) and exhausted memory; huge closes overflowed"
tr_ raw_seq_huge             "$T out/raw_seq_huge raw_set seq 9223372036854775808"      2 FAILED "missing sequence numbers"
tr_ manifest_close_huge      "$T out/manifest_close_huge manifest_json planned_closes '[9223372036854775807]'" 2 FAILED "planned_closes not hourly closes"
echo "    record and manifest consistency (v9)"
tr_ raw_open_ms_mismatch     "$T out/raw_open_ms_mismatch raw_set open_ms 0"            2 FAILED "open_ms 0 is not close_ms - interval"
tr_ manifest_window_other    "$T out/manifest_window_other manifest window_s 2.0"       2 FAILED "window_s is 2.0, but the method fixes it at 1.5"
tr_ manifest_early_tol_other "$T out/manifest_early_tol_other manifest early_tol_s 0.5" 2 FAILED "early_tol_s is 0.5, but the method fixes it"
tr_ manifest_clock_tol_other "$T out/manifest_clock_tol_other manifest clock_step_tol_ms 50" 2 FAILED "clock_step_tol_ms is 50.0, but the method fixes it"
tr_ manifest_min_share_other "$T out/manifest_min_share_other manifest min_valid_share 0.5" 2 FAILED "min_valid_share is 0.5"
tr_ manifest_window_huge     "$T out/manifest_window_huge manifest window_s 1e300"      2 FAILED "slot window invalid"
tr_ manifest_settle_huge     "$T out/manifest_settle_huge manifest rule_settle_s 1e300" 2 FAILED "rule settle must be finite and in \(0, 600\]"
tr_ manifest_hours_huge      "$T out/manifest_hours_huge manifest hours 1e300"          2 FAILED "hours must be finite, > 0 and <= 168"
tr_ manifest_closes_gap      "$T out/manifest_closes_gap manifest_json planned_closes '[1796547600000, 1796554800000]'" 2 FAILED "not consecutive hourly closes"
tr_ manifest_offsets_201     "$T out/manifest_offsets_201 manifest_json offsets '[$(seq -s, 0 200)]'" 2 FAILED "at most 200 offsets"
PRODM="manifest_json offsets '[$(seq -s, 0 60),120,300,600]'; \$T OUT manifest rule_settle_s 30; \$T OUT manifest rule_gap_s 15"
prodm() { echo "$T out/$1 ${PRODM//OUT/out/$1}"; }   # default offsets and rule written into a copy (mock base kept)
tr_ manifest_defaults_mock_base "$(prodm manifest_defaults_mock_base)" 1 INCOMPLETE "^METHOD: TEST \(not the production source and method: base 'http://127.0.0.1"
has manifest_defaults_mock_base out/manifest_defaults_mock_base.analysis "^METHOD: TEST.*base" 
tr_ manifest_production      "$(prodm manifest_production); $T out/manifest_production manifest_json base '\"https://fapi.binance.com\"'" 1 INCOMPLETE "^METHOD: PRODUCTION \(source https://fapi.binance.com"
tr_ manifest_prod_but_symbols "$(prodm manifest_prod_but_symbols); $T out/manifest_prod_but_symbols manifest_json base '\"https://fapi.binance.com\"'; $T out/manifest_prod_but_symbols manifest_json symbols '[\"BTCUSDT\"]'" 1 INCOMPLETE "^METHOD: TEST.*symbols \['BTCUSDT'\]"
tr_ raw_wall_step            "$T out/raw_wall_step raw_shift_wall 1000"               1 INCOMPLETE "CLOCK_STEP"
echo "  documented limit: a forger who rewrites a file AND its seal passes the local check; only the independently recorded hash shows it"
tr_ forged_resealed          "$T out/forged_resealed raw_close 110.5"                 0 PASS ""
h1=$(sha256sum out/forged_resealed/raw.jsonl | cut -c1-64); h0=$(sha256sum out/ok/raw.jsonl | cut -c1-64)
ok forged_resealed "$([ "$h1" != "$h0" ] && echo differs || echo same)" differs vs_recorded_hash; echo "    forged ${h1:0:16}... vs independently recorded ${h0:0:16}..."
python3 -I $P analyze --out out/does_not_exist > out/does_not_exist.analysis 2>&1; AR=$?; expect does_not_exist - 2 FAILED "does not exist"

echo "=== fuzz: 600 random mutations of copies of out/ok (resealed), memory capped at 3 GB: analyze must never crash"
(ulimit -v 3000000; timeout 600 python3 -I fuzz_analyze.py $P out/ok 600 7) > out/fuzz.txt 2>&1; FZ=$?
sed 's/^/    /' out/fuzz.txt | head -3; ok fuzz $FZ 0 rc

echo "=== fuzz of the run parameter checks: 400 random --hours/--offsets/--rule values; closed local port, no Binance"
(ulimit -v 3000000; timeout 600 python3 -I fuzz_run.py $P 400 3) > out/fuzz_run.txt 2>&1; FR=$?
sed 's/^/    /' out/fuzz_run.txt | head -3; ok fuzz_run $FR 0 rc

echo
echo "TOTAL: $N assertions, $F failed"
[ $F -eq 0 ]
