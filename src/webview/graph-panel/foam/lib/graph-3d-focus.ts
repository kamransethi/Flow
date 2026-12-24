/**
 * Focus arcs and travelling sparks for the focused 3D node (spec 183).
 * Outbound links glow blue, backlinks amber; dense focuses (tags / huge hubs)
 * sample a bounded set of links so the scene stays legible.
 */
import * as THREE from "three";
import type { ResolvedStyle } from "./types";
import type { Graph3DLayout } from "./graph-3d-layout";
import { createHaloMaterial, createSparkMaterial } from "./graph-3d-shaders";
import { paletteOf } from "./colors";

export interface FocusObjects {
  group: THREE.Group;
  sparkMaterial: THREE.ShaderMaterial | null;
  shaderMaterials: THREE.ShaderMaterial[];
}

function lin(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

function mix(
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

function scale(
  a: readonly [number, number, number],
  s: number,
): [number, number, number] {
  return [a[0] * s, a[1] * s, a[2] * s];
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function bezier(
  p0: THREE.Vector3,
  ctrl: THREE.Vector3,
  p1: THREE.Vector3,
  t: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const u = 1 - t;
  out.set(
    u * u * p0.x + 2 * u * t * ctrl.x + t * t * p1.x,
    u * u * p0.y + 2 * u * t * ctrl.y + t * t * p1.y,
    u * u * p0.z + 2 * u * t * ctrl.z + t * t * p1.z,
  );
  return out;
}

export function buildFocusObjects(
  layout: Graph3DLayout,
  focusIndex: number,
  style: ResolvedStyle,
  sizeScale: number,
): FocusObjects {
  const group = new THREE.Group();
  const incident = layout.adjacency[focusIndex] ?? [];
  const originalCount = incident.length;
  if (originalCount === 0) {
    return { group, sparkMaterial: null, shaderMaterials: [] };
  }
  const dense = originalCount > 200;
  const edges = dense
    ? incident.filter(
        (_, i) => i % Math.ceil(originalCount / Math.max(1, 90)) === 0,
      )
    : incident;
  const count = edges.length;
  const lineBright = dense ? 0.5 : 1;
  const samples = count > 200 ? 12 : 18;
  const selected = layout.nodes[focusIndex];
  const palette = paletteOf(style);
  const outCol = lin(palette.linkActive);
  const inCol = lin(palette.backlink);
  const white: [number, number, number] = [1, 1, 1];
  const useGlow = !dense && count <= 90;

  const linePos = new Float32Array(count * samples * 2 * 3);
  const lineCol = new Float32Array(count * samples * 2 * 3);
  let li = 0;
  const glowPos: number[] = [];
  const glowCol: number[] = [];
  const glowSize: number[] = [];
  const glowShape: number[] = [];
  const glowIntensity: number[] = [];
  const sparksPerEdge = originalCount <= 300 ? 2 : 1;
  const sparkCount = count * sparksPerEdge;
  const sparkPos = new Float32Array(sparkCount * 3);
  const sparkCtrl = new Float32Array(sparkCount * 3);
  const sparkP1 = new Float32Array(sparkCount * 3);
  const sparkCol = new Float32Array(sparkCount * 3);
  const sparkPhase = new Float32Array(sparkCount);
  const sparkSpeed = new Float32Array(sparkCount);
  let si = 0;

  const pA = new THREE.Vector3();
  const pB = new THREE.Vector3();
  const d = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const ctrl = new THREE.Vector3();
  const n = new THREE.Vector3();
  const sample = new THREE.Vector3();
  const sample2 = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let k = 0; k < count; k++) {
    const e = edges[k];
    const edge = layout.edges[e];
    const isOut = edge.source === focusIndex;
    const a = layout.nodes[edge.source];
    const b = layout.nodes[edge.target];
    pA.set(a.x, a.y, a.z);
    pB.set(b.x, b.y, b.z);
    d.subVectors(pB, pA);
    const len = d.length() || 0.001;
    mid.addVectors(pA, pB).multiplyScalar(0.5);
    n.crossVectors(d, mid);
    if (n.lengthSq() < 1e-6) n.crossVectors(d, up);
    if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
    n.normalize();
    ctrl.copy(mid).addScaledVector(n, Math.min(len * 0.16, 22));

    const dirCol = isOut ? outCol : inCol;
    const brightEnd = scale(dirCol, 1.25 * lineBright);
    const dimNear = scale(dirCol, 0.02 * lineBright);
    const sparkBase = scale(mix(dirCol, white, 0.32), 1.05 * (dense ? 0.7 : 1));
    const gapWorld = selected.radius * sizeScale * 1.35 + 0.5;
    const gapT = clamp(gapWorld / (Math.max(len, 0.001) * 1.15), 0, 0.35);
    const tStart = isOut ? gapT : 0;
    const tEnd = isOut ? 1 : 1 - gapT;
    const span = tEnd - tStart;
    const fadeAt = (u: number): number =>
      isOut ? Math.pow(clamp(u, 0, 1), 1.8) : Math.pow(1 - clamp(u, 0, 1), 1.8);

    for (let s = 0; s < samples; s++) {
      const u0 = s / samples;
      const u1 = (s + 1) / samples;
      bezier(pA, ctrl, pB, tStart + span * u0, sample);
      bezier(pA, ctrl, pB, tStart + span * u1, sample2);
      linePos[li] = sample.x;
      linePos[li + 1] = sample.y;
      linePos[li + 2] = sample.z;
      linePos[li + 3] = sample2.x;
      linePos[li + 4] = sample2.y;
      linePos[li + 5] = sample2.z;
      const c0 = mix(dimNear, brightEnd, fadeAt(u0));
      const c1 = mix(dimNear, brightEnd, fadeAt(u1));
      lineCol[li] = c0[0];
      lineCol[li + 1] = c0[1];
      lineCol[li + 2] = c0[2];
      lineCol[li + 3] = c1[0];
      lineCol[li + 4] = c1[1];
      lineCol[li + 5] = c1[2];
      li += 6;
    }

    if (useGlow && len <= 150) {
      const gSize = clamp(0.55 + len * 0.008, 550 / 1000, 1.5);
      const glowSamples = clamp(Math.ceil(len / (gSize * 0.42)), 8, 150);
      for (let s = 0; s <= glowSamples; s++) {
        const u = s / glowSamples;
        bezier(pA, ctrl, pB, tStart + span * u, sample);
        const col = mix(dimNear, brightEnd, fadeAt(u));
        glowPos.push(sample.x, sample.y, sample.z);
        glowCol.push(col[0], col[1], col[2]);
        glowSize.push(gSize);
        glowShape.push(0);
        glowIntensity.push(0.8);
      }
    }

    for (let sp = 0; sp < sparksPerEdge; sp++) {
      sparkPos[si * 3] = pA.x;
      sparkPos[si * 3 + 1] = pA.y;
      sparkPos[si * 3 + 2] = pA.z;
      sparkCtrl[si * 3] = ctrl.x;
      sparkCtrl[si * 3 + 1] = ctrl.y;
      sparkCtrl[si * 3 + 2] = ctrl.z;
      sparkP1[si * 3] = pB.x;
      sparkP1[si * 3 + 1] = pB.y;
      sparkP1[si * 3 + 2] = pB.z;
      sparkCol[si * 3] = sparkBase[0];
      sparkCol[si * 3 + 1] = sparkBase[1];
      sparkCol[si * 3 + 2] = sparkBase[2];
      sparkPhase[si] = (e * 0.618 + sp * 0.5) % 1;
      sparkSpeed[si] =
        146 / 1500 + Math.abs(Math.sin(e * 12.9898 + sp * 7.1)) * 0.075;
      si++;
    }
  }

  const shaderMaterials: THREE.ShaderMaterial[] = [];
  const arcGeo = new THREE.BufferGeometry();
  arcGeo.setAttribute("position", new THREE.BufferAttribute(linePos, 3));
  arcGeo.setAttribute("color", new THREE.BufferAttribute(lineCol, 3));
  const arcs = new THREE.LineSegments(
    arcGeo,
    new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    }),
  );
  arcs.frustumCulled = false;
  arcs.renderOrder = 5;
  group.add(arcs);

  if (useGlow && glowPos.length > 0) {
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute(
      "position",
      new THREE.BufferAttribute(Float32Array.from(glowPos), 3),
    );
    gGeo.setAttribute(
      "aColor",
      new THREE.BufferAttribute(Float32Array.from(glowCol), 3),
    );
    gGeo.setAttribute(
      "aSize",
      new THREE.BufferAttribute(Float32Array.from(glowSize), 1),
    );
    gGeo.setAttribute(
      "aShape",
      new THREE.BufferAttribute(Float32Array.from(glowShape), 1),
    );
    gGeo.setAttribute(
      "aIntensity",
      new THREE.BufferAttribute(Float32Array.from(glowIntensity), 1),
    );
    const gMat = createHaloMaterial();
    const glowPoints = new THREE.Points(gGeo, gMat);
    glowPoints.frustumCulled = false;
    glowPoints.renderOrder = 6;
    group.add(glowPoints);
    shaderMaterials.push(gMat);
  }

  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
  sGeo.setAttribute("aCtrl", new THREE.BufferAttribute(sparkCtrl, 3));
  sGeo.setAttribute("aP1", new THREE.BufferAttribute(sparkP1, 3));
  sGeo.setAttribute("aColor", new THREE.BufferAttribute(sparkCol, 3));
  sGeo.setAttribute("aPhase", new THREE.BufferAttribute(sparkPhase, 1));
  sGeo.setAttribute("aSpeed", new THREE.BufferAttribute(sparkSpeed, 1));
  const sMat = createSparkMaterial();
  shaderMaterials.push(sMat);
  const sparks = new THREE.Points(sGeo, sMat);
  sparks.frustumCulled = false;
  sparks.renderOrder = 7;
  group.add(sparks);

  return { group, sparkMaterial: sMat, shaderMaterials };
}
