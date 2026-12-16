import * as THREE from "three";
import type { Kit } from "./objects";
import type { ScenePalette } from "./palette";

/**
 * A directory reference drawn as a glowing ribbon that faces the camera. The
 * curve is evaluated in the vertex shader, so moving an end is two uniforms.
 */

const SEGMENTS = 40;

const ribbon = (() => {
  let geometry: THREE.BufferGeometry | null = null;
  return () => {
    if (geometry) return geometry;
    const position: number[] = [];
    const index: number[] = [];
    for (let i = 0; i <= SEGMENTS; i++) position.push(i / SEGMENTS, -1, 0, i / SEGMENTS, 1, 0);
    for (let i = 0; i < SEGMENTS; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setIndex(index);
    return geometry;
  };
})();

const VERTEX = /* glsl */ `
  uniform vec3 uFrom; uniform vec3 uTo; uniform float uWidth; uniform float uGrow;
  varying float vT; varying float vSide; varying float vLength;
  void main() {
    float t = position.x * uGrow;
    vec3 d = uTo - uFrom;
    vec3 p1 = uFrom + vec3(d.x * 0.08, 0.0, max(0.5, abs(d.z) * 0.6));
    vec3 p2 = uTo + vec3(0.0, max(0.9, abs(d.y) * 0.62), 0.0);
    float s = 1.0 - t;
    vec3 p = s*s*s*uFrom + 3.0*s*s*t*p1 + 3.0*s*t*t*p2 + t*t*t*uTo;
    vec3 tangent = 3.0*s*s*(p1-uFrom) + 6.0*s*t*(p2-p1) + 3.0*t*t*(uTo-p2);
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    vec3 viewTangent = normalize((modelViewMatrix * vec4(tangent, 0.0)).xyz);
    vec3 side = normalize(cross(viewTangent, normalize(-view.xyz)));
    view.xyz += side * position.y * uWidth;
    vT = t; vSide = position.y; vLength = length(d);
    gl_Position = projectionMatrix * view;
  }
`;

const FRAGMENT = /* glsl */ `
  uniform vec3 uColor; uniform float uTime; uniform float uOpacity; uniform float uFlow; uniform float uDash; uniform float uGlow;
  varying float vT; varying float vSide; varying float vLength;
  void main() {
    float across = abs(vSide);
    float core = 1.0 - smoothstep(0.16, 0.3, across);
    float glow = exp(-across * across * 6.0) * uGlow * (1.0 - smoothstep(0.8, 1.0, across));
    float phase = fract(vT * vLength * 0.28 - uTime * uFlow);
    float pulse = smoothstep(0.72, 0.97, phase) * (1.0 - smoothstep(0.97, 1.0, phase));
    float dash = mix(1.0, step(0.45, fract(vT * vLength * 2.0 - uTime * 0.8)), uDash);
    float alpha = (core * 0.62 + glow * 0.5 + pulse * (core + glow)) * dash * uOpacity;
    gl_FragColor = vec4(mix(uColor, vec3(1.0), pulse * core * 0.55 * uGlow), min(alpha, 1.0));
    #include <colorspace_fragment>
  }
`;

export type EdgeTone = "normal" | "shared" | "path" | "alert" | "rejected";

export class EdgeView {
  readonly group = new THREE.Group();
  alive = true;
  private readonly material: THREE.ShaderMaterial;
  private readonly cone: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly color = new THREE.Color();
  private opacity = 0;
  private grow = 0;
  private tone: EdgeTone = "normal";
  private dim = false;

  constructor(
    readonly parentId: string,
    readonly childId: string,
    kit: Kit,
    private readonly palette: ScenePalette,
  ) {
    const blending = palette.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending,
      uniforms: {
        uFrom: { value: new THREE.Vector3() }, uTo: { value: new THREE.Vector3() }, uColor: { value: this.color },
        uWidth: { value: 0.13 }, uGrow: { value: 0 }, uTime: { value: 0 }, uOpacity: { value: 0 },
        uFlow: { value: 0.25 }, uDash: { value: 0 }, uGlow: { value: palette.additive ? 1 : 0.35 },
      },
    });
    const mesh = new THREE.Mesh(ribbon(), this.material);
    mesh.frustumCulled = false;
    this.cone = new THREE.Mesh(kit.cone, new THREE.MeshBasicMaterial({ transparent: true }));
    this.group.add(mesh, this.cone);
    this.setTone("normal", false);
  }

  setTone(tone: EdgeTone, dim: boolean): void {
    this.tone = tone;
    this.dim = dim;
    const { palette } = this;
    this.color.set({ normal: palette.edge, shared: palette.edgeShared, path: palette.edgePath, alert: palette.alert, rejected: palette.alert }[tone]);
    this.cone.material.color.copy(this.color);
    const { uniforms } = this.material;
    uniforms.uWidth.value = tone === "normal" ? 0.12 : tone === "shared" ? 0.15 : 0.2;
    uniforms.uFlow.value = tone === "path" || tone === "alert" ? 0.7 : 0.25;
    uniforms.uDash.value = tone === "rejected" ? 1 : 0;
  }

  /** Returns false once a removed edge has faded out. */
  update(from: THREE.Vector3, to: THREE.Vector3, blend: number, time: number): boolean {
    const visible = this.dim ? 0.18 : this.tone === "normal" ? 0.75 : 1;
    this.opacity += ((this.alive ? visible : 0) - this.opacity) * blend;
    this.grow += (1 - this.grow) * blend;
    const { uniforms } = this.material;
    uniforms.uFrom.value.set(from.x, from.y + 0.06, from.z + 0.28);
    uniforms.uTo.value.set(to.x, to.y + 1.5, to.z);
    uniforms.uOpacity.value = this.opacity;
    uniforms.uGrow.value = this.grow;
    uniforms.uTime.value = time;
    this.cone.position.set(to.x, to.y + 1.4, to.z);
    this.cone.material.opacity = this.grow > 0.9 ? this.opacity : 0;
    return this.alive || this.opacity > 0.02;
  }

  dispose(): void {
    this.material.dispose();
    this.cone.material.dispose();
  }
}
