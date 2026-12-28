import * as T from "three";
const unit=new T.Vector3(0,1,0);

// ---- Cables: rounded corners and smooth sweeps instead of straight segments ----
export function fillet(poly: T.Vector3[], radius: number, steps = 8) {
  const out = [poly[0].clone()];
  for (let i = 1; i < poly.length - 1; i++) {
    const p = poly[i], d1 = poly[i - 1].clone().sub(p), d2 = poly[i + 1].clone().sub(p);
    const l1 = d1.length(), l2 = d2.length();
    d1.normalize(); d2.normalize();
    const cut = Math.min(radius, l1 * .49, l2 * .49);
    const s = p.clone().addScaledVector(d1, cut), e = p.clone().addScaledVector(d2, cut);
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      out.push(s.clone().multiplyScalar((1 - t) ** 2).addScaledVector(p, 2 * (1 - t) * t).addScaledVector(e, t * t));
    }
  }
  out.push(poly[poly.length - 1].clone());
  return out;
}
const sweepT = new T.Vector3(), sweepN = new T.Vector3(), sweepB = new T.Vector3();
// Writes ring vertices for a tube along `pts` using parallel-transport frames.
export function sweep(pts: T.Vector3[], radius: number, radial: number, pos: Float32Array, nor: Float32Array) {
  const ring = radial + 1;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    sweepT.subVectors(b, a).normalize();
    if (i === 0) {
      sweepN.crossVectors(sweepT, unit);
      if (sweepN.lengthSq() < .01) sweepN.crossVectors(sweepT, new T.Vector3(1, 0, 0));
    } else sweepN.addScaledVector(sweepT, -sweepN.dot(sweepT));
    sweepN.normalize();
    sweepB.crossVectors(sweepT, sweepN);
    for (let j = 0; j < ring; j++) {
      const th = j / radial * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const nx = sweepN.x * c + sweepB.x * s, ny = sweepN.y * c + sweepB.y * s, nz = sweepN.z * c + sweepB.z * s;
      const o = (i * ring + j) * 3;
      pos[o] = pts[i].x + nx * radius; pos[o + 1] = pts[i].y + ny * radius; pos[o + 2] = pts[i].z + nz * radius;
      nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
    }
  }
}
export function tubeIndex(rings: number, radial: number) {
  const ring = radial + 1, idx: number[] = [];
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * ring + j, b = a + ring;
    idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  return idx;
}
export function tubeGeo(pts: T.Vector3[], radius: number, radial: number) {
  const ring = radial + 1, pos = new Float32Array(pts.length * ring * 3), nor = new Float32Array(pts.length * ring * 3);
  sweep(pts, radius, radial, pos, nor);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.BufferAttribute(pos, 3));
  g.setAttribute("normal", new T.BufferAttribute(nor, 3));
  // Only the static textured gallery needs these UVs. Studio leads
  // rebuild frequently and deliberately retain their previous compact
  // normals/positions-only geometry.
  g.userData.galleryTubeRadius=radius;g.userData.galleryTubeRadial=radial;
  g.setIndex(tubeIndex(pts.length, radial));
  return g;
}
