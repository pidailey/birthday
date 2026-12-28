import { DoubleSide, MeshPhysicalMaterial, PlaneGeometry } from "three";
import type { Batch } from "../../auditorium/prop";

export function fixedCurtains(batch: Batch) {
  const fabric = new MeshPhysicalMaterial({ color: 0xc1c9d5, roughness:.54, metalness:0, sheen:.61, sheenColor:0xdfe6f0, sheenRoughness:.82, side:DoubleSide, userData:{thinScatter:"linen"} });
  return (width: number, length: number, x: number, y: number, z: number, yaw = 0, overhead = false) => {
    const folds = Math.max(4, Math.round(width * 2.8));
    const cloth = new PlaneGeometry(width, length, folds * 14, overhead ? 12 : 6);
    const vertices = cloth.getAttribute("position");
    for (let i = 0; i < vertices.count; i++) {
      const u = vertices.getX(i) / width + .5;
      const v = vertices.getY(i) / length + .5;
      const pleat = Math.cos(2 * Math.PI * folds * u + .23 * Math.sin(v * Math.PI));
      const sag = overhead ? .14 * Math.sin(v * Math.PI) : 0;
      vertices.setZ(i, (.039 + .014 * (1 - v)) * pleat + sag);
    }
    cloth.computeVertexNormals();
    batch.add(cloth, fabric, [x, y, z], [overhead ? Math.PI / 2 : 0, yaw, 0]);
    cloth.dispose();
  };
}
