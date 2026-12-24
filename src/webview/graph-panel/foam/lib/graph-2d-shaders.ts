/**
 * Shaders, materials and CSS-colour parsing for the GPU 2D graph renderer
 * (spec 184). All geometry is instanced in graph-space; the orthographic
 * camera supplies pan/zoom, while stroke/ring sizes stay in CSS pixels.
 */
import * as THREE from "three";
import { rgb as d3Rgb } from "d3-color";
import { FOCUS_RING_WIDTH_PX, MISSING_RING_WIDTH_PX } from "./colors";

const LINK_VERTEX = /* glsl */ `
attribute vec2 aStart;
attribute vec2 aEnd;
attribute vec3 aColor;
attribute float aAlpha;
attribute float aWidth;
attribute float aDash;
uniform float uPixel;
varying vec3 vColor;
varying float vAlpha;
varying float vAcross;
varying float vDist;
varying float vDash;
void main() {
  vec2 d = aEnd - aStart;
  float len = max(length(d), 0.0001);
  vec2 dir = d / len;
  vec2 n = vec2(-dir.y, dir.x);
  float halfWidth = max(aWidth, 0.0) * 0.5 * uPixel;
  vec2 p = mix(aStart, aEnd, position.x) + n * position.y * halfWidth;
  vAcross = position.y;
  vDist = position.x * len;
  vDash = aDash;
  vColor = aColor;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 0.0, 1.0);
}
`;

const LINK_FRAGMENT = /* glsl */ `
uniform float uPixel;
varying vec3 vColor;
varying float vAlpha;
varying float vAcross;
varying float vDist;
varying float vDash;
void main() {
  float profile = pow(max(0.0, 1.0 - abs(vAcross)), 1.55);
  float alpha = vAlpha * profile;
  if (vDash > 0.0) {
    float distCss = vDist / max(uPixel, 0.00001);
    float on = step(0.38, fract(distCss / vDash));
    alpha *= on;
  }
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(vColor, alpha);
  #include <colorspace_fragment>
}
`;

const NODE_VERTEX = /* glsl */ `
attribute vec2 aCenter;
attribute float aRadius;
attribute vec3 aFill;
attribute float aAlpha;
attribute float aKind;
attribute vec3 aRingColor;
attribute float aRingAlpha;
uniform float uPixel;
varying vec2 vLocal;
varying float vRadius;
varying vec3 vFill;
varying float vAlpha;
varying float vKind;
varying vec3 vRingColor;
varying float vRingAlpha;
void main() {
  float extent = aRadius + (aRingAlpha > 0.0 ? 9.0 : 4.0) * uPixel + 2.0 * uPixel;
  vLocal = position.xy * extent;
  vRadius = aRadius;
  vFill = aFill;
  vAlpha = aAlpha;
  vKind = aKind;
  vRingColor = aRingColor;
  vRingAlpha = aRingAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(aCenter + vLocal, 0.0, 1.0);
}
`;

function nodeFragment(): string {
  return /* glsl */ `
uniform float uPixel;
varying vec2 vLocal;
varying float vRadius;
varying vec3 vFill;
varying float vAlpha;
varying float vKind;
varying vec3 vRingColor;
varying float vRingAlpha;
void main() {
  float d = length(vLocal);
  float aa = max(0.95 * uPixel, 0.00001);
  vec3 col = vec3(0.0);
  float alpha = 0.0;
  if (vKind > 0.5) {
    float rw = ${MISSING_RING_WIDTH_PX.toFixed(2)} * uPixel;
    float ring = 1.0 - smoothstep(rw * 0.5 - aa, rw * 0.5 + aa, abs(d - vRadius));
    float angle = atan(vLocal.y, vLocal.x);
    float arcPx = angle * vRadius / max(uPixel, 0.00001);
    float f = fract(arcPx / 5.0);
    float dash = 1.0 - step(0.6, f);
    float core = ring * dash * vAlpha;
    float focus = 0.0;
    if (vRingAlpha > 0.0) {
      float fw = ${FOCUS_RING_WIDTH_PX.toFixed(2)} * uPixel;
      float fc = vRadius + rw + 2.4 * uPixel;
      focus = (1.0 - smoothstep(fw * 0.5 - aa, fw * 0.5 + aa, abs(d - fc))) * vRingAlpha;
    }
    alpha = core + focus * (1.0 - core);
    col = mix(vFill, vRingColor, clamp(focus / max(alpha, 0.0001), 0.0, 1.0));
  } else {
    float disc = 1.0 - smoothstep(vRadius - aa, vRadius + aa, d);
    vec2 n = vLocal / max(vRadius, 0.0001);
    float light = clamp(0.5 + 0.5 * dot(n, vec2(-0.38, 0.42)), 0.0, 1.0);
    float shade = mix(0.82, 1.18, light);
    vec3 c = vFill * shade;
    c *= 1.0 - 0.2 * smoothstep(0.75, 1.0, clamp(d / max(vRadius, 0.0001), 0.0, 1.0));
    float core = disc * vAlpha;
    float focus = 0.0;
    if (vRingAlpha > 0.0) {
      float fw = ${FOCUS_RING_WIDTH_PX.toFixed(2)} * uPixel;
      float rc = vRadius + 1.0 * uPixel + fw * 0.5;
      focus = (1.0 - smoothstep(fw * 0.5 - aa, fw * 0.5 + aa, abs(d - rc))) * vRingAlpha;
    }
    alpha = core + focus * (1.0 - core);
    col = mix(c, vRingColor, clamp(focus / max(alpha, 0.0001), 0.0, 1.0));
  }
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}
`;
}

const NODE_FRAGMENT = nodeFragment();

const HALO_VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aIntensity;
uniform float uPointScale;
varying vec3 vColor;
varying float vIntensity;
varying float vPhase;
void main() {
  vColor = aColor;
  vIntensity = aIntensity;
  vPhase = position.x * 0.071 + position.y * 0.093;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(aSize * uPointScale, 1.0, 512.0);
}
`;

const HALO_FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uPulse;
varying vec3 vColor;
varying float vIntensity;
varying float vPhase;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  float glow = pow(max(0.0, 1.0 - r), 2.4);
  float core = pow(max(0.0, 1.0 - r * 2.4), 1.8);
  float a = (glow * 0.5 + core * 0.45) * vIntensity;
  if (uPulse > 0.0) a *= 1.0 + uPulse * sin(uTime * 2.1 + vPhase);
  if (a < 0.003) discard;
  gl_FragColor = vec4(vColor, a);
  #include <colorspace_fragment>
}
`;

const SPARK_VERTEX = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uDpr;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vColor = aColor;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uDpr;
}
`;

const SPARK_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float r = length(p) * 2.0;
  if (r > 1.0) discard;
  float halo = pow(max(0.0, 1.0 - r), 2.2);
  float core = smoothstep(0.45, 0.0, r);
  float a = (halo * 0.55 + core * 0.85) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor * (0.85 + core * 0.85), a);
  #include <colorspace_fragment>
}
`;

/** Parses a CSS/d3 colour to linear RGB plus alpha (0..1). */
export function linearFromCss(css: string): [number, number, number, number] {
  const parsed = d3Rgb(css);
  const r = Number.isNaN(parsed.r)
    ? 0
    : Math.min(1, Math.max(0, parsed.r / 255));
  const g = Number.isNaN(parsed.g)
    ? 0
    : Math.min(1, Math.max(0, parsed.g / 255));
  const b = Number.isNaN(parsed.b)
    ? 0
    : Math.min(1, Math.max(0, parsed.b / 255));
  const color = new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace);
  const alpha = Number.isFinite(parsed.opacity)
    ? Math.min(1, Math.max(0, parsed.opacity))
    : 1;
  return [color.r, color.g, color.b, alpha];
}

export function createLinkMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: LINK_VERTEX,
    fragmentShader: LINK_FRAGMENT,
    uniforms: { uPixel: { value: 1 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
}

export function createNodeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: NODE_VERTEX,
    fragmentShader: NODE_FRAGMENT,
    uniforms: { uPixel: { value: 1 } },
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
}

export function createHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    uniforms: {
      uPointScale: { value: 1 },
      uTime: { value: 0 },
      uPulse: { value: 0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

export function createSparkMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SPARK_VERTEX,
    fragmentShader: SPARK_FRAGMENT,
    uniforms: { uDpr: { value: 1 } },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}
