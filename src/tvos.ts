/// <reference types="vite/client" />
import { Camera, Matrix4, Mesh, Raycaster, Vector3, Vector4 } from "three";
import type { Material, Object3D, PlaneGeometry } from "three";
import styles from "./tvos.css?inline";
import type { TVOptions, MediaItem } from "./tvos/types";
import { markup } from "./tvos/shell";
import { mountTV } from "./tvos/mount";

const screenWidth = 1120;
const screenHeight = 630;

/** Attach the HTML compositor to the four corners of the room's TV plane. */
export function createTVOS(
  layer: HTMLElement,
  screen: Mesh<PlaneGeometry>,
  options: TVOptions,
) {
  const frame = document.createElement("iframe");
  frame.title = "Living-room TV";
  frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
  frame.width = String(screenWidth);
  frame.height = String(screenHeight);
  frame.tabIndex = -1;
  frame.inert = true;

  let ui: ReturnType<typeof mountTV> | undefined;
  let powered = false;
  let visible = false;
  let interactive = false;
  let nearTv = true;
  let gain = 1;
  frame.addEventListener(
    "load",
    () => {
      ui = mountTV(frame);
      ui.setState(powered, visible, interactive, nearTv);
      ui.setVolume(gain);
    },
    { once: true },
  );
  frame.srcdoc = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Living-room TV</title><style>${styles}</style></head><body>${markup}</body></html>`;
  // The box is what moves on screen, so the HDR layer can sit over the frame from this document.
  const box = document.createElement("div");
  box.className = "tvbox";
  box.style.width = `${screenWidth}px`;
  box.style.height = `${screenHeight}px`;
  box.append(frame);
  layer.append(box);

  const clip = new Matrix4();
  const previousClip = new Matrix4();
  let previousWidth = -1, previousHeight = -1, projected = false;
  const origin = new Vector4();
  const right = new Vector4();
  const bottom = new Vector4();
  const { width, height } = screen.geometry.parameters;
  const cornerU = [0, screenWidth, 0, screenWidth];
  const cornerV = [0, 0, screenHeight, screenHeight];

  // The overlay is DOM, so it always paints over WebGL. Hide it while solid scenery sits between the camera and the
  // screen (rays to nine points on the screen) so it never draws over other assets. Only small props near the screen
  // can block it: the big merged meshes (walls and auditorium) are left out because testing every one of their
  // triangles each check dropped the frame rate whenever the TV was in view. The check also skips while the camera is still.
  const ray = new Raycaster();
  const blockersOrigin = new Vector3(Infinity, Infinity, Infinity);
  const rayTo = new Vector3(), rayFrom = new Vector3(), rayDir = new Vector3(), tmp = new Vector3();
  const lastView = new Matrix4();
  const hits: ReturnType<Raycaster["intersectObjects"]> = [];
  const spots: [number, number][] = [[0, 0], [-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4], [0, -.45], [0, .45], [-.46, 0], [.46, 0]];
  let blockers: Mesh[] = [], blockersAt = -1e9, checkedAt = -1e9, occluded = false;
  const solid = (m: Material | Material[]) => (Array.isArray(m) ? m : [m]).some(x => x.visible && x.colorWrite && x.depthWrite && !(x.transparent && x.opacity < .95));
  const shownInScene = (o: Object3D | null) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  function collectBlockers() {
    blockers = [];
    screen.getWorldPosition(blockersOrigin);
    options.scene!.traverseVisible(o => {
      const m = o as Mesh;
      if (!m.isMesh || m === screen || !m.material || !solid(m.material)) return;
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const r = g.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis();
      if (r > 3) return;
      tmp.copy(g.boundingSphere!.center).applyMatrix4(m.matrixWorld);
      if (tmp.distanceTo(blockersOrigin) - r < 8) blockers.push(m);
    });
  }
  function blocked(camera: Camera, now: number) {
    if (!options.scene) return false;
    // Ignore the tiny breathing motion when deciding how often to cast rays.
    const current = camera.matrixWorld.elements, previous = lastView.elements;
    const translation = Math.hypot(current[12] - previous[12], current[13] - previous[13], current[14] - previous[14]);
    const rotation = Math.hypot(current[8] - previous[8], current[9] - previous[9], current[10] - previous[10]);
    const still = translation < .025 && rotation < .012;
    screen.getWorldPosition(rayTo);
    const relocated = blockersOrigin.distanceToSquared(rayTo) > .01;
    if (!relocated && now - checkedAt < (still ? 600 : 120)) return occluded;
    checkedAt = now;
    lastView.copy(camera.matrixWorld);
    if (relocated || now - blockersAt > 3000) {
      blockersAt = now;
      collectBlockers();
    }
    screen.updateWorldMatrix(true, false);
    camera.getWorldPosition(rayFrom);
    const needed = occluded ? 2 : 3;
    let count = 0;
    for (let i = 0; i < spots.length && count + spots.length - i >= needed; i++) {
      const [u, v] = spots[i];
      rayTo.set(u * width, v * height, 0).applyMatrix4(screen.matrixWorld);
      rayDir.subVectors(rayTo, rayFrom);
      const dist = rayDir.length();
      ray.set(rayFrom, rayDir.divideScalar(dist || 1));
      ray.near = .1;
      ray.far = dist - .12;
      // Only presence matters. Stop at the first visible blocker instead
      // of collecting and sorting every triangle hit across all furniture.
      for (const mesh of blockers) {
        if (!mesh.layers.test(ray.layers) || !shownInScene(mesh)) continue;
        hits.length = 0;
        mesh.raycast(ray, hits);
        if (!hits.length) continue;
        if (++count === needed) return (occluded = true);
        break;
      }
    }
    return (occluded = false);
  }

  function project(camera: Camera) {
    // The CSS matrix uses clip-space w as its perspective divisor, just like WebGL.
    screen.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    clip
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(screen.matrixWorld);
    const layerWidth = layer.clientWidth;
    const layerHeight = layer.clientHeight;
    if (layerWidth === previousWidth && layerHeight === previousHeight && clip.equals(previousClip)) return projected;
    previousWidth = layerWidth;
    previousHeight = layerHeight;
    previousClip.copy(clip);
    projected = false;
    origin.set(-width / 2, height / 2, 0, 1).applyMatrix4(clip);
    right.set(width / screenWidth, 0, 0, 0).applyMatrix4(clip);
    bottom.set(0, -height / screenHeight, 0, 0).applyMatrix4(clip);
    const minW =
      origin.w +
      Math.min(0, right.w * screenWidth) +
      Math.min(0, bottom.w * screenHeight);
    if (minW <= 0.1) return false;
    // Plain loop instead of per-frame arrays: this runs on every camera move while the TV is up.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < 4; i++) {
      const u = cornerU[i], v = cornerV[i];
      const w = origin.w + u * right.w + v * bottom.w;
      const px = (origin.x + u * right.x + v * bottom.x) / w;
      const py = (origin.y + u * right.y + v * bottom.y) / w;
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    if (minX >= 1 || maxX <= -1 || minY >= 1 || maxY <= -1) return false;
    const halfWidth = layerWidth / 2;
    const halfHeight = layerHeight / 2;
    const column = (point: Vector4) =>
      `${((point.x + point.w) * halfWidth) / origin.w},${((point.w - point.y) * halfHeight) / origin.w},0,${point.w / origin.w}`;
    box.style.transform = `matrix3d(${column(right)},${column(bottom)},0,0,1,0,${column(origin)})`;
    projected = true;
    return projected;
  }

  return {
    update(camera: Camera, power: boolean, inFront: boolean, cursorFree: boolean, isNear = true) {
      const shown = power && inFront && project(camera) && !blocked(camera, performance.now());
      if (visible !== shown) box.style.visibility = shown ? "visible" : "hidden";
      const nextInteractive = shown && cursorFree && isNear;
      if (powered === power && visible === shown && interactive === nextInteractive && nearTv === isNear) return;
      nearTv = isNear;
      powered = power;
      visible = shown;
      if (interactive !== nextInteractive) {
        interactive = nextInteractive;
        frame.inert = !interactive;
        frame.tabIndex = interactive ? 0 : -1;
        frame.classList.toggle("interactive", interactive);
      }
      ui?.setState(powered, visible, interactive, nearTv);
    },
    setVolume(value: number) {
      gain = value;
      ui?.setVolume(value);
    },
    hasVideo: () => ui?.hasVideo() ?? false,
    info: () => ui?.info() ?? null,
    pp: () => ui?.pp(),
    next: () => ui?.next(),
    prev: () => ui?.prev(),
    search: (query: string) => ui?.search(query) ?? Promise.resolve([]),
    play(item: MediaItem) {
      if (!ui) return;
      if (!powered) {
        options.powerOn();
        powered = true;
        ui.setState(true, visible, interactive, nearTv);
      }
      ui.play(item);
    },
  };
}
