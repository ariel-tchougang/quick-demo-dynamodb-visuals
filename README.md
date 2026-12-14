# Demo — DynamoDB, visually (M07 + M08)

> 🇫🇷 French version: [README-fr.md](./README-fr.md)

**Online:** <https://ariel-tchougang.github.io/quick-demo-dynamodb-visuals/> (GitHub Pages, the same page; it still works offline from a copy).

**Budget: up to 10 minutes per slot**, made of 3–4 minute scenes picked on the day from a menu
of twelve, plus an overview page. Made for modules 7 and 8 (Amazon DynamoDB) of **Developing on
AWS**, next to the live demos: this page is what you show when the point needs a picture — or
when the live demo can't run.

**The point:** *in DynamoDB, the keys you choose decide what every request costs — in capacity,
in latency, in throttling. Everything else on this page is a consequence of that.*

**No AWS account, no network, no install.** A static page: double-click `index.html`. Every
number comes from a small engine in the page (`assets/engine.js`) that applies the DynamoDB
rules — 4 KB / 1 KB rounding, 1 MB pages, partition ceilings, burst, adaptive capacity,
on-demand's 2× rule — so when the room asks "and with 2 million items?", the answer is
computed, not scripted.

---

## Why this one

The deck states the rules — 4 KB, 1 MB, 10 GB, 1,000 WCU — one slide at a time. What it can't
do is show them **colliding with an access pattern**: the audit log keyed on the date that was
fine on Friday, the GSI that throttles the table, the filter that saved nothing, the revoked API
key that DAX keeps serving for five minutes, the one stream record that blocks its shard for a day.

Every scene shows the same three things: the data (partitions, replicas, a day of traffic), the
bill (RCU/WCU, dollars, throttled requests) and the call (`boto3`, with the parameter that
matters).

---

## Pre-flight (the day before)

1. Open `index.html` **in the browser and on the machine you'll project from**. Windows 10's
   emoji font lacks a few recent glyphs; the page avoids them, but check once.
2. Pick the theme for the room: **day mode** for bright rooms and weak projectors, night mode
   otherwise (🌙/☀️ top right). Language: EN/FR top right. Both choices are remembered.
3. Zoom to 110–125% (`Ctrl +`) if the room is deep. The layout holds down to 1280 px wide.
4. Decide your path (below), and press **R** on each scene you'll use to start from defaults.
5. **Check the prices** in `assets/engine.js` (`PRICES`, us-east-1 list prices, last checked
   2026-09) against the DynamoDB and DAX pricing pages if you plan to quote dollars.
6. Copy the folder to a USB stick: it is the demo *and* its fallback.

Keyboard: `←` `→` pages · `1`…`9`, `0` jump to scenes 1–10 (scenes 11–12: `→` from 10) · `Home`
overview · `Enter` run · `R` reset. Direct links: `index.html#gsi`. Screenshot mode:
`index.html?run=1&lang=fr&theme=dark#modes`.

---

## The overview page

Open on it at **M07/07-08**, where the deck compares relational and non-relational. It carries
the "save some of you three days" segment from the module runbook — **when DynamoDB is the wrong
choice** — then the scene menu and the numbers to remember (4 KB, 1 KB, 400 KB, 1 MB,
3,000/1,000, 10 GB, 5/20, 300 s, 2×). Read the four cases aloud; don't paraphrase them.

---

## The menu

Every scene starts from a default that is **already the interesting case**: press Enter first,
then follow the click path.

| # | Scene | Slides | Min | Click path from defaults | What to say |
| --- | --- | --- | --- | --- | --- |
| 1 | **Keys** | M07/14 | 3 | Run → items land by `hash(userId)`, sorted by `ts`; the `BETWEEN` reads 2 items. Sort key → *none* → **13 of 18 events silently replaced**. PK `date` → 16 lost. Then read → *by a non-key attribute* → `ValidationException`. | "Where an item lives, in what order. A Query can only ask `=` of one and a range of the other." |
| 2 | **Key design** ⭐ | M08/08 | 4 | Run → `PK = date` at 2,000 writes/s: **1,000 writes/s rejected**, one red bar. Rate → 500: it works ("fine on Friday"). Back to 2,000, design → `date#shard` → green, "last minute" is now ten Queries. Design → `userId` → question 1 costs 5 RCU instead of 5M. | "No design answers everything. Key the frequent question, index the rest, and never put every write behind one key." |
| 3 | **Consistency** | M07/15, M08/10 | 3 | Run → **the revoked key is accepted once** (stale read on replica b). Strong → 0 stale, RCU 6 → 12. Tick "leader unreachable" → **HTTP 500s**. Back to eventual, tick "through a GSI", strong → `ValidationException`. | "Eventual is usually right and half the price. Strong where a stale answer is a bug — and it's not available on a GSI." |
| 4 | **RCU / WCU** | M07/15-16 | 3 | Run → GetItem 4.1 KB: **2 blocks, 1 RCU eventual / 2 strong**. Size → 3.9: half. Operation → Query, N 100, size 0.2 KB → **2.5 vs 50** for BatchGetItem. BatchWriteItem, N 100 → `ValidationException` (max 25). | "Always rounded up. A Query rounds once; a batch rounds every item. RCU is a reservation, RRU a receipt — same unit." |
| 5 | **On-demand vs provisioned** ⭐ | M07/16, M08/10 | 4 | Run → flash sale, auto scaling: the zoom shows the staircase, **1.2M writes throttled**. Mode → on-demand: **2.8M throttled** (2× previous peak). Tick pre-warm → 0. Traffic → dev table: on-demand $0.16/day vs $23.40 fixed. | "Provisioned is a reservation, on-demand a receipt. Neither absorbs a 10× spike from cold for free." |
| 6 | **Burst & adaptive** | M08/10 | 3 | Run → one big tenant: burst hides it for 87 s, then **P1 throttles with the table at 80 %**. Tick adaptive → green. Situation → hot key: still red with everything on. Tick shard → green. | "You don't turn these on — they're there. They forgive spikes and skew, not a bad key." |
| 7 | **LSI** | M07/17-18 | 3 | Run → filter: **2,000 items read for 12**, 200 RCU. Index → LSI (KEYS_ONLY): 6.5 RCU, **6 of them fetches**. Projection → INCLUDE: 0.5. User → `ci-bot` → `ItemCollectionSizeLimitExceededException`. Tick "add it now" → `ValidationException`. | "A second sort order inside the key. Decided at creation, paid from the table, capped at 10 GB per key value." |
| 8 | **GSI** ⭐ | M07/19, M08/09 | 4 | Run → `PK = result`: **the table rejects 999 writes/s because of the index**. Index → sparse GSI: green, 1 index write/s. Question → resource history, good GSI, capacity 500 → back-pressure again. Strong → `ValidationException`. | "An index is a copy, and you pay for the copy. High-cardinality or sparse, enough capacity, eventual only." |
| 9 | **Query vs Scan** ⭐ | M08/30-33 | 3 | Take the bet first (2×? 10×? 100×?). Run → **500× the capacity** for the same 400 items. Tick `ProjectionExpression` → unchanged. Operation → Limit=100 → **page 1 empty, 2,000 calls**. Table → 2M items, Query → doesn't move. | "The filter runs after the read. You paid for every item it threw away." |
| 10 | **Parallel scan** | M08/33 | 3 | Run → 16 segments: 12 min instead of 68 — **64 % of production reads throttled**. Tick rate-limit → 14 min, 0 %. Method → export to S3: 0 RCU. | "Faster by spending capacity faster. Same total. Or don't scan production at all." |
| 11 | **DAX** | M08/46-48 | 4 | Run → 20,000 lookups/s: **99 % hits, 4 ms → 0.43 ms, $108 → $20/day**. Lookups → 200/s: DAX costs ~23× what it saves. Strong → everything bypasses it. Revoked by an admin tool → **the key works for up to 5 min**. | "Microseconds and fewer table reads — for nodes by the hour, eventual reads only, and a TTL you must choose." |
| 12 | **Streams** | *to pin* | 4 | Run → one record crashes the function: **shard 1 stuck, 4 of 8 revocations propagated**, iterator age climbing until the record is 24 h old. On error → retry 2 + SQS: the shard moves, but **9 good records skipped**. → `ReportBatchItemFailures` + bisect: only the bad record goes to the destination. View → `KEYS_ONLY`, tick the filter → **zero invocations, no error**. | "The table's change log, in order, for 24 hours. Decide what a failing record does *before* it blocks the shard." |

### Suggested paths

| Slot | Path | Total |
| --- | --- | --- |
| **M07 key concepts** (slides 11–19) | Overview (wrong choice) → 1 → 4 → 7/8 (one of the two) | 10–12 min, across the section |
| **M08 designing tables** (after the audit-log exercise) | 2 → 8 | 8 min |
| **M08 reads** (if the live Query/Scan duel can't run) | 9 → 10 | 6 min |
| **M08 capacity** (around the live throttling demo) | 5 → 6 | 7 min |
| **DAX** (M08/46-48) | 11 | 4 min |
| **Streams** (M08, or with Lambda event sources in M09) | 12 | 4 min |
| Room new to NoSQL | Overview → 1 → 3 → 9 | 10 min |

---

## Minute by minute (M08 designing tables, after the exercise)

| Min | Screen | Say |
| --- | --- | --- |
| 0:00 | Scene 2 (press `2`), defaults | "Someone proposed `PK = date`. Let's give it Monday morning." Enter. |
| 0:30 | One red bar, 1,000 writes/s rejected | "The table can do far more. One partition can't. Retries add latency, not capacity." |
| 1:30 | Rate → 500, Enter | "That's why it was fine on Friday." |
| 2:00 | Back to 2,000, design → `date#shard`, Enter | Green. Point at "Query ×10": "read complexity bought write throughput." |
| 3:00 | Design → `userId`, Enter | Question 1 is now a 5 RCU Query; questions 3 and 4 are red. "So we index them." |
| 4:00 | Scene 8 (press `8`), Enter | "The tempting index: `PK = result`." The table rejects writes — *because of the index*. Let it sit. |
| 5:30 | Index → sparse GSI, Enter | "Only failures carry the attribute: one write a second, a tiny index." |
| 6:30 | Question → resource history, good GSI, capacity → 500, Enter | "Good keys, stingy capacity: back-pressure again. Check your GSIs' metrics." |
| 7:30 | Read consistency → strong, Enter | `ValidationException`. "Eventual only." |
| 8:00 | Back to the slides | "An index is a copy, and you pay for the copy." |

## Cut order

1. Scene 8's capacity variant — say it instead.
2. Scene 2's sharding step — keep the red bar and the "fine on Friday" step.
3. Everything after the first GSI banner.

## Fallback

- The page itself has no dependencies: if the projector machine fails, open it from the USB
  stick on any laptop.
- Pre-generated screenshots of the overview and every scene, already played, in `fallback/en/`
  and `fallback/fr/` (default controls). Regenerate after a change with
  `powershell -ExecutionPolicy Bypass -File .\make-fallback.ps1` (add `-Theme dark` for night
  mode, `-Only gsi,dax` for a few pages), or, on Linux, macOS or Git Bash, `./make-fallback.sh`
  (`--theme dark`, `--only gsi,dax`). Both need Chrome, Chromium or Edge;
  `BROWSER=/path/to/chrome` picks one explicitly.

---

## Questions you'll get

**"Are these numbers real?"** The rules are: rounding, page size, partition ceilings, burst,
adaptive capacity, the 2× on-demand rule, LSI/GSI limits, error messages. The latencies (4 ms for
DynamoDB, 0.4 ms for a DAX hit, 60 ms per 1 MB page), the replica lags and the worker
throughput are illustrative. Prices are us-east-1 list prices — check before quoting. For your
own numbers: `ReturnConsumedCapacity="TOTAL"` and CloudWatch.

**"Does a bad partition key make DynamoDB slower?"** Not one request: it stays in single-digit
milliseconds. What degrades is *your* latency — throttled requests retried with backoff, and
questions answered by Scans that page through gigabytes (scene 2).

**"Can I turn burst or adaptive capacity on?"** No — both are always on, at no cost, for every
table and GSI. You don't use them, you avoid depending on them. Burst is best effort; adaptive
can't lift a partition above 1,000 WCU / 3,000 RCU.

**"Does on-demand ever throttle?"** Yes: above twice the previous peak within 30 minutes, above
a configured maximum, or above a partition's ceiling. For a known launch, pre-warm the table
(warm throughput, one-off charge).

**"Why is the GSI throttling my table?"** In provisioned mode, a table write that must be
propagated to an index whose capacity — or whose hottest key — can't take it is rejected. Watch
the GSI's `WriteThrottleEvents`, not only the table's.

**"How many GSIs can I have?"** 20 per table by default (a quota you can ask to raise); 5 LSIs,
fixed.

**"Does DAX reduce eventually consistent reads?"** It serves them from memory, so they stop
reaching the table — that's the saving. Strongly consistent reads always go through to
DynamoDB, uncached. Writes through DAX update the item cache but not the query cache.

**"Does the stream cost table capacity? Is processing exactly once?"** No capacity: stream
reads don't consume the table's RCU, and Lambda's polling of the stream is free. Each change
appears in the stream exactly once, but Lambda delivers *at least* once (retries) — make the
function idempotent. Need more than 24 h of retention or many consumers? Kinesis Data Streams for
DynamoDB.

**"What does the on-failure destination receive?"** For stream sources, metadata about the failed
batch (shard, first and last sequence numbers) — not the records. You replay them from the stream,
so within the 24 h.

**"Is the stale read on scene 3 realistic?"** The mechanism is: three copies, a write
acknowledged on two, an eventual read from any. AWS only commits to copies being consistent
"usually within a second"; the 8 ms / 45 ms lags on screen are there to make it visible.

**"Why not just use Scan for the dashboard?"** Scene 2's tile: run a full Scan every minute and
it's ~$900 a day on-demand — and the reads compete with production. Export to S3 and use Athena
(overview page, "your questions are analytical").

---

## Going further

- [aws-dynamodb-features-demo](https://github.com/ariel-tchougang/aws-dynamodb-features-demo) — 14 scenarios against real tables, including
  the Query/Scan duel, backoff and auto scaling.
- AWS docs: *Read/write capacity mode*, *Best practices for designing partition keys*, *Best
  practices for secondary indexes*, *DAX consistency models*.

---

## License

MIT, see [LICENSE](./LICENSE).
