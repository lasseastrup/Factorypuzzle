/* One way of being lit, shared by everything: the same sun, the same drifting cloud shadow, the same air.

   Rather than write materials, we take three's physical one and dress it. `dress()` adds the per-vertex
   surface description that kit.ts writes, the weather, the wave of colour that rolls out when a level
   is finished, and aerial perspective. Values are held in one shared set of uniforms; whichever world is
   about to be drawn writes its own into them first. */

import * as THREE from 'three';
import { noiseTexture } from './noise.ts';

export const LIVES = 8,
  LAMPS = 10;
const v3 = (x = 0, y = 0, z = 0) => ({ value: new THREE.Vector3(x, y, z) });
const v4 = (x = 0, y = 0, z = 0, w = 0) => ({ value: new THREE.Vector4(x, y, z, w) });
export const U = {
  uNoise: { value: null as THREE.Texture | null },
  uTime: { value: 0 },
  uSunDir: v3(0.4, 0.6, 0.3),
  uSunCol: v3(1, 1, 1),
  uFogCol: v3(0.7, 0.8, 0.9),
  uFogSun: v3(1, 0.85, 0.6),
  uFog: v4(0.004, 0.05, 0, 0.96), // density, falloff with height, base height, most it can hide
  uCloud: v4(0.012, 0.5, 0.01, 0.004), // scale, depth of shadow, drift
  uWeather: v4(0, 0, 0, 0), // wet, snow, dust, night
  uLife: { value: Array.from({ length: LIVES }, () => new THREE.Vector4(0, 0, -100, 8)) },
  uLifeOn: { value: new Float32Array(LIVES) }, // which of them are still spreading
  uLifeAll: { value: 0 }, // 1: everything is awake
  uWind: v4(1, 0.3, 1, 0), // direction, strength
  uFocus: v4(0, 0, 0, 0),
  uOpen: v4(0, 0, 0, 0), // the page somebody is working on: middle, and half its size
  /** small warm lights: position, and strength */
  uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uLampCol: v3(1, 0.62, 0.28),
};

export const GLSL_COMMON = /* glsl */ `
uniform sampler2D uNoise; uniform float uTime; uniform vec4 uOpen;
uniform vec3 uSunDir, uSunCol, uFogCol, uFogSun; uniform vec4 uFog, uCloud, uWeather, uWind; uniform vec4 uLife[${LIVES}]; uniform float uLifeAll; uniform float uLifeOn[${LIVES}]; uniform vec4 uLamp[${LAMPS}]; uniform vec3 uLampCol;
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/* how awake the land is here */
float lifeAt(vec2 p){
  float n = textureLod(uNoise, p * .021, 0.).r * 7. + textureLod(uNoise, p * .11, 0.).r * 2.4, a = uLifeAll;
  for (int i = 0; i < ${LIVES}; i++) { vec4 L = uLife[i]; if (L.z > -50.) a = max(a, 1. - smoothstep(L.z - L.w, L.z, distance(p, L.xy) + n)); }
  return a;
}
/* the leading edge of the wave, for glitter */
float lifeEdge(vec2 p){
  float n = textureLod(uNoise, p * .021, 0.).r * 7. + textureLod(uNoise, p * .11, 0.).r * 2.4, a = 0.;
  for (int i = 0; i < ${LIVES}; i++) { vec4 L = uLife[i]; if (uLifeOn[i] > 0.) { float d = distance(p, L.xy) + n; a = max(a, uLifeOn[i] * smoothstep(L.z - L.w * 1.4, L.z - L.w * .3, d) * (1. - smoothstep(L.z - L.w * .3, L.z, d))); } }
  return a;
}
/* The noise is drawn on a square lattice, and where its lines run along the picture the eye finds them. So it is laid askew. */
vec2 askew(vec2 p){ return vec2(p.x * .82 + p.y * .572, p.y * .82 - p.x * .572); }
vec2 aslant(vec2 p){ return vec2(p.x * .94 - p.y * .341, p.y * .94 + p.x * .341); }
float cloudShade(vec3 p){
  vec2 q = (p.xz - uSunDir.xz / max(.2, uSunDir.y) * p.y) * uCloud.x + uTime * uCloud.zw;
  float n = texture2D(uNoise, askew(q)).r * .65 + texture2D(uNoise, aslant(q) * 2.7 + .3).r * .35;
  return 1. - uCloud.y * smoothstep(.46, .62, n);
}
vec3 airlight(vec3 col, vec3 p){
  vec3 d = p - cameraPosition; float L = length(d); vec3 v = d / max(L, 1e-3);
  /* worked out from the far end, which stays sane however high the camera is */
  float e1 = exp(-clamp((p.y - uFog.z) * uFog.y, -4., 8.)), x = max((cameraPosition.y - p.y) * uFog.y, -18.);
  float od = uFog.x * e1 * L * (abs(x) < 1e-3 ? 1. : (1. - exp(-x)) / x);
  float f = min(1. - exp(-od), uFog.w), s = max(dot(v, uSunDir), 0.);
  return mix(col, mix(uFogCol, uFogSun, clamp(pow(max(s, 0.), 5.) * .75 + pow(max(s, 0.), 40.) * .3, 0., 1.)), f);
}
/* lanterns: too many for real lights, so they are added by hand */
vec3 lampLight(vec3 p, vec3 n){ vec3 s = vec3(0.); for (int i = 0; i < ${LAMPS}; i++) { vec4 L = uLamp[i]; if (L.w > 0.) { vec3 d = L.xyz - p; float q = dot(d, d); s += uLampCol * L.w * (.25 + .75 * max(0., dot(n, d) / sqrt(q + .01))) / (1. + q * .16) * smoothstep(420., 60., q); } } return s; }
vec3 heatGlow(float h){ return vec3(1., .16, .015) * h * h * 2.2 + vec3(1., .5, .12) * h * h * h * h * 5. + vec3(1., .85, .55) * pow(max(h, 0.), 9.) * 5.; }
`;

/* Turns the numbers kit.ts wrote on each vertex into a finish. */
const GLSL_SURFACE = /* glsl */ `
#ifndef SNOWK
#define SNOWK 1.
#endif
void finish(inout vec3 base, inout float metal, inout float rough, inout vec3 emit, vec4 S, vec3 op, vec3 on, vec3 wp, vec3 wn){
  float pat = floor(S.w + .02), edge = step(.2, fract(S.w + .02));
  vec3 an = abs(on);
  vec2 uv = an.y > .62 ? op.xz : an.x > an.z ? op.zy : op.xy;
  vec4 n = texture2D(uNoise, uv * .42), f = texture2D(uNoise, uv * 1.9 + .37);
  metal = S.x; rough = S.y;
  if (pat < .5) {                         /* enamel: glossy, chipped at the edges */
    base *= .84 + .3 * n.r;
    float chip = edge * smoothstep(.5, .66, f.g * .4 + n.r * .75);
    vec2 cu = uv * 7.; float cell = hash12(floor(cu)); vec2 cp = fract(cu) - .5 + (vec2(hash12(floor(cu) + 7.), hash12(floor(cu) + 19.)) - .5) * .5;
    chip = max(chip, step(.93, cell) * smoothstep(.13, .06, length(cp * vec2(1., 1.7)) + (f.b - .5) * .22) * .8);
    base = mix(base, vec3(.4, .38, .36), chip * .85); metal = mix(metal, .9, chip); rough = mix(rough + (n.b - .5) * .1, .42, chip);
  } else if (pat < 1.5) {                 /* cast */
    base *= .74 + .5 * n.r; rough = clamp(rough + (f.b - .5) * .4, .2, 1.);
    base = mix(base, base * 1.9 + .03, edge * smoothstep(.35, .7, f.r)); rough -= edge * .16;
  } else if (pat < 2.5) {                 /* brushed */
    float s = texture2D(uNoise, uv * vec2(.35, 2.2)).a; base *= .82 + .34 * s; rough = clamp(rough + (s - .5) * .3, .08, 1.); rough -= edge * .1;
  } else if (pat < 3.5) {                 /* brass, handled */
    float t = smoothstep(.38, .72, n.r * .7 + f.g * .3); base *= mix(vec3(.72, .62, .5), vec3(1.08), t); rough = clamp(rough + (1. - t) * .2 - edge * .1, .06, 1.); base *= 1. + edge * .25;
  } else if (pat < 4.5) {                 /* wood */
    vec2 q = an.y > .62 ? op.xz : an.x > an.z ? op.zy : op.xy;
    float g = texture2D(uNoise, vec2(q.x * .16, q.y * .9 + n.r * .16)).a, line = texture2D(uNoise, vec2(q.x * .3, q.y * 3.6 + n.r * .25)).a;
    base *= mix(.58, 1.28, g) * (.86 + .3 * line); rough = clamp(rough + (line - .5) * .24, .15, 1.); base = mix(base, base * 1.35, edge * .5);
  } else if (pat < 5.5) { base *= .78 + .4 * f.b; rough = clamp(rough + (f.b - .5) * .25, .2, 1.); }
  else if (pat < 6.5) { float k = .82 + .3 * n.r; emit += base * S.z * k; base *= .25; }
  else if (pat < 7.5) { base *= .6 + .62 * n.r; base *= .72 + .36 * smoothstep(.02, .22, n.g); rough = clamp(rough + (f.b - .5) * .3, .3, 1.); }
  else if (pat < 8.5) {                   /* brick */
    vec2 q = uv / vec2(.3, .135); float row = floor(q.y); q.x += mod(row, 2.) * .5; vec2 c = fract(q), id = vec2(floor(q.x), row);
    float m = max(smoothstep(.07, .025, min(c.x, 1. - c.x)), smoothstep(.16, .07, min(c.y, 1. - c.y)));
    base *= .68 + .55 * hash12(id) ; base = mix(base * (.75 + .5 * f.r), vec3(.42, .38, .34), m * .8);
  } else if (pat > 9.5 && pat < 10.5) { base *= .5; emit += base * .12; }
  else if (pat > 10.5) { float w = sin(uv.x * 190.) * sin(uv.y * 190.); base *= .82 + .16 * w + .2 * (n.r - .5); }
  /* grime gathers low down */
  if (pat < 5.5) base *= mix(.66, 1., smoothstep(-.05, .55, op.y + (n.r - .5) * .4));
  /* weather */
  float up = smoothstep(.35, .85, wn.y + (n.r - .5) * .7);
  if (pat < 5.5 || pat > 6.5) {
    float snow = up * uWeather.y * smoothstep(.0, .3, f.r) * SNOWK; base = mix(base, vec3(.86, .9, .97), snow); metal *= 1. - snow; rough = mix(rough, .86, snow);
    base = mix(base, base * vec3(1.05, .98, .8) + vec3(.09, .075, .03), up * uWeather.z * .8); rough = mix(rough, .85, up * uWeather.z * .5);
    float wet = uWeather.x * smoothstep(.2, .8, n.r + wn.y * .4); base *= 1. - wet * .22 * (1. - metal); rough = mix(rough, rough * .45, wet);
  }
}
`;

export interface Dress {
  /** geometry carries kit.ts attributes */
  surf?: boolean;
  /** drawn by a Batch: per-instance colour and state */
  batch?: boolean;
  /** extra code */
  vertexPars?: string;
  vertex?: string;
  vertexWorld?: string;
  fragmentPars?: string;
  color?: string;
  rough?: string;
  emit?: string;
  normal?: string;
  last?: string;
  uniforms?: Record<string, { value: any }>;
  key?: string;
  noCloud?: boolean;
  noFog?: boolean;
}

export function dress<T extends THREE.Material>(m: T, o: Dress = {}): T {
  if (!U.uNoise.value) U.uNoise.value = noiseTexture();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
${GLSL_COMMON}
varying vec3 vWorld, vObj, vObjN, vWN;
${o.surf ? 'attribute vec4 aSurf; varying vec4 vSurf;' : ''}
${o.batch ? 'attribute vec4 iCol; attribute vec4 iFx; varying vec4 vCol4; varying vec4 vFx;' : ''}
${o.vertexPars || ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
${o.surf ? 'vSurf = aSurf;' : ''}
${o.batch ? 'vCol4 = iCol; vFx = iFx;' : ''}
vObj = position; vObjN = objectNormal;
${o.vertex || ''}`,
      )
      .replace(
        '#include <project_vertex>',
        `
vec4 wpos = vec4(transformed, 1.);
#ifdef USE_INSTANCING
wpos = instanceMatrix * wpos;
#endif
wpos = modelMatrix * wpos;
${o.vertexWorld || ''}
vWorld = wpos.xyz; vWN = inverseTransformDirection(transformedNormal, viewMatrix);
vec4 mvPosition = viewMatrix * wpos; gl_Position = projectionMatrix * mvPosition;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `
#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
vec4 worldPosition = wpos;
#endif`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${o.batch ? '#define SNOWK .12' : ''}
${GLSL_COMMON}
varying vec3 vWorld, vObj, vObjN, vWN;
${o.surf ? 'varying vec4 vSurf;' : ''}
${o.batch ? 'varying vec4 vCol4; varying vec4 vFx;' : ''}
${GLSL_SURFACE}
${o.fragmentPars || ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float mt = metalness, rg = roughness; vec3 glowOut = vec3(0.); vec3 wnG = normalize(vWN);
${o.batch ? 'diffuseColor.rgb *= vCol4.rgb;' : ''}
${o.surf ? 'finish(diffuseColor.rgb, mt, rg, glowOut, vSurf, vObj, normalize(vObjN), vWorld, wnG);' : ''}
${o.batch && o.surf ? 'if (vCol4.a < .9) { /* only a drawing of it */ float lu = dot(diffuseColor.rgb, vec3(.35, .55, .1)); diffuseColor.rgb = vec3(.02, .1, .2) + vec3(.05, .2, .3) * lu; glowOut = vec3(.03, .3, .62) * (.35 + 1.1 * lu); mt = 0.; rg = .5; if (fract(dot(vWorld, vec3(1.7, 2.3, 1.7)) - uTime * .35) < .2) glowOut *= 1.7; }' : ''}
${o.color || ''}`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(rg, .045, 1.); ${o.rough || ''}`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mt;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
${o.normal || ''}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `totalEmissiveRadiance += glowOut + diffuseColor.rgb * lampLight(vWorld, normalize(vWN)) * (gl_FrontFacing ? 1. : .6);
${
  o.batch
    ? `totalEmissiveRadiance += heatGlow(vFx.x);
{ float rim = pow(max(1. - abs(dot(normalize(vViewPosition), normal)), 0.), 2.); totalEmissiveRadiance += vec3(1., .82, .5) * vFx.y * (.05 + rim * .9); totalEmissiveRadiance += diffuseColor.rgb * (vFx.z + uWeather.y * vec3(.62, .43, .27)); }`
    : ''
}
${o.emit || ''}`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        o.noCloud
          ? '#include <lights_fragment_begin>'
          : THREE.ShaderChunk.lights_fragment_begin.replace(
              'getDirectionalLightInfo( directionalLight, directLight );',
              'getDirectionalLightInfo( directionalLight, directLight ); if ( UNROLLED_LOOP_INDEX == 0 ) directLight.color *= cloudShade(vWorld);',
            ),
      )
      .replace(
        '#include <fog_fragment>',
        `${o.last || ''}
${o.noFog ? '' : 'gl_FragColor.rgb = airlight(gl_FragColor.rgb, vWorld);'}`,
      );
  };
  m.customProgramCacheKey = () =>
    'dress:' + (o.key || '') + (o.surf ? 's' : '') + (o.batch ? 'b' : '') + (o.noCloud ? 'c' : '') + (o.noFog ? 'f' : '');
  return m;
}

/** softer, wider shadows than the stock five taps */
export function softShadows(taps: number) {
  const c = THREE.ShaderChunk as any;
  const src: string = c.shadowmap_pars_fragment;
  const a = src.indexOf('shadow = (\n\t\t\t\t\ttexture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( 0, 5, phi )'),
    b = src.indexOf(') * 0.2;', a);
  if (a < 0 || b < 0) return false;
  c.shadowmap_pars_fragment =
    src.slice(0, a) +
    `shadow = 0.0;
				for ( int q = 0; q < ${taps}; q ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( q, ${taps}, phi ) * radius, shadowCoord.z ) );
				shadow /= ${taps}.0;` +
    src.slice(b + ') * 0.2;'.length);
  return true;
}
