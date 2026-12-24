// Martian ground: terrain mesh from the physics heightfield, far crater-rim landscape, layered soil shader, wheel tracks, boulders and pebbles.
import * as THREE from "three";
import { atmo } from "./atmosphere.js";
import { SUN_DIR } from "./weather.js";
import { makeRng } from "../../core/bench.js";

const BASE = "./assets/textures/mars/", TRACK_N = 4096, SHADE_N = 1024;
export const SHADOW_R = 15;                        // half size of the real-time shadow map around the rover (m); baked terrain shadow beyond

/** Height of everything that casts a long shadow, swept along the sun direction -> 0 shade .. 255 lit. */
function bakeShade(ctl) {
  const m = ctl.mission, R = m.half_extent, n = SHADE_N, c = (2 * R) / n, h = new Float32Array(n * n), out = new Uint8Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) h[i * n + j] = ctl._ground((j + 0.5) * c - R, (i + 0.5) * c - R);
  const ground = h.slice();
  for (const r of ctl.world.rocks) { if (r.dyn) continue; const e = Math.max(r.s, r.s * r.sy), k = Math.ceil(e / c), ci = Math.floor((r.p[1] + R) / c), cj = Math.floor((r.p[0] + R) / c);
    for (let i = ci - k; i <= ci + k; i++) for (let j = cj - k; j <= cj + k; j++) { if (i < 0 || j < 0 || i >= n || j >= n) continue; const dx = (j + 0.5) * c - R - r.p[0], dy = (i + 0.5) * c - R - r.p[1], u = (r.m[0] * dx + r.m[3] * dy) / r.s, v = (r.m[1] * dx + r.m[4] * dy) / (r.s * r.sy), q = u * u + v * v; if (q >= 1) continue;
      let w = Math.sqrt(1 - q); for (const f of m.archetypes[r.a]) if (f[2] > 0.02) w = Math.min(w, (f[3] - f[0] * u - f[1] * v) / f[2]); for (const f of m.archetypes[r.a]) if (f[0] * u + f[1] * v + f[2] * w > f[3] + 1e-3) w = -9;
      if (w > -5) h[i * n + j] = Math.max(h[i * n + j], r.p[2] + r.s * r.sz * w); } }
  // step one column towards the sun (its azimuth is mostly along x)
  const [sx, sy, sz] = SUN_DIR, dj = sx > 0 ? 1 : -1, di = sy / Math.abs(sx), drop = (c * sz) / Math.abs(sx), top = new Float32Array(n * n);
  for (let q = 0; q < n; q++) { const j = sx > 0 ? n - 1 - q : q; for (let i = 0; i < n; i++) { let t = -9; const jp = j + dj, ip = i + di, a = Math.floor(ip), f = ip - a;
    if (jp >= 0 && jp < n && a >= 0 && a < n - 1) t = top[a * n + jp] * (1 - f) + top[(a + 1) * n + jp] * f - drop; const g = h[i * n + j]; top[i * n + j] = Math.max(g, t); out[i * n + j] = 255 * (1 - Math.min(1, Math.max(0, (Math.max(t, g) - ground[i * n + j] - 0.015) / 0.05))); } }
  return out;
}

export class MarsTerrain {
  constructor(vis) { this.vis = vis; this.ctl = vis.demo.controller; this.renderer = vis.pipeline.renderer; }

  async load() {
    const { ctl, vis } = this, m = ctl.mission, R = m.half_extent, L = new THREE.TextureLoader();
    const tex = async (f, srgb) => { const t = await L.loadAsync(BASE + f + ".jpg"); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const bin = async (f) => (await fetch(BASE + f)).arrayBuffer();
    const [sandD, sandN, gravD, gravN, rockD, rockN, nasa, far, rocks] = await Promise.all([tex("sand_diff", 1), tex("sand_nor"), tex("gravel_diff", 1), tex("gravel_nor"), tex("rock_diff", 1), tex("rock_nor"), tex("nasa_ground", 1), bin("far.bin"), bin("rocks.bin")]);
    this.textures = [sandD, sandN, gravD, gravN, rockD, rockN, nasa];
    const data = (d, n, f, filter = THREE.LinearFilter) => { const t = new THREE.DataTexture(d, n, n, f); t.magFilter = t.minFilter = filter; t.needsUpdate = true; this.textures.push(t); return t; };
    const soil = data(ctl.soilData, m.soil_n, THREE.RGFormat), shade = data(bakeShade(ctl), SHADE_N, THREE.RedFormat);
    this._initTracks(R);
    const u = this.uniforms = { sandD: { value: sandD }, sandN: { value: sandN }, gravD: { value: gravD }, gravN: { value: gravN }, rockD: { value: rockD }, rockN: { value: rockN }, nasa: { value: nasa },
      soilT: { value: soil }, shadeT: { value: shade }, trackT: { value: this.tracks.texture }, uR: { value: R }, uFocus: { value: new THREE.Vector3() } };

    // ---- meshes ----
    const n = m.n, pos = new Float32Array(n * n * 3), idx = new Uint32Array((n - 1) * (n - 1) * 6); let k = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const o = (i * n + j) * 3; pos[o] = (j / (n - 1)) * 2 * R - R; pos[o + 1] = ctl.heights[i][j]; pos[o + 2] = R - (i / (n - 1)) * 2 * R; }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; idx.set([a, a + 1, a + n + 1, a, a + n + 1, a + n], k); k += 6; }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
    const [nr, nb] = new Int32Array(far, 0, 2), fz = new Float32Array(far, 8), fp = new Float32Array(nr * nb * 3), fi = [];
    for (let i = 0; i < nr * nb; i++) { fp[i * 3] = fz[i * 3]; fp[i * 3 + 1] = fz[i * 3 + 2]; fp[i * 3 + 2] = -fz[i * 3 + 1]; }
    for (let r = 0; r < nr - 1; r++) for (let b = 0; b < nb; b++) { const a = r * nb + b, c = r * nb + ((b + 1) % nb); fi.push(a, a + nb, c, c, a + nb, c + nb); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute("position", new THREE.BufferAttribute(fp, 3)); fg.setIndex(fi); fg.computeVertexNormals();
    // share normals along the border so the lighting is continuous
    const gn = g.attributes.normal, fn = fg.attributes.normal, border = [];
    for (let j = 0; j < n - 1; j++) border.push(j); for (let i = 0; i < n - 1; i++) border.push(i * n + n - 1); for (let j = n - 1; j > 0; j--) border.push((n - 1) * n + j); for (let i = n - 1; i > 0; i--) border.push(i * n);
    border.forEach((v, b) => { const s = new THREE.Vector3(gn.getX(v) + fn.getX(b), gn.getY(v) + fn.getY(b), gn.getZ(v) + fn.getZ(b)).normalize(); gn.setXYZ(v, s.x, s.y, s.z); fn.setXYZ(b, s.x, s.y, s.z); });
    const mat = this.material = this._groundMaterial(u);
    for (const q of [g, fg]) { const mesh = new THREE.Mesh(q, mat); mesh.receiveShadow = true; mesh.castShadow = q === g; vis.root.add(mesh); }
    this._rocks(rocks, u); this._pebbles(u);
  }

  _groundMaterial(u) {
    return atmo(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 }), (s) => {
      Object.assign(s.uniforms, u);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>
        uniform sampler2D sandD,sandN,gravD,gravN,rockD,rockN,nasa,soilT,shadeT,trackT; uniform float uR; uniform vec3 uFocus; vec3 gN; float gRough, gShade;
        float lum(vec3 c){ return dot(c,vec3(.3,.55,.15)); }
        // de-tiled lookups: two rotated, offset copies cross-faded by noise
        const mat2 RT=mat2(.788,-.616,.616,.788);
        vec3 tc(sampler2D t, vec2 p, float k){ return mix(texture2D(t,p).rgb,texture2D(t,RT*p*.83+vec2(.37,.71)).rgb,k); }
        vec2 tn(sampler2D t, vec2 p, float k){ vec2 a=texture2D(t,p).xy*2.-1., b=texture2D(t,RT*p*.83+vec2(.37,.71)).xy*2.-1.; return mix(a,b*RT,k); }
        float trackH(vec2 uv){ vec4 t=texture2D(trackT,uv); return -t.r*.12+t.b*.045+t.g*.007; }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
        { vec2 p=vec2(vWP.x,-vWP.z); float dist=length(vWP-cameraPosition), inside=step(max(abs(p.x),abs(p.y)),uR); vec2 muv=p/(2.*uR)+.5;
          vec3 Ng=normalize(vWN); float slope=1.-Ng.y; vec2 z=texture2D(soilT,clamp(muv,.002,.998)).rg;
          float m1=fb(p*.07), m2=fb(p*.31+4.), m3=fb(p*1.7+9.), k=smoothstep(.38,.62,fb(p*.42+2.));
          if(inside<.5){ z.x=mix(z.x,smoothstep(.56,.70,m1),smoothstep(30.,45.,length(p))); z.y=mix(z.y,smoothstep(.60,.70,fb(p*.045+20.)),smoothstep(30.,45.,length(p))); }
          float dune=smoothstep(.25,.75,z.x+(m3-.5)*.5), rock=smoothstep(.38,.62,z.y+(m3-.5)*.7+(m2-.5)*.3); rock=max(rock,smoothstep(.12,.30,slope+(m2-.5)*.12));
          vec3 cs=tc(sandD,p*.6,k), cg=tc(gravD,p*.42,k), cr=tc(rockD,p*.23,k), cn=tc(nasa,p*.55,k);
          { float nd=1.-smoothstep(3.,14.,dist); cg*=mix(1.,.35+.65*lum(texture2D(gravD,p*2.3).rgb)/.17,nd*.8); cr*=mix(1.,.45+.55*lum(texture2D(rockD,p*1.3).rgb)/.14,nd*.8); cn*=mix(1.,lum(texture2D(nasa,RT*p*2.7).rgb)/.12,nd*.5); }
          float ls=lum(cs)/.12, lg=lum(cg)/.17, lr=lum(cr)/.14, ln=lum(cn)/.12;
          vec3 dust=vec3(.335,.172,.090), sand=vec3(.205,.118,.074), bed=vec3(.330,.215,.140), grav=vec3(.250,.140,.083);
          float cover=smoothstep(.36,.66,m2*.6+m3*.4);                                   // bright dust over a darker gravel lag
          vec3 crust=mix(grav*(.35+.65*lg)*(.55+.45*ln),dust*(.72+.28*ln)*(.8+.2*lg),cover*.75);
          float seam=smoothstep(.75,.35,lr); vec3 bc=mix(bed*(.30+.70*lr),dust,.25*seam+.35*smoothstep(.45,.7,m3)); bc*=.9+.25*(m3-.5);
          float crest=0.; vec2 gr=vec2(0.);
          // wind ripples on the dunes, ~16 cm apart, across the wind
          { vec2 w=vec2(.8,.6); float ph=dot(p,w)*39.+7.*fb(p*.9)+2.5*ns(p*3.1), fade=1.-smoothstep(9.,26.,dist); crest=(sin(ph)*.5+.5)*fade; gr+=w*cos(ph+.5*sin(ph))*.30*fade*dune*(.55+.6*m3); }
          vec3 ds=mix(sand,dust,.30+.25*m2)*(.75+.25*ls)*(.92+.16*crest);
          diffuseColor.rgb=mix(mix(crust,bc,rock),ds,dune*(1.-rock*.85))*(.74+.52*m1); 
          float near=1.-smoothstep(18.,60.,dist);
          gr+=mix(mix(tn(gravN,p*.42,k)*.85+tn(gravN,p*2.3,k)*.7*near,tn(rockN,p*.23,k)*1.5+tn(rockN,p*.9,k)*.5*near,rock),tn(sandN,p*.8,k)*.5,dune*(1.-rock*.85));
          gRough=.97-.10*rock;
          // wheel tracks: compacted, slightly darker and smoother soil with tread marks and pushed-up edges
          if(inside>.5){ float e=1./${TRACK_N}.; vec4 t=texture2D(trackT,muv); float c=smoothstep(.02,.16,t.r); 
            vec2 dh=vec2(trackH(muv+vec2(e,0.))-trackH(muv-vec2(e,0.)),trackH(muv+vec2(0.,e))-trackH(muv-vec2(0.,e)))/(4.*uR*e); float tf=1.-smoothstep(12.,34.,dist);
            gr=mix(gr,gr*.3,c)-clamp(dh,-1.6,1.6)*tf*1.0; diffuseColor.rgb*=1.-c*(.26-.10*t.g)*(1.-rock*.7); diffuseColor.rgb*=1.+.10*t.b; }
          vec3 nw=normalize(Ng+vec3(-gr.x*-1.,0.,-gr.y)*.62); gN=normalize((viewMatrix*vec4(nw,0.)).xyz);
          float sr=smoothstep(${(SHADOW_R - 4).toFixed(1)},${(SHADOW_R - 1).toFixed(1)},max(abs(vWP.x-uFocus.x),abs(vWP.z-uFocus.z)));
          gShade=mix(1.,mix(1.,texture2D(shadeT,muv).r,inside),sr); }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=gRough;").replace("#include <normal_fragment_maps>", "normal=gN;")
      .replace("#include <lights_fragment_end>", "#include <lights_fragment_end>\nreflectedLight.directDiffuse*=gShade; reflectedLight.directSpecular*=gShade*.5;");
    }, "ground");
  }

  rockMaterial(u) {
    return atmo(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), (s) => {
      Object.assign(s.uniforms, u);
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform sampler2D rockD,rockN,shadeT; uniform float uR; uniform vec3 uFocus; vec3 gN; float gShade;")
        .replace("#include <color_fragment>", `#include <color_fragment>
          { vec3 N=normalize(vWN), w=pow(abs(N),vec3(5.)); w/=w.x+w.y+w.z; vec3 p=vOP*.55+vec3(diffuseColor.r*7.,0.,diffuseColor.r*3.);
            vec3 a=texture2D(rockD,p.zy).rgb*w.x+texture2D(rockD,p.xz).rgb*w.y+texture2D(rockD,p.xy).rgb*w.z; float l=dot(a,vec3(.33))/.13;
            vec3 g=(texture2D(rockN,p.zy).xyz*2.-1.)*w.x; vec3 h=(texture2D(rockN,p.xz).xyz*2.-1.)*w.y; vec3 q=(texture2D(rockN,p.xy).xyz*2.-1.)*w.z;
            vec3 nw=normalize(N+.75*(vec3(0.,g.y,g.x)+vec3(h.x,0.,h.y)+vec3(q.x,q.y,0.))); gN=normalize((viewMatrix*vec4(nw,0.)).xyz);
            float tone=diffuseColor.r; vec3 c=mix(vec3(.105,.078,.063),vec3(.215,.135,.092),tone)*(.4+.6*l);
            float d=smoothstep(.45,.95,nw.y+(fb(vWP.xz*5.)-.5)*.8)*.72; c=mix(c,vec3(.335,.172,.090)*(.8+.3*l),d); diffuseColor.rgb=c;
            vec2 muv=vec2(vWP.x,-vWP.z)/(2.*uR)+.5; gShade=1.; }`)
        .replace("#include <normal_fragment_maps>", "normal=gN;");
    }, "rock");
  }

  _rocks(buf, u) {
    const { ctl, vis } = this, m = ctl.mission, [na, nv, nf] = new Int32Array(buf, 0, 3), V = new Float32Array(buf, 12, na * nv * 3), F = new Uint16Array(buf, 12 + na * nv * 12, nf * 3), mat = this.rockMat = this.rockMaterial(u);
    const geos = [...Array(na)].map((_, a) => { const g = new THREE.BufferGeometry(), p = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) { const o = (a * nv + i) * 3; p[i * 3] = V[o]; p[i * 3 + 1] = V[o + 2]; p[i * 3 + 2] = -V[o + 1]; } g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setIndex(new THREE.BufferAttribute(F, 1)); g.computeVertexNormals(); return g; });
    const rng = makeRng(5), M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), col = new THREE.Color(); this.dyn = [];
    const setQ = (q) => Q.set(q[1], q[3], -q[2], q[0]);
    geos.forEach((g, a) => {
      const list = m.rocks.filter((r) => r.a === a && !r.dyn); if (!list.length) return; const inst = new THREE.InstancedMesh(g, mat, list.length);
      list.forEach((r, i) => { setQ(r.q); inst.setMatrixAt(i, M.compose(P.set(r.p[0], r.p[2], -r.p[1]), Q, S.set(r.s, r.s * r.sz, r.s * r.sy))); inst.setColorAt(i, col.setRGB(rng(), 0, 0)); });
      inst.castShadow = inst.receiveShadow = true; inst.frustumCulled = false; vis.root.add(inst);
    });
    m.rocks.forEach((r, i) => { if (!r.dyn) return; const mm = this.rockMat.clone(); atmoCopy(this.rockMat, mm); mm.color.setRGB(rng(), 0, 0); const me = new THREE.Mesh(geos[r.a], mm); me.scale.set(r.s, r.s * r.sz, r.s * r.sy); me.castShadow = me.receiveShadow = true; me.bodyID = ctl.rockBody[i]; vis.root.add(me); this.dyn.push([me, ctl.rockBody[i]]); });
    this.geos = geos;
  }

  _pebbles(u) {
    const { ctl, vis } = this, m = ctl.mission, R = m.half_extent, rng = makeRng(99), T = 7, w = (2 * R) / T, per = 1500, shapes = [0, 3, 6].map((a) => {
      const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position, d = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) { d.fromBufferAttribute(p, i).normalize(); let r = 1; for (const f of m.archetypes[a]) { const c = d.x * f[0] - d.z * f[1] + d.y * f[2]; if (c > 1e-3) r = Math.min(r, f[3] / c); } p.setXYZ(i, d.x * r, d.y * r, d.z * r); }
      g.computeVertexNormals(); return g; });
    this.tiles = []; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(), col = new THREE.Color();
    for (let ti = 0; ti < T; ti++) for (let tj = 0; tj < T; tj++) {
      const x0 = -R + tj * w, y0 = -R + ti * w, inst = new THREE.InstancedMesh(shapes[(ti + tj) % 3], this.rockMat, per); let c = 0, cl = [0, 0];
      for (let q = 0; q < per * 1.6 && c < per; q++) {
        if (q % 40 === 0) cl = [x0 + rng() * w, y0 + rng() * w];
        const loose = rng() < 0.3, x = loose ? x0 + rng() * w : Math.min(x0 + w, Math.max(x0, cl[0] + (rng() + rng() - 1) * 1.3)), y = loose ? y0 + rng() * w : Math.min(y0 + w, Math.max(y0, cl[1] + (rng() + rng() - 1) * 1.3)), z = ctl.soilAt(x, y);
        if (rng() < z[0] * 0.93) continue; const s = 0.007 + 0.045 * Math.pow(rng(), 6);
        inst.setMatrixAt(c, M.compose(P.set(x, ctl._ground(x, y) + s * 0.18, -y), Q.setFromEuler(E.set((rng() - 0.5) * 0.7, rng() * 6.28, (rng() - 0.5) * 0.7)), S.set(s, s * (0.5 + rng() * 0.4), s * (0.7 + rng() * 0.4)))); inst.setColorAt(c++, col.setRGB(rng(), 0, 0));
      }
      inst.count = c; inst.castShadow = inst.receiveShadow = true; inst.computeBoundingSphere(); vis.root.add(inst); this.tiles.push([inst, x0 + w / 2, -(y0 + w / 2)]);
    }
  }

  // ---- wheel tracks: stamped into a 1.5 cm texture as the wheels roll. r depth / 12 cm, g tread, b pushed-up edge ----
  _initTracks(R) {
    this.tracks = new THREE.WebGLRenderTarget(TRACK_N, TRACK_N, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const max = 64, g = this.stampGeo = new THREE.BufferGeometry(), id = [];
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(max * 12), 3)); g.setAttribute("aS", new THREE.BufferAttribute(new Float32Array(max * 16), 4));
    for (let i = 0; i < max; i++) id.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); g.setIndex(id);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: "attribute vec4 aS; varying vec4 vS; void main(){ vS=aS; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }",
      // vS: across (m), along (m, continuous distance), depth (m), slip
      fragmentShader: `varying vec4 vS; void main(){ float a=abs(vS.x), in_=1.-smoothstep(.050,.062,a), lug=smoothstep(.35,.65,abs(fract(vS.y/.042+a*5.)-.5)*2.)*in_*(1.-smoothstep(.15,.6,vS.w));
        float berm=smoothstep(.050,.068,a)*(1.-smoothstep(.070,.105,a)); gl_FragColor=vec4(clamp(vS.z/.12,0.,1.)*in_,lug*min(1.,vS.z/.006),berm*clamp(vS.z/.05,0.,1.),1.); }` });
    this.stampMesh = new THREE.Mesh(g, mat); this.stampMesh.frustumCulled = false; this.stampScene = new THREE.Scene(); this.stampScene.add(this.stampMesh);
    this.stampCam = new THREE.OrthographicCamera(-R, R, R, -R, 0, 10); this.stampCam.position.z = 5; this.last = [null, null, null, null]; this.along = [0, 0, 0, 0]; this._clear = true;
  }
  _stampTracks(yaw) {
    const r = this.renderer, P = this.stampGeo.attributes.position, A = this.stampGeo.attributes.aS; let k = 0; const c = Math.cos(yaw), s = Math.sin(yaw);
    this.ctl.terra.wheels.forEach((w, i) => {
      if (!w.contact || w.N < 2) { this.last[i] = null; return; } const l = this.last[i] || (this.last[i] = [w.p[0] - c * 0.03, w.p[1] - s * 0.03]), dx = w.p[0] - l[0], dy = w.p[1] - l[1], d = Math.hypot(dx, dy);
      if (d < 0.025) return; const n = Math.min(12, Math.ceil(d / 0.04)), dir = Math.sign(dx * c + dy * s) || 1;
      for (let q = 1; q <= n && k < 64; q++, k++) { const x = l[0] + (dx * q) / n, y = l[1] + (dy * q) / n, a0 = this.along[i] + (dir * d * q) / n;
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([u, v], e) => { const U = u * 0.035, Vv = v * 0.12; P.setXYZ(k * 4 + e, x + c * U - s * Vv, y + s * U + c * Vv, 0); A.setXYZW(k * 4 + e, Vv, a0 + U, w.z, Math.min(1, w.slipLP)); }); }
      this.along[i] += dir * d; this.last[i] = [w.p[0], w.p[1]];
    });
    if (!k && !this._clear) return;
    P.needsUpdate = A.needsUpdate = true; this.stampGeo.setDrawRange(0, k * 6);
    const t = r.getRenderTarget(), ac = r.autoClear, cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.autoClear = false; r.setRenderTarget(this.tracks);
    if (this._clear) { r.setClearColor(0, 0); r.clear(); this._clear = false; } if (k) r.render(this.stampScene, this.stampCam); r.setRenderTarget(t); r.autoClear = ac; r.setClearColor(cc, ca);
  }

  update(data, p) {
    if (this._resets !== this.ctl.resets) { this._resets = this.ctl.resets; this._clear = true; this.last.fill(null); }
    this._stampTracks(p.yaw); this.uniforms.uFocus.value.set(p.x, p.z, -p.y);
    for (const [me, b] of this.dyn) { me.position.set(data.xpos[b * 3], data.xpos[b * 3 + 2], -data.xpos[b * 3 + 1]); me.quaternion.set(data.xquat[b * 4 + 1], data.xquat[b * 4 + 3], -data.xquat[b * 4 + 2], data.xquat[b * 4]); }
    const cam = this.vis.demo.camera.position; for (const [t, x, z] of this.tiles) t.visible = Math.hypot(cam.x - x, cam.z - z) < 24;
  }
  dispose() { this.tracks.dispose(); this.stampGeo.dispose(); this.stampMesh.material.dispose(); for (const t of this.textures) t.dispose(); for (const g of this.geos) g.dispose(); }
}
function atmoCopy(a, b) { b.onBeforeCompile = a.onBeforeCompile; b.customProgramCacheKey = a.customProgramCacheKey; b.fog = false; }
