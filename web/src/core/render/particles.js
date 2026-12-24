// Soft, lit, billboarded particles (steam, dust, smoke): one draw call, noise-shaped puffs, size/opacity over life.
//   const steam = new Particles({ max: 800, color: 0xffffff, opacity: 0.2, size: [0.1, 0.9], life: 2.5, drag: 0.8, gravity: 0.3 });
//   scene.add(steam.points); steam.emit(x,y,z, vx,vy,vz, {life, size}); steam.update(dt, windVec3?); steam.dispose();
// Coordinates are three.js (y up). `gravity` is the vertical acceleration (negative falls, positive is buoyancy).
import * as THREE from "three";

export class Particles {
  constructor({ max = 500, color = 0xffffff, opacity = 0.3, size = [0.1, 0.6], life = 2, drag = 0.5, gravity = 0, additive = false, floor = null, light = 1 } = {}) {
    Object.assign(this, { max, sizeRange: size, life, drag, gravity, floor }); this.next = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.data = new Float32Array(max * 4);                       // normalised age (>= 1 is dead), size multiplier, random, unused
    this.lifeOf = new Float32Array(max).fill(1); for (let i = 0; i < max; i++) this.data[i * 4] = 2;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aData", new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity }, uSize: { value: new THREE.Vector2(...size) }, uLight: { value: light }, uH: { value: 720 } },
      vertexShader: `attribute vec4 aData; uniform vec2 uSize; uniform float uH; varying float vAge, vR; 
        #include <fog_pars_vertex>
        void main(){ vAge=aData.x; vR=aData.z; vec4 mvPosition=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*mvPosition;
          float s=mix(uSize.x,uSize.y,sqrt(clamp(vAge,0.,1.)))*aData.y; gl_PointSize=vAge>=1.?0.:min(500.,s*projectionMatrix[1][1]*uH*.5/max(.05,-mvPosition.z));
          if(vAge>=1.) gl_Position=vec4(2.,2.,2.,1.);
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 uColor; uniform float uOpacity, uLight; varying float vAge, vR;
        #include <fog_pars_fragment>
        float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ vec2 p=gl_PointCoord*2.-1.; float a=vR*6.283+vAge*(vR-.5)*2.; p=mat2(cos(a),-sin(a),sin(a),cos(a))*p;
          float d=length(p), k=n(p*2.2+vR*40.)*.6+n(p*5.+vR*90.)*.4; float m=smoothstep(1.,.0,d+k*.55-.15);
          float alpha=m*m*uOpacity*smoothstep(0.,.08,vAge)*(1.-smoothstep(.35,1.,vAge)); if(alpha<.003) discard;
          gl_FragColor=vec4(uColor*uLight*(.78+.35*k),alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false; this.points.renderOrder = 10;
    this.points.onBeforeRender = (r) => { const t = r.getRenderTarget(); this.material.uniforms.uH.value = t ? t.height : r.domElement.height; };
  }
  emit(x, y, z, vx, vy, vz, { life = this.life, size = 1 } = {}) {
    const i = this.next; this.next = (i + 1) % this.max;
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.data.set([0, size, Math.random(), 0], i * 4); this.lifeOf[i] = life;
  }
  clear() { for (let i = 0; i < this.max; i++) this.data[i * 4] = 2; }
  update(dt, wind = null) {
    const p = this.pos, v = this.vel, k = Math.exp(-this.drag * dt), wx = wind ? wind.x : 0, wy = wind ? wind.y : 0, wz = wind ? wind.z : 0;
    for (let i = 0, j = 0; i < this.max; i++, j += 3) {
      if (this.data[i * 4] >= 1) continue;
      this.data[i * 4] += dt / this.lifeOf[i];
      v[j] = wx + (v[j] - wx) * k; v[j + 1] = wy + (v[j + 1] - wy) * k + this.gravity * dt; v[j + 2] = wz + (v[j + 2] - wz) * k;
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt;
      if (this.floor !== null && p[j + 1] < this.floor) { p[j + 1] = this.floor; v[j + 1] *= -0.1; }
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.aData.needsUpdate = true;
  }
  dispose() { this.points.removeFromParent(); this.points.geometry.dispose(); this.material.dispose(); }
}
