/**
 * Scene-object builders for the cinematic 3D graph (spec 183): instanced
 * cores, additive halos/links, constellation haze and the parallax starfield.
 */
import * as THREE from "three";
import type { GroupRule, NodeInfo } from "../protocol";
import type { ResolvedStyle } from "./types";
import type { Graph3DLayout } from "./graph-3d-layout";
import { createCoreMaterial, createHaloMaterial } from "./graph-3d-shaders";
import { paletteOf } from "./colors";
import { paletteColor } from "./palette";
import { getNodeFillAndBorder } from "./colors";

export interface VaultObjects {
  cores: THREE.InstancedMesh;
  coreMaterial: THREE.ShaderMaterial;
  haloPoints: THREE.Points;
  haloMaterial: THREE.ShaderMaterial;
  haloGeo: THREE.BufferGeometry;
  haloColors: Float32Array;
  haloSize: Float32Array;
  haloShape: Float32Array;
  haloIntensity: Float32Array;
  linkLines: THREE.LineSegments;
  linkMaterial: THREE.LineBasicMaterial;
  baseColors: Float32Array;
  nebulas: Array<{ sprite: THREE.Sprite; baseOpacity: number }>;
}

export interface StarfieldObjects {
  group: THREE.Group;
  points: THREE.Points;
  material: THREE.ShaderMaterial;
}

export function lin(rgbHexOrCss: string): [number, number, number] {
  const c = new THREE.Color(rgbHexOrCss);
  return [c.r, c.g, c.b];
}

export function mix3(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function scale3(
  a: readonly [number, number, number],
  s: number,
): [number, number, number] {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function typedAttr(
  geo: THREE.BufferGeometry,
  name: string,
): Float32Array {
  return (geo.getAttribute(name) as THREE.BufferAttribute)
    .array as Float32Array;
}

export function markAttr(geo: THREE.BufferGeometry, name: string): void {
  (geo.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
}

export function disposeObject(obj: THREE.Object3D): void {
  const own = obj as THREE.Object3D & {
    geometry?: { dispose(): void };
    material?: { dispose(): void } | Array<{ dispose(): void }>;
  };
  own.geometry?.dispose();
  if (Array.isArray(own.material)) {
    for (const m of own.material) m.dispose();
  } else {
    own.material?.dispose();
  }
  obj.traverse((child) => {
    if (child === obj) return;
    const c = child as THREE.Object3D & {
      geometry?: { dispose(): void };
      material?: { dispose(): void } | Array<{ dispose(): void }>;
    };
    c.geometry?.dispose();
    if (Array.isArray(c.material)) {
      for (const m of c.material) m.dispose();
    } else {
      c.material?.dispose();
    }
  });
}

export function disposeGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    disposeObject(child);
  }
}

export function buildVaultObjects(args: {
  layout: Graph3DLayout;
  nodeInfo: Record<string, NodeInfo>;
  style: ResolvedStyle;
  groups: GroupRule[];
  nebulaTexture: THREE.Texture;
  sizeScale: number;
}): VaultObjects {
  const { layout, nodeInfo, style, groups, nebulaTexture, sizeScale } = args;
  const group = new THREE.Group();
  const palette = paletteOf(style);
  const n = layout.nodes.length;
  const baseColors = new Float32Array(n * 3);
  for (const node of layout.nodes) {
    const info = nodeInfo[node.id];
    let col: [number, number, number] = [0.8, 0.8, 0.8];
    if (info) {
      const paint = getNodeFillAndBorder(
        info,
        "regular",
        style,
        style.colorMode ?? "type",
        groups,
      );
      col = lin(paint.fill.toString());
    }
    baseColors[node.index * 3] = col[0];
    baseColors[node.index * 3 + 1] = col[1];
    baseColors[node.index * 3 + 2] = col[2];
  }

  const coreMaterial = createCoreMaterial();
  const cores = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 12, 8),
    coreMaterial,
    n,
  );
  cores.frustumCulled = false;
  cores.renderOrder = 1;
  const matrix = new THREE.Matrix4();
  const tmpColor = new THREE.Color();
  for (const node of layout.nodes) {
    const r = node.isMissing ? 0 : node.radius * sizeScale;
    matrix.makeScale(r, r, r);
    matrix.setPosition(node.x, node.y, node.z);
    cores.setMatrixAt(node.index, matrix);
    tmpColor.setRGB(
      baseColors[node.index * 3],
      baseColors[node.index * 3 + 1],
      baseColors[node.index * 3 + 2],
    );
    cores.setColorAt(node.index, tmpColor);
  }
  cores.instanceMatrix.needsUpdate = true;
  if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
  group.add(cores);

  const haloColors = new Float32Array(baseColors);
  const haloSize = new Float32Array(n);
  const haloShape = new Float32Array(n);
  const haloIntensity = new Float32Array(n);
  for (const node of layout.nodes) {
    haloSize[node.index] = node.glowSize * sizeScale;
    haloShape[node.index] = node.isMissing ? 1 : 0;
    haloIntensity[node.index] = node.baseIntensity;
  }
  const haloGeo = new THREE.BufferGeometry();
  haloGeo.setAttribute(
    "position",
    new THREE.BufferAttribute(new Float32Array(layout.positions), 3),
  );
  haloGeo.setAttribute("aColor", new THREE.BufferAttribute(haloColors, 3));
  haloGeo.setAttribute("aSize", new THREE.BufferAttribute(haloSize, 1));
  haloGeo.setAttribute("aShape", new THREE.BufferAttribute(haloShape, 1));
  haloGeo.setAttribute(
    "aIntensity",
    new THREE.BufferAttribute(haloIntensity, 1),
  );
  const haloMaterial = createHaloMaterial();
  const haloPoints = new THREE.Points(haloGeo, haloMaterial);
  haloPoints.frustumCulled = false;
  haloPoints.renderOrder = 3;
  group.add(haloPoints);

  const baseEdges = layout.edges.filter((e) => !e.isTagEdge);
  const linkPos = new Float32Array(baseEdges.length * 6);
  const linkCol = new Float32Array(baseEdges.length * 6);
  const missingLinear = lin(palette.missing);
  baseEdges.forEach((edge, bi) => {
    const a = layout.nodes[edge.source];
    const b = layout.nodes[edge.target];
    const o = bi * 6;
    linkPos[o] = a.x;
    linkPos[o + 1] = a.y;
    linkPos[o + 2] = a.z;
    linkPos[o + 3] = b.x;
    linkPos[o + 4] = b.y;
    linkPos[o + 5] = b.z;
    const ca: [number, number, number] = [
      baseColors[edge.source * 3],
      baseColors[edge.source * 3 + 1],
      baseColors[edge.source * 3 + 2],
    ];
    const cb: [number, number, number] = [
      baseColors[edge.target * 3],
      baseColors[edge.target * 3 + 1],
      baseColors[edge.target * 3 + 2],
    ];
    const col = edge.isMissingEdge
      ? scale3(missingLinear, 0.16)
      : scale3(mix3(ca, cb, 0.5), edge.crossCluster ? 0.011 : 0.05);
    for (let k = 0; k < 2; k++) {
      linkCol[o + k * 3] = col[0];
      linkCol[o + k * 3 + 1] = col[1];
      linkCol[o + k * 3 + 2] = col[2];
    }
  });
  const linkGeo = new THREE.BufferGeometry();
  linkGeo.setAttribute("position", new THREE.BufferAttribute(linkPos, 3));
  linkGeo.setAttribute("color", new THREE.BufferAttribute(linkCol, 3));
  const linkMaterial = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 1,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const linkLines = new THREE.LineSegments(linkGeo, linkMaterial);
  linkLines.frustumCulled = false;
  linkLines.renderOrder = 2;
  group.add(linkLines);

  const nebulas: VaultObjects["nebulas"] = [];
  layout.clusters.forEach((cluster) => {
    const css =
      cluster.colorIndex >= 0
        ? paletteColor(palette, cluster.colorIndex)
        : palette.other;
    const opacity = layout.fileCount >= 6000 ? 0.095 : 0.11;
    const material = new THREE.SpriteMaterial({
      map: nebulaTexture,
      color: new THREE.Color(css || palette.note),
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(cluster.center.x, cluster.center.y, cluster.center.z);
    sprite.scale.setScalar(cluster.radius * 4.7);
    sprite.renderOrder = 0;
    group.add(sprite);
    nebulas.push({ sprite, baseOpacity: opacity });
  });

  return {
    cores,
    coreMaterial,
    haloPoints,
    haloMaterial,
    haloGeo,
    haloColors,
    haloSize,
    haloShape,
    haloIntensity,
    linkLines,
    linkMaterial,
    baseColors,
    nebulas,
  };
}

export function createStarfieldObjects(): StarfieldObjects {
  const count = 780;
  let seed = 0xabcd;
  const rng = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const gauss = (): number => {
    let u = 0;
    let v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const shape = new Float32Array(count);
  const intensity = new Float32Array(count);
  const tints: Array<[number, number, number]> = [
    [0.62, 0.72, 1.0],
    [0.84, 0.86, 1.0],
    [1.0, 0.95, 0.86],
    [0.7, 0.85, 1.0],
  ];
  for (let i = 0; i < count; i++) {
    const dx = gauss();
    const dy = gauss();
    const dz = gauss();
    const l = Math.hypot(dx, dy, dz) || 1;
    const r = 820 + rng() * 620;
    pos[i * 3] = (dx / l) * r;
    pos[i * 3 + 1] = (dy / l) * r;
    pos[i * 3 + 2] = (dz / l) * r;
    const c = tints[Math.floor(rng() * tints.length)];
    col[i * 3] = c[0];
    col[i * 3 + 1] = c[1];
    col[i * 3 + 2] = c[2];
    size[i] = 1.3 + Math.pow(rng(), 2.2) * 3.2;
    shape[i] = 0;
    intensity[i] = 0.14 + rng() * 0.34;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("aColor", new THREE.BufferAttribute(col, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(size, 1));
  geo.setAttribute("aShape", new THREE.BufferAttribute(shape, 1));
  geo.setAttribute("aIntensity", new THREE.BufferAttribute(intensity, 1));
  const material = createHaloMaterial();
  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;
  points.renderOrder = -1;
  const group = new THREE.Group();
  group.add(points);
  return { group, points, material };
}
