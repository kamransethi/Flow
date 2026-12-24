/**
 * GLSL and material factories for the cinematic 3D graph (spec 183).
 * Kept as source strings so the renderer owns only one WebGL scene and no DOM.
 */
import * as THREE from "three";
import { getCSSVar } from "./defaults";

const CORE_VERTEX = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vColor = instanceColor;
    vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vec3 n = normalize(mat3(instanceMatrix) * normal);
    vNormal = normalize(normalMatrix * n);
    vViewDir = normalize(-mvPosition.xyz);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const CORE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying vec3 vNormal;
  varying vec3 vViewDir;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vViewDir);
    float ndv = clamp(dot(n, v), 0.0, 1.0);
    vec3 lightDir = normalize(vec3(-0.35, 0.55, 0.8));
    float diff = 0.42 + 0.58 * clamp(dot(n, lightDir), 0.0, 1.0);
    float rim = pow(1.0 - ndv, 2.2);
    vec3 col = vColor * diff + vColor * rim * 0.85 + vec3(0.16) * pow(ndv, 7.0);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const HALO_VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aShape;
  attribute float aIntensity;
  uniform float uScale;
  uniform float uMaxPointSize;
  varying vec3 vColor;
  varying float vShape;
  varying float vIntensity;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 0.1);
    gl_PointSize = clamp(aSize * uScale / dist, 1.5, uMaxPointSize);
    if (-mv.z < 0.1) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }
    vColor = aColor;
    vShape = aShape;
    vIntensity = aIntensity;
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vShape;
  varying float vIntensity;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = 0.0;
    float alpha;
    if (vShape > 0.5) {
      float ring = smoothstep(0.2, 0.0, abs(r - 0.62));
      float ghost = smoothstep(0.55, 0.0, r) * 0.08;
      alpha = ring * 0.95 + ghost;
    } else {
      core = smoothstep(0.3, 0.0, r);
      float halo = pow(max(0.0, 1.0 - r), 2.4);
      alpha = core * 0.88 + halo * 0.24;
    }
    vec3 rgb = vColor * (0.78 + 0.3 * core) + vec3(0.1) * core;
    float a = clamp(alpha * vIntensity, 0.0, 1.0);
    if (a <= 0.001) discard;
    gl_FragColor = vec4(rgb, a);
    #include <colorspace_fragment>
  }
`;

const SPARK_VERTEX = /* glsl */ `
  attribute vec3 aCtrl;
  attribute vec3 aP1;
  attribute vec3 aColor;
  attribute float aPhase;
  attribute float aSpeed;
  uniform float uTime;
  uniform float uScale;
  uniform float uMinPoint;
  uniform float uMaxPoint;
  varying vec3 vColor;
  varying float vFade;
  void main() {
    float t = fract(aPhase + uTime * aSpeed);
    float u = 1.0 - t;
    vec3 p = u * u * position + 2.0 * u * t * aCtrl + t * t * aP1;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float dist = max(-mv.z, 0.1);
    gl_PointSize = clamp(1.25 * uScale / dist, uMinPoint, uMaxPoint);
    if (-mv.z < 0.1) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }
    vColor = aColor;
    vFade = 0.25 + 0.75 * sin(3.14159265 * clamp(t, 0.0, 1.0));
  }
`;

const SPARK_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vFade;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;
    float core = smoothstep(0.5, 0.0, r);
    float halo = pow(max(0.0, 1.0 - r), 2.0);
    vec3 col = mix(vColor, vec3(1.0), 0.55 * core);
    float a = clamp(core * 0.95 + halo * 0.42, 0.0, 1.0) * vFade;
    gl_FragColor = vec4(col, a);
    #include <colorspace_fragment>
  }
`;

export function createCoreMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: CORE_VERTEX,
    fragmentShader: CORE_FRAGMENT,
  });
}

export function createHaloMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uScale: { value: 900 },
      uMaxPointSize: { value: 180 },
    },
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function createSparkMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: 900 },
      uMinPoint: { value: 3 },
      uMaxPoint: { value: 22 },
    },
    vertexShader: SPARK_VERTEX,
    fragmentShader: SPARK_FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function rgba(hex: string, alpha: number): string {
  const c = new THREE.Color(hex);
  return `rgba(${Math.round(c.r * 255)}, ${Math.round(c.g * 255)}, ${Math.round(c.b * 255)}, ${alpha})`;
}

export function makeRadialTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const white = getCSSVar("--graph-label-active");
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, rgba(white, 0.85));
    g.addColorStop(0.32, rgba(white, 0.42));
    g.addColorStop(0.7, rgba(white, 0.1));
    g.addColorStop(1, rgba(white, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeRingTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const white = getCSSVar("--graph-label-active");
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = white;
    ctx.lineWidth = 2.4;
    ctx.shadowColor = white;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.arc(64, 64, 40, 0, Math.PI * 2);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
