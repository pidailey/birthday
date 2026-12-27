# Maintenance and documentation index

Start with [README](../README.md) and [coding rules](../CLAUDE.md). Read only the relevant row; keep raw data, bake receipts and historical review evidence out of routine task context.

| Task | Current source or contract | Verification |
|---|---|---|
| Entry, saved state, estate rooms | [Mansion/city entry](nyc-exterior.md), [save/resume](save-resume.md), [renderer recovery](renderer-recovery-slot.md) | [Verification index](verification-index.md), [release gates](verification.md) |
| Manhattan geography and gates | [Exterior](nyc-exterior.md), [gate transition](../src/nyc/gate-transition.ts), [estate seam](../src/nyc/estate-seam.ts), [seam test](../tests/nyc-seamless-gate.test.mjs) | Actual sign and moving-player routes; distinguish the software sign-forward/physical-reverse evidence from unverified native physical forward. |
| Near geometry and materials | [Streamed façade data](nyc-building-detail-runtime.md), [three historical roof patches](nyc-roof-runtime-integration.md), [city lighting](nyc-solar-pbr.md) | Focused NYC tests and same-camera browser QA; no assertion of surveyed façades or live weather. |
| Renderer, startup, memory | [Current verification](verification.md), [historical engine benchmark](engine-performance-reliability.md) | Software evidence is not hardware FPS; old engine harness requires adaptation for removed city controls. |
| Reflection/light bake | [Reflection contract](reflections.md), [resumable bake](resumable-bake.md), [estate bake](estate-visual-bake.md) | Preserve matching generated outputs and receipts; no unrelated rebakes. |
| Cinema/sound/party/phone | [Auditorium](auditorium.md), [audio](auditorium-audio.md), [party recovery](party-drive-recovery.md), [photo mode](photo-mode.md) | Owning native fixtures and real-device acceptance. |

**Historical or offline:** [infrastructure](nyc-infrastructure.md), [Manhattan building study](nyc-manhattan-building-detail.md), [façade typology](nyc-facade-typology.md), [roof sources](nyc-roof-data.md), [roof prototype](nyc-roof-mesh-prototype.md), [roof exporter](nyc-roof-runtime-patch.md), [retired campus](campus.md), [roadmap](development-roadmap.md). Retain source licences, snapshot hashes, acceptance limits and prior measured evidence. Do not infer current access or quality, enable unreviewed geometry, remove fixtures, or rerun historical integration instructions.
