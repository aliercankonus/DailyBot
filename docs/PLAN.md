# Plan

Hedef: önce para kazandıran bir stratejiyi kanıtlamak, sonra onu borsa ile senkron çalışan sade bir motorla işletmek. Her faz bir **geç/kal kapısıyla** biter; kriter tutmazsa sonraki faza geçilmez.

Kararlar: TypeScript, Binance USDⓈ-M Futures (long + short, isolated margin, one-way mode), Hostinger VPS üzerinde Docker Compose, 4h zaman dilimi ile başlangıç.

## Faz 0: Eski sistemi güvenceye al
- [ ] Binance hesabında eski bottan kalan açık emirleri ve pozisyonları elle kontrol et; asılı SL/TP emirlerini iptal et.
- [ ] Eski Supabase projesinde `risk_parameters.is_trading_enabled=false` yap, cron'ları kapat.
- [ ] Eski API anahtarlarını Binance'te sil; yeni bot için ayrı anahtar oluştur (yalnızca Futures izni, çekim kapalı, VPS IP'sine kısıtlı).

**Kapı:** hesapta bilinmeyen emir veya pozisyon yok.

## Faz 1: Stratejiyi kanıtla
- [x] Gelecek verisi sızdırmayan backtest (sonraki mumun açılışında giriş, high/low ile stop, komisyon + kayma + funding).
- [x] Aday strateji A: trend kırılımı (Donchian 20 + EMA 50/200 filtresi + ATR stop ve trailing stop).
- [x] VPS'te 2021'den itibaren 4h ve 1h veri indirildi (`research` servisi).
- [x] Aday A backtest edildi: kabul kriterlerini GEÇEMEDİ (bkz. `PROGRESS.md`).
- [x] Aday B (1h pullback, 4h trend filtresi) ve C (1h ortalamaya dönüş) eklendi; her biri 6 parametre.
- [ ] B ve C backtest sonuçları `PROGRESS.md`'ye yazılır: `npm run backtest -- --strategy pullback|meanrev --split 2025-01-01 --robustness`.

**Kapı (yalnızca out-of-sample):** ≥ 100 trade, Profit Factor ≥ 1,3, beklenen getiri ≥ 0,3R, maksimum düşüş ≤ %20, ±%20 parametre değişiminde sonuç çökmüyor. Hiçbir aday geçmezse **dur**; motoru canlıya almak para kaybettirir.

## Faz 2: Motor (kod hazır, doğrulama bekliyor)
- [x] Aynı strateji kodu backtest ve canlıda.
- [x] En fazla 8 gate (`src/risk/gates.ts`).
- [x] Stop mesafesinden pozisyon boyutu; likidasyon fiyatı stop'un ötesinde kalacak şekilde kaldıraç.
- [x] Deterministik client id (çift giriş yok), giriş sonrası anında reduce-only stop, stop konamazsa piyasadan kapat.
- [x] Her dakika mutabakat: borsada kapanan pozisyon kaydedilir, eksik stop yeniden konur, bilinmeyen pozisyonda kill switch.
- [x] Günlük zarar limiti, maksimum düşüşte otomatik kill switch, Telegram bildirimleri.
- [x] Paper modu (gerçek piyasa verisi, simüle hesap), Postgres, read-only API.
- [ ] Dashboard (React; API'yi okur). Eski projedeki uygun bileşenler taşınacak.

**Kapı:** testler geçiyor, testnet'te uçtan uca emir akışı doğrulandı (aşağıda).

## Faz 3: Testnet ve paper (4–8 hafta)
- [ ] Testnet'te doğrula: `BINANCE_STOP_API=algo` mı `legacy` mi çalışıyor; giriş, stop, trailing stop, stop tetiklenmesi, mutabakat.
- [ ] Ardından `MODE=paper` ile canlı veride çalıştır.
- [ ] Her hafta aynı dönemin backtest'ini çalıştırıp canlı sinyallerle karşılaştır.

**Kapı:** sinyaller backtest ile ≥ %90 örtüşüyor, veritabanı ile borsa arasında sıfır uyumsuzluk, en az 30 trade.

## Faz 4: Küçük sermayeyle canlı
- [ ] Kaybetmeyi göze alabileceğin tutar (ör. 200–500 USDT), `RISK_PER_TRADE=0.005`, `MAX_LEVERAGE=3`.
- [ ] İlk 2 hafta her gün Binance işlem geçmişi ile dashboard karşılaştırılır.
- [ ] Sermaye ancak 50+ canlı trade sonrası metrikler backtest bandındaysa artırılır.

## Kurallar
- Yeni gate yalnızca bir gate silinirse eklenir (en fazla 8).
- Strateji veya parametre değişikliği backtest'siz yapılmaz.
- Canlı sonuç kötü diye panikle parametre değiştirilmez; önce örneklem büyüklüğüne bakılır.


## Future Phase: AI Engineering Manager / Multi-Agent Workflow (PARKED — AFTER R0)
This phase is deliberately outside the current execution scope. Start only after R0 is formally closed and the owner-ordered reliability work has been addressed.

### Design decisions
- **Reuse before build:** evaluate maintained, ready-made Claude Code plugins/skills/agents and established orchestration frameworks. Initial candidates: Anthropic Feature Development, Code Review, PR Review Toolkit, Security Guidance, and Superpowers. These are evaluation candidates, not dependencies already installed or selected. Verify permissions, maintenance, compatibility, licensing, and overlap before adoption.
- **Preserve DailyBot assets:** inspect and reuse the existing eng-manager, code-reviewer, test-reviewer, security-reviewer, finding-verifier, and diff-scout agents and their delegation, context-handoff, review, and security skills. Follow the existing agent-patterns bootstrap conventions. Add agents only for demonstrated gaps.
- **Choose the runtime after a small benchmark:** compare Claude-native orchestration/Claude Agent SDK with OpenAI Agents SDK for TypeScript and other suitable maintained options. Evaluate persistence/state, tool access and permission boundaries, handoffs, retries, traceability, cost, and operational complexity. Do not pre-commit to a runtime before this evaluation.
- **Minimal custom layer:** build only DailyBot-specific Engineering Manager workflow, repository integration, state/approval handling, and missing adapters that ready-made components do not provide.

### Proposed responsibilities
1. Engineering Manager: break down approved engineering goals, plan and delegate tasks, coordinate specialists, track dependencies and acceptance criteria, consolidate evidence, and make the final technical merge-readiness decision.
2. Specialist agents, selected from existing and verified ready-made components: planning, implementation, test authoring/execution, code review, security review, and independent finding verification. Avoid redundant roles and duplicate reviews.
3. All work must be auditable: task brief, branch/diff, test evidence, review findings, verifier disposition, and Engineering Manager merge decision.

### Authority and approval model (OWNER DECISION)
- **Merge:** the AI Engineering Manager owns the final engineering decision on whether a change is ready to merge, subject to repository protections and mandatory CI/status checks. If later configured with merge permission, it may execute that approved merge. A merge decision is not a deployment decision.
- **Deploy:** reserved exclusively to the human owner. Every deployment requires the owner's explicit approval for that deployment. The Engineering Manager and all other agents/workflows must not deploy or alter VPS/production runtime or configuration.
- **Real-money trading:** reserved exclusively to the human owner. Only the owner may explicitly authorize enabling or operating real-money execution and any associated capital/risk decisions. No agent may place real-money orders, enable real-money mode, or infer authorization from a merge, CI result, previous approval, or roadmap entry.
- **Default-deny controls:** no production/deploy credentials or real-money trading credentials available to coding agents; separate capabilities and approvals; no autonomous changes to risk limits, strategy parameters, exchange permissions, or capital allocation; fail closed on ambiguous or conflicting evidence.

### Sequence and acceptance gates
1. Close R0 with its measured VPS result, finality assessment, and documented disposition.
2. Complete/resolve the existing owner-ordered final-candle, accounting, backup/restore, and forward-validation gates before broadening scope.
3. Run a small non-production pilot on an isolated branch/repository using synthetic or otherwise safe test tasks.
4. Compare the ready-made plugins/skills and orchestration candidates against a written scorecard; adopt only maintained, compatible components with acceptable permissions.
5. Demonstrate reliable task handoff, bounded tool permissions, reproducible tests, independent review, finding verification, durable audit records, and safe failure/retry behavior.
6. Demonstrate that merge readiness can be decided by the Engineering Manager while deploy and real-money actions remain technically inaccessible without explicit owner approval.
7. Only then consider wider rollout. No production deployment or real-money operation is authorized by this plan.

**Current status:** planned/parked; no plugin installed, no orchestration SDK selected, no multi-agent implementation started, and no deployment or real-money authority delegated.
