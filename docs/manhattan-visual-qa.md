# Manhattan visual verification

Use the real production game, not a parallel rendering scene. Start from a clean,
exact revision, install its lockfile with `npm ci`, and attest the compiled
payload using the existing build helper:

```sh
node scripts/engine-qa/build.mjs . "$(git rev-parse HEAD)" /tmp/manhattan-build.json
npm run preview -- --host 127.0.0.1 --port 4173 --strictPort
```

Use a new build receipt filename and fresh output directory for every run.
Existing evidence is never overwritten or mixed with a retry.

In a separate terminal with Python, Playwright and its Chromium executable
installed, capture ordinary Auto quality. The saved camera state is validated
by normal game resume; the harness does not assign a camera or teleport during
the walking route. Default desktop viewport is 720×405; `--mobile` uses a
390×844 touch viewport. Use the same viewport, quality, graphics tier, weather,
clock mode and actual renderer for both revisions. If a revision changes the
default lens or daylight hour, capture a separate matched diagnostic using
`--fov 70 --hour 12.5 --skies partial` on both builds, then capture the actual
new defaults separately without the diagnostic lens. The lens fixture is
fixed-pose only and never applies to the normal walking route.

```sh
python scripts/engine-qa/manhattan.py /tmp/manhattan-before --build-json /tmp/manhattan-build.json --backend swiftshader --views charles homes shops tree parking asphalt vertical mansion junction seam --skies partial
python scripts/engine-qa/manhattan.py /tmp/manhattan-route --build-json /tmp/manhattan-build.json --backend swiftshader --route --normal-weather
python scripts/engine-qa/manhattan.py /tmp/manhattan-mobile --build-json /tmp/manhattan-build.json --backend swiftshader --mobile --views charles --skies partial
```

For the full matrix use `--views all --skies all` (21 views and eight conditions).
A boundary/quality-change stress pass uses `--stress --skies partial`.
Use `--wait-ms` to explicitly increase the bounded wait on slower software
renderers. For the route, `--normal-weather` preserves the game's actual default
conditions; the fixed-pose comparison separately pins the same sky/hour on both
revisions. `--route-video-only` preserves actual continuous video and each
route stage's diagnostics, omitting costly per-stage still captures. The route
only passes after a nonempty recording has been finalized. `--clock` accelerates input testing only; do not interpret results
from that option as normal performance.

Rebuild and attest the candidate, then repeat with exactly the same options,
separate output directory and `--compare /tmp/manhattan-before
--report-visual-change`. This records actual mean RGB differences without
rejecting intentional art changes. For stability-only regressions omit
`--report-visual-change` and select an explicit `--max-error`. Neither an
RGB difference nor passing the harness proves visual quality. Review matched
screenshots and the original reference independently.

A settled capture includes the actual camera, active quality/backend/weather,
readiness time, measured wall-clock frames and renderer memory diagnostics,
resource transfers, artifact build SHA and relevant errors. Each attempted
scenario is written to `summary.json`. A scenario cannot silently pass if its
saved camera is rejected, near detail never becomes ready, game throws,
the comparison is mismatched or a screenshot fails. A diagnostic
`failure.png` is **not** an accepted settled gameplay image.

Software Chromium can measure transfer, functional behavior and CPU-side
browser samples. It cannot substantiate 60/30 FPS claims on physical
hardware. Run again on real desktop WebGPU/WebGL2 and mobile Safari/Chrome,
recording the actual backend and GPU timings where exposed. Compare
architecture, grounded materials, windows, street richness, weather,
vegetation and movement directly with the user-supplied visual footage.
Keep that footage, captured private browser interface and access links out of
the repository.

## Cinematic environment checks

Use the exact attested before and candidate payloads with separate output
directories and identical fixture lenses. For example:

```sh
python scripts/engine-qa/manhattan.py /tmp/manhattan-cinematic --build-json /tmp/manhattan-build.json --backend swiftshader --views charles --skies clear overcast rain --hour 15.3 --fov 63 --cinematic-matrix
```

This pins clear, overcast and rainy cloud/precipitation quantities and records
actual scene-visible instanced meshes, PBR maps, environment, directional
lights, fog and named weather objects. Visibility flags are **not** occlusion
or GPU draw counts; diagnostic map assignment is not proof of photographic
quality. Inspect the actual screenshots for dry/wet roughness, low layered mist,
highlight preservation, color grading and unchanged geometry. On the final
candidate also verify an unpinned `--normal-weather` route so cinematic weather
does not replace the normal daytime starting experience.

If the extended junction walk exceeds a constrained software-renderer guard,
a separately labeled `--route --inbound --normal-weather --clock
--route-video-only` pass tests cold-resumed street-to-Mansion physical entry
using ordinary interaction. This is not an uninterrupted round trip.

For constrained software rendering, use `--route --short-route --normal-weather
--route-video-only --clock --width 360 --height 202 --tier low`. This is a real
continuous Mansion threshold and street exit, approximately four metres of
Charles Street travel, camera turn/upward view, backward walking toward the
Mansion with the camera facing out, then a real turn and physical return through
the same entrance. It is explicitly a short round trip, not the extended junction
route. The clock-limited recorder is for movement evidence, never FPS.

If software rendering cannot finish even the separately recorded inbound
street approach, `--route --inbound --door-return --normal-weather --clock
--route-video-only` starts at the game's validated close exterior standing
point, uses the original manual glass-door interaction, and walks through it.
It validates the final physical doorway crossing only; report the separate
street-approach video honestly, never combine the two as an uninterrupted route.
