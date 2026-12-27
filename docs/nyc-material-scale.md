# Physical scales for existing CC0 surfaces

The same nine existing local 512×512 maps remain byte-identical. Their source authors and actual texture spans were verified from the original [Poly Haven license](https://polyhaven.com/license) and asset pages; all are CC0 1.0. These are illustrative material choices, not surveyed material identifications for individual NYC structures. No new texture, download at runtime, sampler, material batch or mesh is added.

| Source | Creator | Physical span |
|---|---|---:|
| [red_brick](https://polyhaven.com/a/red_brick) | Rob Tuytel | 1.4 m |
| [brown_brick_02](https://polyhaven.com/a/brown_brick_02) | Rob Tuytel | 1.0 m |
| [concrete_pavement_02](https://polyhaven.com/a/concrete_pavement_02) | Charlotte Baglioni | 1.8 m |

Near brick facade UVs use the 1.4m red and 1.0m brown-yellow source spans; the coarse mid-distance facade atlas intentionally retains its previous window layout and scale. Existing sidewalk/path material shares the 1.8m concrete span with the fictional gate approach, fixed in a city-coordinate lattice so it does not restart at 512m tile boundaries. The geometry remains the original derived/inferred sidewalks and mapped paths. Road UVs, procedural pavement wear world-space field, curb/independent authored joints, parcel driveway, gate slope/collision, material/weather behavior, original geometry and draw budget remain unchanged. The source slabs and separate illustrative street-oriented joint accents are not observed real sidewalk joints.

## Provenance verification

Exact current official 1K JPEG sources were checked privately against the existing optimized assets. Lanczos downsize to 512px, optimized JPEG quality85 (diffuse 4:2:0), quality90 full-chroma GL normals reproduced all six diffuse/normal files byte-for-byte. The grayscale quality85 roughness derivation reproduced all decoded pixels exactly; JPEG container bytes differ. Raw assets are not included again.

| Existing file | Current 1K source SHA-256 | Existing optimized SHA-256 |
|---|---|---|
| `red_brick_diff.jpg` | `6dea3a2b5a3185ff48d299d182c405a9f787129d79677792db6de4afd81c47f6` | `614f0df5e6069c2ec96afde93784110c671e051b88cf5b3913f25b41d935ef41` |
| `red_brick_nor_gl.jpg` | `99bd2c60dfdb02b011cc3551bd9ab51d9b0be2807e3ba8f7a53c8a4c945b2f87` | `19390ee4d3d4c3b7f9de9428617f71eea3deb944c362ce147077994d6a114ee2` |
| `red_brick_rough.jpg` | `9bc9ece8264eb53d6f290bd2950ece5e462f83ce9e65b945fb1caf9972973ab9` | `2c3684d1f402f5499b1a61945df01f58af8b4dc3542b79c5ae51a1c4b55dcf53` |
| `brown_brick_02_diff.jpg` | `d769443de69cc16482d25a8a1777b1fa826ada8b4175c7c29d7abb08a91f8ac2` | `759f6f6bcbb40d78d86658b30cf0343835aaba2aef67f9a9593d694b69441462` |
| `brown_brick_02_nor_gl.jpg` | `c4ca57e17a7ebfa27b561b126a6579e90b09a852c94ffa83a0b68d4ed62b46af` | `e49b270780590d1a98e273a09c53674165259bfc9888d9dd6869594a28b5cee9` |
| `brown_brick_02_rough.jpg` | `4f76762b9ae52f3d411e9902a2064bdba3de1eaf5c852df98b930716eaa7e17c` | `570e7d2dfb91e5d2468857cd3c082539ea8cf51ce5613d8d819b87c70f0fe821` |
| `concrete_pavement_02_diff.jpg` | `e129ee6b59b6ed7f65b4c4c5ba9eb583d13d040ec26bef5d5d4e0080fe342e7a` | `9c8a3755b7ed2016b928a4b156e48cd40665f07e0b4b45e87b50c48a0df542ac` |
| `concrete_pavement_02_nor_gl.jpg` | `26c09320b3373da7f55edb8165562f16d36c07161c9c715787a09daf5910450c` | `9fabfa297c0bafeb00dd042b962a6ab4da597b926dd643b9072cf44257d0af3f` |
| `concrete_pavement_02_rough.jpg` | `966ee3d1a6d343e5e72d5536fde7c04ecd32e6e95efc879a102effc527f5b679` | `6ae50a797933873d6dc11e0b9a3db32c3e6cd739868f42d78d164eab4c40a55e` |

## Matched visual QA

Actual tile 7,4 legal red masonry camera (3820,7.4625,2330) aims (3812.000346,7.366666,2330.300486); ray 8.006m hits the red material at mobile, and mapped near geometry is unchanged. Existing brown masonry profile can use prior validated storefront/brick camera. Actual legal sidewalk camera (3784.928137,7.052949,2269.548686) aims (3787.699776,5.673445,2268.400636); first terrain ray hit is the inferred sidewalk surface, heading yaw −1.1781/pitch −0.4310. Verify both tiers, near walls and adjacent sidewalks with visible slab sizes and shared phase, clear and rain/wetness unchanged. No live visual acceptance or FPS claim.
