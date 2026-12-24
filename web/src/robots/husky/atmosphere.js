// Mars air: one sky function used by the sky dome, the image-based lighting and the aerial perspective on every surface, so they always match.
import * as THREE from "three";
import { SUN_DIR } from "./weather.js";
export const SUN3 = new THREE.Vector3(SUN_DIR[0], SUN_DIR[2], -SUN_DIR[1]);      // towards the sun, three.js axes

export const SKY_GLSL = `
  const vec3 SUN = vec3(${SUN3.x.toFixed(5)}, ${SUN3.y.toFixed(5)}, ${SUN3.z.toFixed(5)});
  // Butterscotch from iron-oxide dust; the same dust forward-scatters blue, so the sky around the sun turns blue-grey.
  vec3 marsSky(vec3 d){ float e=max(d.y,0.), mu=dot(d,SUN);
    vec3 c=mix(vec3(.60,.375,.215),vec3(.235,.150,.098),pow(e,.52)); c*=.80+.28*mu*.5+.14;
    c+=vec3(.30,.215,.14)*pow(max(mu,0.),5.)*.55; c=mix(c,vec3(.60,.62,.65),.62*pow(max(mu,0.),42.)); c+=vec3(.75,.88,1.05)*pow(max(mu,0.),420.)*1.1; return c; }`;
const FOG_GLSL = `{ vec3 fd=vWP-cameraPosition; float L=length(fd); fd/=L; float f=1.-exp(-L*.0034*exp(-max(0.,vWP.y)*.012)); fd.y=max(fd.y,.015);
    gl_FragColor.rgb=mix(gl_FragColor.rgb,marsSky(normalize(fd))*.97,f); }`;
export const NOISE_GLSL = `
  float hs(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
  float fb(vec2 p){ return ns(p)*.5+ns(p*2.03+7.1)*.27+ns(p*4.1+3.7)*.15+ns(p*8.3+1.3)*.08; }`;

/** Adds world position / normal varyings and the matching aerial perspective to a standard material. `patch(shader)` may edit it further. */
export function atmo(mat, patch, key = "") {
  mat.fog = false;
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying vec3 vOP;")
      .replace("#include <project_vertex>", `#include <project_vertex>
        vec4 aw=vec4(transformed,1.); vec3 an=objectNormal; vOP=position;
        #ifdef USE_INSTANCING
          aw=instanceMatrix*aw; an=mat3(instanceMatrix)*(an/vec3(dot(instanceMatrix[0],instanceMatrix[0]),dot(instanceMatrix[1],instanceMatrix[1]),dot(instanceMatrix[2],instanceMatrix[2])));
        #endif
        vWP=(modelMatrix*aw).xyz; vWN=normalize(transpose(inverse(mat3(modelMatrix)))*an);`);
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying vec3 vOP;" + SKY_GLSL + NOISE_GLSL)
      .replace("#include <tonemapping_fragment>", FOG_GLSL + "\n#include <tonemapping_fragment>");
    if (patch) patch(s);
  };
  mat.customProgramCacheKey = () => "atmo" + key;
  return mat;
}

/** Hardware that has been out in the dust: settles on upward faces and low down, thins the gloss. */
export function dusty(mat, amount = 0.5, key = "") {
  return atmo(mat, (s) => {
    s.uniforms.uDust = { value: amount };
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uDust; float gDust;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        { float up=max(0.,normalize(vWN).y); vec2 q=vOP.xz*9.+vOP.y*5.; float n=fb(q)*.6+fb(q*4.7)*.4;
          gDust=clamp(uDust*(.22+up*.75)*smoothstep(.22,.72,n+uDust*.25)+uDust*.12,0.,.92); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.33,.175,.095)*(.85+.3*n),gDust); }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.95,gDust);")
      .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor*=1.-gDust;");
  }, "dust" + key);
}

export function skyMaterial(disk = true) {
  return new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: disk, fog: false,
    vertexShader: "varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `varying vec3 vD; ${SKY_GLSL} ${NOISE_GLSL}
      void main(){ vec3 d=normalize(vD), c=marsSky(d); 
        ${disk ? `float w=fb(vec2(atan(d.z,d.x)*3.,d.y*16.))-.5; c*=1.+.07*w*smoothstep(.02,.25,d.y)*(1.-smoothstep(.3,.8,d.y));
        float a=acos(clamp(dot(d,SUN),-1.,1.)); c+=vec3(1.,.97,.93)*38.*(1.-smoothstep(.0042,.0052,a));` : "if(d.y<0.) c=mix(c,vec3(.235,.128,.072),smoothstep(0.,.06,-d.y));"}
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
}
