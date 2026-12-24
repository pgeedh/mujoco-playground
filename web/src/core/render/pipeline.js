// Shared HDR render pipeline: linear-light rendering -> ambient occlusion -> bloom -> filmic tone mapping -> film grade.
// Quality: ?quality=high|medium|low. Without it, the pipeline starts high and steps down if the frame rate cannot hold.
//   high   MSAA, GTAO, bloom, up to 1.5x pixel ratio | medium  MSAA, bloom | low  straight to screen, small shadow maps
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";

const LEVELS = ["low", "medium", "high"];

// One NaN/Inf pixel would be smeared over the whole frame by the bloom blur, so clean the HDR image first.
const SanitizeShader = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){ vec4 c=texture2D(tDiffuse,vUv); bvec3 bad=bvec3(isnan(c.r)||isinf(c.r),isnan(c.g)||isinf(c.g),isnan(c.b)||isinf(c.b));
      gl_FragColor=any(bad)?vec4(0.,0.,0.,1.):vec4(clamp(c.rgb,0.,200.),1.); }`,
};

// Runs after tone mapping, in display space.
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, grain: { value: 0.025 }, vignette: { value: 0.25 }, saturation: { value: 1 }, contrast: { value: 1 }, tint: { value: new THREE.Color(1, 1, 1) } },
  vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, grain, vignette, saturation, contrast; uniform vec3 tint; varying vec2 vUv;
    float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
    void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb*tint; float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,saturation); c=(c-.5)*contrast+.5; vec2 d=vUv-.5; c*=1.-vignette*smoothstep(.15,.75,dot(d,d)*2.);
      c+=(hash(gl_FragCoord.xy+fract(time)*61.7)-.5)*grain*(1.-.6*l); gl_FragColor=vec4(clamp(c,0.,1.),1.); }`,
};

/** GTAO that ignores transparent surfaces and anything flagged userData.noAO (glass, beacons, decals). */
class SceneAOPass extends GTAOPass {
  _overrideVisibility() {
    super._overrideVisibility();
    const cache = this._visibilityCache;
    this.scene.traverse((o) => { if ((o.isMesh || o.isSprite) && o.visible && (o.userData.noAO || (o.material && o.material.transparent))) { o.visible = false; cache.push(o); } });
  }
}

export class RenderPipeline {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pmrem = new THREE.PMREMGenerator(r);
    const q = new URLSearchParams(location.search).get("quality");
    this.auto = !LEVELS.includes(q); this.quality = this.auto ? "high" : q;
    this._fpsT = 0; this._fpsN = 0; this._bad = 0;
    this.resetLook();
    this._build();
  }

  /** Defaults; a mission's visuals adjust these in its constructor / load(). */
  resetLook() {
    const s = this.scene, r = this.renderer;
    s.background = new THREE.Color(0x0b0d10); s.fog = null; s.environment = null; s.environmentIntensity = 1; s.backgroundIntensity = 1; s.backgroundBlurriness = 0;
    if (this._env) { this._env.dispose(); this._env = null; }
    r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1;
    this.look = { aoRadius: 0.35, aoIntensity: 1, bloom: 0.15, bloomRadius: 0.5, bloomThreshold: 1.0, grain: 0.025, vignette: 0.25, saturation: 1.08, contrast: 1.04, tint: new THREE.Color(1, 1, 1) };
    this._frames = 0; this._bad = 0;
  }

  /** Image-based lighting from an equirectangular .hdr file. */
  async loadHDRI(url, { background = false, intensity = 1 } = {}) {
    const tex = await new HDRLoader().loadAsync(url);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    this._setEnv(this.pmrem.fromEquirectangular(tex), intensity);
    if (background) this.scene.background = tex; else tex.dispose();
    return tex;
  }
  /** Image-based lighting captured from a (procedural) THREE.Scene, e.g. a room with emissive ceiling panels or a sky dome. */
  envFromScene(envScene, { intensity = 1, sigma = 0.02, near = 0.1, far = 1000 } = {}) { this._setEnv(this.pmrem.fromScene(envScene, sigma, near, far), intensity); }
  _setEnv(rt, intensity) { if (this._env) this._env.dispose(); this._env = rt; this.scene.environment = rt.texture; this.scene.environmentIntensity = intensity; }

  _build() {
    const w = window.innerWidth, h = window.innerHeight, r = this.renderer, level = LEVELS.indexOf(this.quality);
    if (this.composer) { this.composer.passes.forEach((p) => p.dispose && p.dispose()); this.composer.dispose(); this.composer = null; }
    r.setPixelRatio(level === 2 ? Math.min(window.devicePixelRatio, 1.5) : level === 1 ? Math.min(window.devicePixelRatio, 1.15) : 0.85);
    r.setSize(w, h);
    this.gtao = this.bloom = this.grade = null;
    if (level === 0) return;
    const pr = r.getPixelRatio();
    const target = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: 4 });
    const c = this.composer = new EffectComposer(r, target); c.setPixelRatio(pr); c.setSize(w, h);
    c.addPass(new RenderPass(this.scene, this.camera));
    if (level === 2) {
      const g = this.gtao = new SceneAOPass(this.scene, this.camera, w, h);
      g.updateGtaoMaterial({ radius: this.look.aoRadius, distanceExponent: 1.5, thickness: 1, scale: 1.1, samples: 12, screenSpaceRadius: false });
      g.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 12 });
      c.addPass(g);
    }
    c.addPass(new ShaderPass(SanitizeShader));
    c.addPass(this.bloom = new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.15, 0.5, 1));
    c.addPass(new OutputPass());
    c.addPass(this.grade = new ShaderPass(GradeShader));
  }

  setQuality(q) { if (q !== this.quality) { this.quality = q; this._build(); } }
  setSize(w, h) { this.renderer.setSize(w, h); if (this.composer) this.composer.setSize(w, h); }

  render(dt) {
    const L = this.look;
    if (!this.composer) this.renderer.render(this.scene, this.camera);
    else {
      if (this.gtao) { this.gtao.blendIntensity = L.aoIntensity; this.gtao.gtaoMaterial.uniforms.radius.value = L.aoRadius; }
      this.bloom.strength = L.bloom; this.bloom.radius = L.bloomRadius; this.bloom.threshold = L.bloomThreshold;
      const u = this.grade.uniforms; u.time.value = performance.now() / 1000;
      for (const k of ["grain", "vignette", "saturation", "contrast"]) u[k].value = L[k]; u.tint.value.copy(L.tint);
      this.composer.render(dt);
    }
    if (this.auto) this._adapt(dt);
  }

  // Three slow seconds in a row (< 42 fps) drop one quality level. Shader compilation at the start is ignored.
  _adapt(dt) {
    if (document.hidden || ++this._frames < 150 || dt <= 0) { this._fpsT = this._fpsN = 0; return; }
    this._fpsT += dt; this._fpsN++;
    if (this._fpsT < 1) return;
    this._bad = this._fpsN / this._fpsT < 42 ? this._bad + 1 : 0; this._fpsT = this._fpsN = 0;
    const i = LEVELS.indexOf(this.quality);
    if (this._bad >= 3 && i > 0) { this._bad = 0; this._frames = 0; this.setQuality(LEVELS[i - 1]); console.info("[render] quality ->", this.quality); }
  }
}
