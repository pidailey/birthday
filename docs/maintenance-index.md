# Maintenance and documentation index

Start with [README](../README.md) and [coding rules](../CLAUDE.md). Read only the relevant row; keep raw data, bake receipts and historical review evidence out of routine task context.

| Task | Current source or contract | Verification |
|---|---|---|
| Entry, saved state, estate rooms | [Mansion/city entry](nyc-exterior.md), [save/resume](save-resume.md), [renderer recovery](renderer-recovery-slot.md) | [Verification index](verification-index.md), [release gates](verification.md) |
| Manhattan geography and movement | [Exterior](nyc-exterior.md), [street collision](../src/nyc/continuous-ground.ts), [estate seam](../src/nyc/estate-seam.ts), [seam test](../tests/nyc-seamless-gate.test.mjs) | Check the walk to Charles Street and back, including street saves and unavailable tiles. |
| Near geometry and materials | [Streamed façade data](nyc-building-detail-runtime.md), [three historical roof patches](nyc-roof-runtime-integration.md), [city lighting](nyc-solar-pbr.md), [architectural realism](nyc-architectural-realism.md), [spatial support](nyc-spatial-support.md), [living city](nyc-living-city.md), [immersion calibration](nyc-immersion-calibration.md) | Focused NYC tests and [same-camera browser QA](manhattan-visual-qa.md), [detail scheduling and resources](nyc-detail-priority.md), [cinematic rendering](nyc-cinematic-rendering.md); no assertion of surveyed façades or live weather. |
| Renderer, startup, memory | [Current verification](verification.md), [historical engine benchmark](engine-performance-reliability.md) | Software evidence is not hardware FPS; use [current continuous-world QA](manhattan-visual-qa.md), not the archived standalone city route. |
| Reflection/light bake | [Reflection contract](reflections.md), [resumable bake](resumable-bake.md), [estate bake](estate-visual-bake.md) | Preserve matching generated outputs and receipts; no unrelated rebakes. |
| Cinema/sound/party/phone | [Auditorium](auditorium.md), [audio](auditorium-audio.md), [party recovery](party-drive-recovery.md), [photo mode](photo-mode.md) | Owning native fixtures and real-device acceptance. |

**Historical or offline:** [infrastructure](nyc-infrastructure.md), [Manhattan building study](nyc-manhattan-building-detail.md), [façade typology](nyc-facade-typology.md), [roof sources](nyc-roof-data.md), [roof prototype](nyc-roof-mesh-prototype.md), [roof exporter](nyc-roof-runtime-patch.md), [retired campus](campus.md), [roadmap](development-roadmap.md). Retain source licences, snapshot hashes, acceptance limits and prior measured evidence. Do not infer current access or quality, enable unreviewed geometry, remove fixtures, or rerun historical integration instructions.
