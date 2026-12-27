# Engine performance and reliability review

**Historical benchmark.** The streamed row cache and resource-retirement changes from this review are integrated; the separately proposed shared lifecycle patch remains a dated fixture, not an instruction to reapply it. The following measurements belong only to the immutable baseline/candidate recorded below, not current performance. The newer city gate path has different controls.

## Immutable inputs

| Role | Commit |
|---|---|
| Baseline main | `bf0ead4b1171834dcc65f8614f4284aa3c3ad4f6` |
| Archived visual branch `review/nyc-graphics-pass2` | `81f54ca7f710c75e2f45e2e004737e8879676e34` |
| Independently reviewed geography branch | `db7d595fa9b9165fabb0010d8bc355ea9be0aa4f` |
| Original engine checkpoint | `770198955f324c67171721228f4061ef7a304853` |
| Tested engine candidate | `2f13b001c354b274599eeb3298485ff80441f53f` |

No generated geographic data, art assets, weather, renderer settings or licensing files were changed. The tested candidate tree is `f21167179f061b48ed01d0f50948ae54b4d21e0d`.

## Changes, evidence and limits

- **Row streaming:** bounded 12-second fetch, declared/actual response size, valid byte ranges, gzip decoded-size bound, retry on transient/corrupt data; immutable per-member or per-row LRU at 4 MiB (was 8 MiB full rows only). Coalesce in-flight identical members, learn 206/200 capability, and never preserve duplicate slice and full-pack cache entries. Failed decoded member is invalidated and next network request revalidates the HTTP cache. Decoded tiles remain managed by the existing city owner; no source data is changed.
- **Resource retirement:** dispose batch geometry and renderer object state on eviction; hold at most 24 rendered bindings or 6 MiB estimated CPU arrays for up to 5 seconds to bridge transitions. Release when shared material is drawn again or disposed. No detail reduction. No claim that GL object counts equal exact GPU memory or hardware frames per second.
- **Route recovery:** if the city code split fails to load, offer a retry without altering authorization. Existing WebGL fallback and quality options stay intact.
- **Shared lifecycle:** `scripts/engine-qa/coordination.patch` contains an intentionally unapplied proposal for `src/nyc/main.ts`: authorized collision-critical prefetch during renderer startup, a bounded startup deadline with late renderer retirement, visible interruption/retry, suspend-aware scheduling and Auto-only hysteresis/cooldown. `session-policy.ts` has focused regression tests but does not affect the shipped candidate until primary coordinates the patch. The explicit Detail setting remains unchanged. Do not apply to a divergent shared file without review.
- **Asset/bundle audit:** same 155 files and same 6,267,257-byte public NYC data, same asset geometry/textures, no byte-identical duplicate files, and no offline source, test or docs files bundled. Existing splash/city dynamic imports already split the route; no speculative deletion or heavy runtime dependency. Baseline 17,022,623 bytes, candidate 17,025,871 (+3,248 bytes, 0.019%); JS gzip estimate 724,672 → 725,888 (+1,216). Largest chunks are weather/runtime; preserving ownership is preferable to another pipeline. Build audit measures files, not actual network compressed payload for every route.

## Reproduce

From the candidate (Node 24, Python 3.12; isolated clean checkouts and no real PIN):

```sh
BASE=bf0ead4b1171834dcc65f8614f4284aa3c3ad4f6
CANDIDATE=2f13b001c354b274599eeb3298485ff80441f53f
git worktree add --detach /tmp/engine-base "$BASE"
git worktree add --detach /tmp/engine-candidate "$CANDIDATE"
(cd /tmp/engine-base && npm ci --no-audit --no-fund)
(cd /tmp/engine-candidate && npm ci --no-audit --no-fund)
mkdir -p /tmp/engine-evidence
node scripts/engine-qa/build.mjs /tmp/engine-base "$BASE" /tmp/engine-evidence/base.json
node scripts/engine-qa/build.mjs /tmp/engine-candidate "$CANDIDATE" /tmp/engine-evidence/candidate.json
(cd /tmp/engine-candidate && npm test)
python -m unittest discover -s scripts/engine-qa -p test_compare.py -v
# Install only into an isolated test Python environment, not the game dependencies.
python -m pip install playwright==1.62.0 Pillow==13.0.0
python -m playwright install chromium
python scripts/engine-qa/run_suite.py \
  --baseline-dist /tmp/engine-base/dist --baseline-build /tmp/engine-evidence/base.json \
  --candidate-dist /tmp/engine-candidate/dist --candidate-build /tmp/engine-evidence/candidate.json \
  --output /tmp/engine-evidence/runs --ranges --loops 2
```

`--modes city estate touch failure soak` (default); `--ranges` serves real partial requests; omit it for whole-pack fallback. `bench.py --hardware` explicitly requests available hardware; record the renderer string before interpreting any timings. `CHROME` optionally selects an installed Chromium. Each route uses a fresh browser context and loopback server with external requests and WebSockets blocked, a synthetic game-verification fixture, a seeded daytime profile, and no real PIN, account session, or telemetry. Camera screenshots, server body bytes and per-stage statistics are emitted to the output directory. Route jumps use the real city place selector; keyboard movement and mouse turns exercise the existing movement path. The manual-only `engine-qa.yml` workflow runs these same immutable build/tests without deploying. It has not been dispatched; GitHub requires a dispatch workflow on the default branch. Do not enable it until primary integration.

## Budgets and integration

- Fail functional checks, incomplete routes, page crashes, unexpected page errors, missing optional-data fallback, and deterministic unit regressions; report baseline failures distinctly. Assert settled resident tile cap (7 reduced, 9 mobile Detail, 16 desktop Detail), and known compressed row/detail cache maximum 4 MiB each. Trace upload/compile counts, interval/timer/worker counts and post-GC heap. Repeat identical routes; investigation is warranted for retained GL object growth, repeat row downloads or missing geometry. Do not gate CI on exact software-rendered frame times. Require same-camera screenshots at maximum Detail; inspect pixel changes rather than blindly reducing visual quality. Software-renderer timings and buffer-byte estimates are diagnostics, not hardware FPS or VRAM.
- Integrate the audited code commits in order, inspect the exact changed paths, run the full test suite and build, then run the harness on the combined current main. Apply the separately staged lifecycle patch only after shared-file owners confirm compatibility; re-run all scenarios especially context loss, startup timeout and resume. On a regression revert only the corresponding isolated code commits, not the archived graphics or geography commits. No changes to main or deployment are performed by this review.

## Measured results (immutable public revisions, loopback)

Chromium 158.0.8127.0, 640×360, WebGL2 ANGLE Vulkan SwiftShader software renderer. The actual candidate and baseline passed the two-cycle soak; both also passed the prior whole-row `200` route at the original checkpoint. `scripts/engine-qa/evidence/` contains build receipts, machine-readable run records and lossless screenshot evidence. The initial benchmark was performed with the original checkpoint harness; the range comparison uses the improved v2 probe on both sides. Both matched 640×360 screenshots are **byte-identical** across baseline, checkpoint and final candidate (0/230,400 differing pixels each). Store a single shared copy of each, not duplicate binaries:

- `detail.png` Charles Street, maximum Detail: SHA256 `390f209b4b2fadb0509d90ccc02577b1cd0d3851fca34fb7f50ea345b8e9cfcc`; 153 draws, 556,005 triangles, both versions.
- `midtown.png` Times Square, Performance: SHA256 `356a9039e65d75a4003faf4323c44dd8b97653bc5f4a663ac9febdb2954a1288`; 80 draws, 178,922 triangles, both versions.

| Range-enabled, same route | Baseline | Candidate | Change |
|---|---:|---:|---:|
| Row HTTP requests | 58 | 23 | −60.3% |
| Row body bytes | 853,304 | 346,702 | −59.4% |
| All served body bytes | 3,948,677 | 3,445,323 | −12.7% |
| Live WebGL buffer objects, second return | 953 | 363 | −61.9% |
| Live WebGL buffer objects, after turns | 1,036 | 446 | −57.0% |
| Estimated live WebGL buffer bytes, after turns | 18,387,468 | 18,221,732 | −0.9% |
| Live program objects, after turns | 40 | 25 | −37.5% |
| Measured JS heap after explicit GC | 18,866,228 | 14,903,836 | −21.0% |
| Cumulative shader compiles, after turns | 101 | 113 | +11.9% |
| First observed draw stage, ms | 27,423 | 39,107 | +42.6% |
| Complete route elapsed stage, ms | 132,423 | 137,777 | +4.0% |

After the first visit to the three rows, repeat traversal added **35 requests** on baseline and **zero** on candidate. At the two consecutive return checkpoints the candidate held 363 buffers each time while baseline grew from 815 to 953; the candidate's estimated bytes stayed at 17,246,792. The lower live object count is not a claim that GPU memory fell by the same percentage. The software timing was mixed: later repeated return submission p95 improved (1,934→1,233 ms) but initial draw got worse; overall route still slower. No general speed/FPS gain claimed. Shader recompilation trade-off and first-render performance require real hardware profiling. The rendering geometry, draw counts and screenshots are unchanged at the matched camera stages; no quality downgrade or change to geographic data was used. Two repeated cycles do not prove indefinite leak freedom.

Tests: original checkpoint 658/658; candidate source tree 661/661 Node tests plus 4/4 comparator unit tests; production build passed including TypeScript. The archived visual commit and geography branch are independent. Local `git apply --check` passed for the deferred lifecycle patch; it remains unapplied.

Candidate recovery route: all 8 checks passed (unauthorized direct city entry redirected; an injected city-code request failure and an injected inventory failure exposed retry; optional coverage asset interruption preserved the loaded city; deliberately rejected WebGPU adapter selected WebGL2; explicit WebGL context loss exposed reload; Detail rendered; zero page errors). The test used an actual forced adapter failure, not functioning native WebGPU.

Candidate mobile-emulation route: all 5 checks passed (Detail geometry loaded, CDP touch movement changed position, landscape-to-portrait resize, explicit CDP frozen/active lifecycle resume with continuing draw serial and Detail retained, no page errors). The mobile test starts at 480×360 and resizes to 360×480; the recorded requested viewport refers to the CLI settings, not the forced touch width. This is desktop Chromium emulation, not Android/iOS physical-device verification.

The final comparator adds two deliberately tolerant, evidence-derived warm-route gates when both settled repeat cameras, draw counts, triangle counts and residency match: no more than 2 additional row requests and 64 additional live GL buffers between the first and last repeat visits. On recorded v2 evidence baseline exceeds both (+14 requests, +138 buffers) while candidate passes both (+0/+0). Missing or different camera/geometry is not treated as a timing comparison; existing functional gates remain. The fifth Python comparator test explicitly verifies both regression cases and the non-comparable camera case. These are workflow-scoped diagnostics, not a claim about arbitrary cross-city travel or physical GPU memory.

Hardware limit: the test environment exposed no `/dev/dri` render devices. Native WebGPU performance, physical phone thermals/memory, long-session hardware GPU driver behavior and high-refresh display pacing remain unverified. The bounded manual workflow provides a repeatable next validation. Existing collision regression tests cover swept movement and building boundaries; actual browser movement, gate entry and rapid turns exercise the player path, rather than claiming exhaustive street-by-street collision validation.

Candidate estate route: **passed under the normal, unmodified animation clock**. It loaded the actual Mansion at (18, 1.6, 27.64), captured `mansion.png` (SHA256 `b2808190b5f21b281473caabc8564640b0db7cc558781dff7e1d4e4ee6e3ab9c`), walked backward using keyboard input through the actual gate to the city, waited for genuine NYC rendering, and exercised the built-in return link. It returned to (18, 1.6, 25) and cleared the city entry marker. No page errors. This is a candidate-only Mansion screenshot, not an asserted before/after Mansion pixel comparison. The two matched urban screenshots serve that comparison. The synthetic test account fixture was only in a disposable loopback browser; no real PIN or production state was used. Optional `--skip-estate-shot` and `--walk-clock` flags are explicitly labelled constrained-platform diagnostics; neither was needed for this run. Software-heavy Mansion/return stages are not representative hardware timing.

The first actual WebGL draw proxy (not the later readiness stage) was 26,673.9 ms baseline vs 37,898.0 ms candidate in the range soak. This observed startup regression in a constrained software renderer is why no first-frame improvement is asserted; compare real devices before integration. The candidate-only gate run submitted its first Mansion frame at 23,821.5 ms, first city frame at 92,204.1 ms since city-document navigation, and first returned Mansion frame at 17,679.3 ms since return-document navigation.

### Deferred lifecycle proposal validation (not part of the runtime candidate)

The exact patch was applied only to an isolated temporary checkout, local commit `9ea250ce89f080a6ced87ccecc9af3595825478f` / tree `768085f48697664e83d049f442980cd1b827794c`, with the same candidate code tree as its parent. All 661 Node tests and TypeScript/production build passed. The real recovery route again passed all 8 checks, including injected optional/inventory/code failures, rejected adapter and lost context. Map cache diagnostics observed 52,834 bytes/3 entries at first draw and 254,462 bytes/16 entries at Detail, zero pending probes. The isolated fixture's source SHA is local only; `coordination.patch` plus tested candidate tree reproduces it. Its first-draw readiness stage (19,373 ms) was slower than the unpatched failure route (11,962 ms) in this one software test. No claim of an improved startup time; re-evaluate separately with device hardware before applying shared lifecycle changes. The patch is not committed to `src/nyc/main.ts` on the review branch. No native WebGPU, high-refresh or physical-device tests were possible.

Final branch verification: main and the archived graphics, contact-shading, roof/facade and geography refs stayed at their original revisions. The final handoff commit changes only documentation, QA harness/comparator and offline QA evidence relative to the tested engine candidate. It introduces no runtime or public asset changes; the exact engine candidate production payload SHA256 is `d2e8f98a4e4d40b51f353dafeb38641a1f505ee660dc2f506e03c614ca5248c9`.

> Historical benchmark boundary: the original engine QA evidence and manual harness target the earlier standalone city controls. The seamless gate review removes those controls; use the current real-gate hosted QA for the new arrival/return path, and update the manual harness before comparing a new run. Existing measured evidence is retained unchanged.
