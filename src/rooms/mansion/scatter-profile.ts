// Fraction of first-order diffuse probe energy redistributed from the
// opposite hemisphere (red scatters farther through ivory wax). Keep
// unlit surfaces dark and leave isotropic illumination unchanged.
const profiles={
  linen:{distortion:.13,power:3.5,gain:.11,tint:[.95,.94,.88],opposite:[.075,.072,.064]},
  wax:{distortion:.24,power:3,gain:.17,tint:[1,.67,.38],opposite:[.17,.106,.05]},
} as const;
export function scatterProfile(kind:unknown){
  return kind==="linen"||kind==="wax"?profiles[kind]:undefined;
}
