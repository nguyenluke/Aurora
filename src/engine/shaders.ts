import type { ShaderKind } from '../types/project';

export const VERTEX_SHADER_SOURCE = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition * 0.5 + 0.5;
  gl_Position = vec4(aPosition, 0.0, 1.0);
}
`;

const COMMON_GLSL = `#version 300 es
precision highp float;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uT;          // Normalized loop progress [0, 1)
uniform float uCycles;     // Integer cycles per loop for seamless wrap
uniform float uScale;      // Zoom/scale multiplier
uniform float uIntensity;  // Brightness/glow strength
uniform float uSoftness;   // Smoothness/falloff
uniform float uAngle;      // Radians
uniform vec2 uOrigin;      // Anchor point (0..1)
uniform float uDensity;    // Feature density (0..1)
uniform float uSeed;       // Random seed (0..100)
uniform float uTransparent;// 1.0 = alpha output overlay, 0.0 = opaque
uniform vec3 uColor0;
uniform vec3 uColor1;
uniform vec3 uColor2;
uniform vec3 uColor3;

const float TAU = 6.28318530718;
const float PI  = 3.14159265359;

vec2 rotate2D(vec2 p, float a) {
  float c = cos(a);
  float s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

vec2 hash22(vec2 p) {
  float n = sin(dot(p, vec2(127.1, 311.7)));
  return fract(vec2(262144.0, 32768.0) * n);
}

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}

// Smooth 3D value noise (allows periodic loop via circular embedding in z/w)
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * (3.0 - 2.0 * f);

  float n000 = hash31(i + vec3(0.0, 0.0, 0.0));
  float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash31(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, u.x);
  float nx10 = mix(n010, n110, u.x);
  float nx01 = mix(n001, n101, u.x);
  float nx11 = mix(n011, n111, u.x);

  float nxy0 = mix(nx00, nx10, u.y);
  float nxy1 = mix(nx01, nx11, u.y);

  return mix(nxy0, nxy1, u.z);
}

float fbm3(vec3 p) {
  float value = 0.0;
  float amp = 0.5;
  for (int i = 0; i < 5; i++) {
    value += amp * noise3(p);
    p = p * 2.02 + vec3(13.1, 7.7, 3.3);
    amp *= 0.5;
  }
  return value;
}

// 2D seamless trigonometric loop offset
vec2 loopVec(float phase, float radius) {
  return vec2(cos(phase), sin(phase)) * radius;
}

// Subtle screen-space dither to kill 8-bit banding on dark LED walls
float dither(vec2 coord) {
  return (hash21(coord) - 0.5) * 0.004;
}

vec4 finishColor(vec3 rgb, float alpha) {
  rgb = max(rgb, vec3(0.0));
  rgb += dither(gl_FragCoord.xy + uSeed * 13.7);
  // Gentle filmic shoulder to prevent harsh clipping on bright light rays
  rgb = rgb / (vec3(1.0) + max(vec3(0.0), rgb - 0.72) * 0.55);
  rgb = clamp(rgb, 0.0, 1.0);
  if (uTransparent > 0.5) {
    float a = clamp(alpha, 0.0, 1.0);
    return vec4(rgb, a);
  }
  return vec4(rgb, 1.0);
}
`;

const AURORA_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 centered = vUv - uOrigin;
  centered.x *= aspect;
  vec2 p = rotate2D(centered, uAngle) * (1.25 / max(uScale, 0.25));

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 lv = loopVec(phase, 0.75);
  vec3 tcoord = vec3(lv.x * 0.85 + uSeed * 0.37, lv.y * 0.85 + uSeed * 0.19, 0.0);

  vec3 col = mix(uColor0, uColor0 * 0.65, clamp(vUv.y * 1.1, 0.0, 1.0));
  float alphaAccum = 0.0;

  // 4 layered sweeping aurora curtains with seamless circular phase
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float bandPhase = phase + fi * 1.5707963;
    float shift = (fi - 1.5) * 0.22;
    float n1 = fbm3(vec3(p.x * (0.9 + fi * 0.22) + cos(bandPhase) * 0.55, fi * 2.1 + uSeed * 0.13, sin(bandPhase) * 0.55));
    float n2 = fbm3(vec3(p.x * 1.65 - sin(bandPhase) * 0.42 + tcoord.x * 0.3, p.y * 0.65 + cos(bandPhase) * 0.35 + fi, tcoord.y * 0.45));

    float waveCenter = shift + (n1 - 0.5) * 0.62 + sin(p.x * 1.55 + fi * 1.4 + phase) * 0.12;
    float dist = p.y - waveCenter;

    // Asymmetric curtain falloff: brighter soft bottom edge, feathery upward glow
    float spread = mix(0.08, 0.32, uSoftness) * (0.85 + fi * 0.18);
    float ribbon = exp(-pow(abs(dist) / max(spread, 0.01), 1.65));
    float curtainTail = smoothstep(-spread * 1.4, spread * 0.25, dist) * exp(-max(dist, 0.0) * mix(4.2, 1.75, uSoftness));
    float band = (ribbon * 0.58 + curtainTail * 0.92) * (0.55 + 0.75 * n2);

    // Subtle vertical shimmer rays inside each curtain
    float rayNoise = fbm3(vec3(p.x * 7.5 + fi * 3.0 + cos(phase) * 0.4, p.y * 0.45, sin(phase) * 0.4 + uSeed));
    band *= mix(0.72, 1.25, rayNoise);

    vec3 bandCol = i == 0 ? uColor1 : (i == 1 ? uColor2 : (i == 2 ? uColor3 : mix(uColor1, uColor3, 0.5)));
    float weight = (0.42 + 0.14 * (3.0 - fi)) * uIntensity;
    col += bandCol * band * weight;
    alphaAccum += band * weight * 0.62;
  }

  // Soft ambient horizon glow
  float glowMask = exp(-pow((vUv.y - uOrigin.y) * 1.9, 2.0));
  col += mix(uColor1, uColor2, 0.5) * glowMask * 0.12 * uIntensity;

  // Delicate background starfield (only when opaque)
  if (uTransparent < 0.5 && uDensity > 0.15) {
    vec2 starGrid = vUv * vec2(85.0 * aspect, 85.0);
    vec2 id = floor(starGrid);
    vec2 gv = fract(starGrid) - 0.5;
    float rnd = hash21(id + uSeed * 3.1);
    if (rnd > mix(0.996, 0.968, uDensity)) {
      float twinkle = 0.55 + 0.45 * sin(phase * (1.0 + floor(rnd * 3.0)) + rnd * TAU);
      float d = length(gv);
      float star = smoothstep(0.14, 0.0, d) * twinkle * (1.0 - clamp(alphaAccum * 0.85, 0.0, 0.8));
      col += mix(vec3(1.0), uColor3, 0.35) * star * 0.55;
    }
  }

  fragColor = finishColor(col, alphaAccum);
}
`;

const LIQUID_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uv = vUv;
  vec2 p = (uv - 0.5);
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.25);

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float s = uSeed * 0.173;

  // Domain warp using periodic circular motion so frame 0 == frame N
  vec2 q = p;
  for (int i = 0; i < 3; i++) {
    float fi = float(i) + 1.0;
    float wx = sin(q.y * (1.4 + fi * 0.45) + phase + s * fi) * cos(phase * 1.0 + q.x * 1.1 + fi);
    float wy = cos(q.x * (1.35 + fi * 0.4) - phase + s * (fi + 2.0)) * sin(phase * 1.0 - q.y * 1.05 + fi);
    q += vec2(wx, wy) * mix(0.18, 0.38, uSoftness);
  }

  // 4 orbiting color lobes
  vec2 c1 = uOrigin - 0.5;
  c1.x *= aspect;
  vec2 p0 = c1 + vec2(cos(phase + s), sin(phase + s)) * 0.45;
  vec2 p1 = vec2(cos(-phase + 1.8 + s * 1.3) * 0.58, sin(-phase + 1.2 + s * 0.7) * 0.38);
  vec2 p2 = vec2(sin(phase + 2.6 + s * 0.9) * 0.52, cos(phase * 2.0 + 0.4 + s) * 0.34);
  vec2 p3 = vec2(cos(phase * 2.0 + 4.1 + s * 1.1) * 0.46, sin(-phase + 3.8 + s) * 0.42);

  float falloff = mix(3.4, 1.35, uSoftness);
  float w0 = exp(-dot(q - p0, q - p0) * falloff * 0.85);
  float w1 = exp(-dot(q - p1, q - p1) * falloff);
  float w2 = exp(-dot(q - p2, q - p2) * falloff * 1.05);
  float w3 = exp(-dot(q - p3, q - p3) * falloff * 1.15);

  float silk = 0.5 + 0.5 * sin(q.x * 2.1 - q.y * 1.7 + phase);
  float total = max(w0 + w1 + w2 + w3 + 0.35, 0.001);

  vec3 col = (uColor0 * (0.35 + w0 * 0.6) + uColor1 * w1 + uColor2 * w2 + uColor3 * w3) / total;
  // Subtle pearlescent silk sheen
  float ridge = pow(max(0.0, 1.0 - abs(silk - 0.5) * 2.2), 3.0);
  col += mix(uColor2, uColor3, 0.65) * ridge * 0.14 * uIntensity;
  col *= mix(0.65, 1.35, clamp(uIntensity * 0.65, 0.0, 1.5));

  // Rich depth gradient
  float sheen = smoothstep(0.0, 1.0, 0.35 + 0.65 * max(max(w1, w2), w3));
  col = mix(uColor0 * 0.72, col, sheen);

  fragColor = finishColor(col, clamp((w1 + w2 + w3) * 0.65 * uIntensity, 0.0, 1.0));
}
`;

const RAYS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 delta = vUv - uOrigin;
  delta.x *= aspect;
  vec2 p = rotate2D(delta, uAngle);

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float dist = length(p);
  float ang = atan(p.y, p.x);

  // Seamless periodic ray field
  float rayFreq = mix(5.0, 16.0, uDensity);
  float rays = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    float freq = rayFreq * (0.65 + fi * 0.42);
    float wave = sin(ang * floor(freq + 0.5) + sin(phase + fi * 1.57 + uSeed * 0.21) * 0.42 + uSeed + fi * 2.13);
    float sharp = mix(2.2, 0.75, uSoftness);
    rays += pow(max(0.0, wave * 0.5 + 0.5), sharp) * (0.42 - fi * 0.07);
  }

  // Slow volumetric mist modulation
  float mist = fbm3(vec3(p * (1.8 / max(uScale, 0.25)) + vec2(cos(phase), sin(phase)) * 0.45, sin(phase) * 0.35 + uSeed * 0.1));
  float radial = exp(-dist * mix(2.1, 0.72, uSoftness) / max(uScale, 0.3));
  float core = exp(-dist * mix(5.2, 2.4, uSoftness) / max(uScale, 0.3));

  float light = (rays * (0.62 + 0.68 * mist) * radial + core * 0.78) * uIntensity;
  vec3 tint = mix(uColor2, uColor3, clamp(core * 1.15, 0.0, 1.0));
  vec3 beam = mix(uColor1, tint, clamp(rays * 0.7 + core * 0.5, 0.0, 1.0)) * light;

  vec3 col = uTransparent > 0.5 ? beam : (uColor0 + beam);
  fragColor = finishColor(col, clamp(light * 0.72, 0.0, 1.0));
}
`;

const PARTICLES_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 uv = vUv;
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));

  vec3 col = uTransparent > 0.5 ? vec3(0.0) : uColor0;
  float alphaAccum = 0.0;

  // 3 depth planes: distant bokeh, mid orbs, crisp dust/embers
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float gridScale = (layer == 0 ? 5.0 : (layer == 1 ? 8.5 : 14.0)) / max(uScale, 0.35);
    vec2 gUv = vec2(uv.x * aspect, uv.y) * gridScale;

    // Seamless vertical drift using exact integer cells per cycle
    float riseCells = layer == 0 ? 1.0 : (layer == 1 ? 2.0 : 3.0);
    vec2 driftDir = rotate2D(vec2(0.0, -1.0), uAngle);
    gUv += driftDir * riseCells * tNorm;

    vec2 cell = floor(gUv);
    vec2 local = fract(gUv) - 0.5;

    // Seamless cell wrapping
    float wrapMod = max(1.0, floor(gridScale));
    vec2 cellKey = mod(cell, vec2(wrapMod * max(1.0, floor(aspect + 0.5)), wrapMod));

    // Check 3x3 neighborhood so particles crossing borders never clip
    for (int ox = -1; ox <= 1; ox++) {
      for (int oy = -1; oy <= 1; oy++) {
        vec2 nOff = vec2(float(ox), float(oy));
        vec2 id = mod(cellKey + nOff, vec2(wrapMod * max(1.0, floor(aspect + 0.5)), wrapMod)) + vec2(fl * 19.7 + uSeed * 3.3);
        vec2 rnd = hash22(id);

        float threshold = mix(0.86, 0.08, uDensity);
        if (rnd.x < threshold) continue;

        float rnd2 = hash21(id + 7.1);
        vec2 sway = vec2(
          sin(phase + rnd.y * TAU) * 0.14,
          cos(phase + rnd.x * TAU) * 0.09
        );
        vec2 center = (rnd - 0.5) * 0.72 + sway + nOff;
        float d = length(local - center);

        float radius = (layer == 0 ? mix(0.22, 0.42, rnd2) : (layer == 1 ? mix(0.08, 0.2, rnd2) : mix(0.03, 0.08, rnd2)));
        float edgeBlur = mix(radius * 0.35, radius * 0.92, uSoftness);
        float circle = smoothstep(radius, max(0.0, radius - edgeBlur), d);
        float halo = exp(-d * (layer == 0 ? 5.5 : 10.5)) * (layer == 0 ? 0.55 : 0.38);

        float twinkle = 0.62 + 0.38 * sin(phase * (1.0 + floor(rnd2 * 2.0)) + rnd.x * TAU);
        float depthFade = layer == 0 ? 0.36 : (layer == 1 ? 0.68 : 0.95);
        float energy = (circle * 0.72 + halo) * twinkle * depthFade * uIntensity;

        vec3 pCol = mix(uColor1, uColor2, rnd2);
        pCol = mix(pCol, uColor3, smoothstep(0.65, 1.0, rnd.y));

        // Soft top/bottom fade to mask wrap gently
        float vMask = smoothstep(0.0, 0.12, uv.y) * smoothstep(1.0, 0.88, uv.y);
        col += pCol * energy * vMask;
        alphaAccum += energy * vMask * 0.68;
      }
    }
  }

  fragColor = finishColor(col, alphaAccum);
}
`;

const WAVES_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - vec2(0.5, uOrigin.y);
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.25);

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec3 col = mix(uColor0, mix(uColor0, uColor1, 0.35), smoothstep(-0.6, 0.6, vUv.y - uOrigin.y));
  float alphaAccum = 0.0;

  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float freq = 1.4 + fi * 0.55;
    float amp = mix(0.06, 0.16, uSoftness) * (1.0 - fi * 0.08);
    float yOff = (fi - 2.5) * 0.095;
    float waveY = yOff
      + sin(p.x * freq + phase + fi * 1.15 + uSeed * 0.3) * amp
      + cos(p.x * freq * 0.62 - phase + fi * 2.1) * amp * 0.55;

    float dist = abs(p.y - waveY);
    float thickness = mix(0.015, 0.095, uSoftness) * (0.75 + fi * 0.16);
    float ribbon = exp(-pow(dist / max(thickness, 0.005), 1.45));
    float crest = exp(-pow(dist / max(thickness * 0.22, 0.003), 1.8));

    vec3 wCol = mix(uColor1, uColor2, fi / 5.0);
    wCol = mix(wCol, uColor3, crest * 0.55);

    float w = (ribbon * 0.34 + crest * 0.24) * uIntensity * (0.6 + 0.4 * uDensity);
    col += wCol * w;
    alphaAccum += w * 0.58;
  }

  fragColor = finishColor(col, alphaAccum);
}
`;

const NEBULA_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) * (1.9 / max(uScale, 0.25));

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float zLoop = sin(phase) * 0.85;
  float wShift = cos(phase) * 0.85;

  // Nested periodic domain-warped fBM for velvety atmospheric clouds
  vec3 pos1 = vec3(p + vec2(wShift, zLoop) * 0.38, zLoop + uSeed * 0.19);
  float n1 = fbm3(pos1);

  vec3 pos2 = vec3(p * 1.15 + vec2(n1 * 1.35 - wShift * 0.42, n1 * 0.9 + zLoop * 0.32), wShift * 0.8 + uSeed * 0.41);
  float n2 = fbm3(pos2);

  vec3 pos3 = vec3(p * 2.15 + vec2(n2 * 0.85 + zLoop * 0.25, -n1 * 0.7), sin(phase + 1.2) * 0.7 + uSeed * 0.07);
  float n3 = fbm3(pos3);

  float cloud = smoothstep(mix(0.32, 0.15, uSoftness), mix(0.82, 0.96, uSoftness), n2);
  float highlight = pow(max(0.0, n3 * cloud), 1.85);

  vec3 col = mix(uColor0, uColor1, smoothstep(0.18, 0.78, n1));
  col = mix(col, uColor2, cloud * 0.85);
  col += uColor3 * highlight * 0.95 * uIntensity;
  col *= mix(0.75, 1.28, clamp(uIntensity * 0.65, 0.0, 1.4));

  float alpha = clamp((cloud * 0.75 + highlight * 0.55) * uIntensity, 0.0, 1.0);
  fragColor = finishColor(uTransparent > 0.5 ? col * alpha : col, alpha);
}
`;

const CAUSTICS_SHADER = `${COMMON_GLSL}
float causticPattern(vec2 p, float phase) {
  vec2 uv = p;
  float c = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i) + 1.0;
    vec2 q = uv * (1.25 + fi * 0.38);
    q += vec2(
      sin(q.y * 1.4 + phase + fi * 1.7),
      cos(q.x * 1.3 - phase + fi * 2.3)
    ) * mix(0.35, 0.72, uSoftness);
    float val = sin(q.x + cos(q.y + phase)) * cos(q.y + sin(q.x - phase));
    c += abs(val) * (0.45 / fi);
  }
  float sharpness = mix(3.2, 1.35, uSoftness);
  return pow(clamp(1.0 - c * 1.15, 0.0, 1.0), sharpness);
}

void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) * (2.6 / max(uScale, 0.25)) + uSeed * 0.13;

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));

  // Subtle chromatic prism split
  float split = 0.035 * mix(0.4, 1.4, uDensity);
  float cR = causticPattern(p + vec2(split, 0.0), phase);
  float cG = causticPattern(p, phase);
  float cB = causticPattern(p - vec2(split, split * 0.4), phase);

  vec3 prism = uColor1 * cR * 0.55 + uColor2 * cG * 0.65 + uColor3 * cB * 0.55;
  float mask = (cR + cG + cB) * 0.333;
  vec3 col = uTransparent > 0.5 ? prism * uIntensity : (uColor0 + prism * uIntensity * 0.95);

  fragColor = finishColor(col, clamp(mask * uIntensity * 0.85, 0.0, 1.0));
}
`;

const STARFIELD_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));

  vec3 col = uTransparent > 0.5 ? vec3(0.0) : uColor0;
  float alphaAccum = 0.0;

  // 3 parallax star layers wrapping seamlessly
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float densityScale = (layer == 0 ? 48.0 : (layer == 1 ? 26.0 : 14.0)) / max(uScale, 0.4);
    vec2 drift = rotate2D(vec2(1.0, -0.35), uAngle) * (layer == 0 ? 1.0 : (layer == 1 ? 2.0 : 3.0)) * tNorm;
    vec2 uv = vec2(vUv.x * aspect, vUv.y) * densityScale + drift * 2.0;

    vec2 id = floor(uv);
    vec2 gv = fract(uv) - 0.5;
    vec2 wrapKey = mod(id, vec2(floor(densityScale * max(1.0, aspect)), floor(densityScale)));
    vec2 rnd = hash22(wrapKey + vec2(fl * 31.3 + uSeed * 2.7));

    float thresh = mix(0.955, 0.72, uDensity);
    if (rnd.x > thresh) {
      float rnd2 = hash21(wrapKey + fl * 9.1 + uSeed);
      vec2 offset = (rnd - 0.5) * 0.65;
      float d = length(gv - offset);
      float size = (layer == 2 ? 0.16 : (layer == 1 ? 0.11 : 0.075)) * mix(0.75, 1.4, rnd2);
      float twinkleFreq = 1.0 + floor(rnd2 * 3.0);
      float twinkle = 0.45 + 0.55 * sin(phase * twinkleFreq + rnd.y * TAU);
      float core = exp(-d * (22.0 / max(size * 6.0, 0.25)));
      float halo = exp(-d * mix(11.0, 5.0, uSoftness)) * (layer == 2 ? 0.52 : 0.26);

      // Subtle 4-point flare on brightest foreground stars
      float flare = 0.0;
      if (layer == 2 && rnd2 > 0.72) {
        float fx = exp(-abs(gv.y - offset.y) * 58.0) * exp(-abs(gv.x - offset.x) * 8.5);
        float fy = exp(-abs(gv.x - offset.x) * 58.0) * exp(-abs(gv.y - offset.y) * 8.5);
        flare = (fx + fy) * 0.45;
      }

      float e = (core + halo + flare) * twinkle * uIntensity;
      vec3 sCol = mix(uColor1, uColor2, rnd2);
      sCol = mix(sCol, uColor3, smoothstep(0.4, 1.0, core + flare));
      col += sCol * e;
      alphaAccum += e * 0.8;
    }
  }

  fragColor = finishColor(col, clamp(alphaAccum, 0.0, 1.0));
}
`;

const RINGS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 delta = vUv - uOrigin;
  delta.x *= aspect;
  vec2 p = rotate2D(delta, uAngle);
  float dist = length(p) / max(uScale, 0.3);

  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));
  float phase = TAU * tNorm;
  float ringCount = mix(3.0, 10.0, uDensity);
  float freq = ringCount;

  // Seamless expanding concentric pulse waves
  float wavePos = dist * freq - tNorm * 2.0;
  float f = fract(wavePos);
  float thickness = mix(0.05, 0.24, uSoftness);
  float dRing = min(f, 1.0 - f);
  float ring = exp(-pow(dRing / max(thickness, 0.01), 1.8));

  // Subtle organic ripple wobble
  float wobble = sin(atan(p.y, p.x) * 4.0 + phase + uSeed) * 0.015;
  float ring2 = exp(-pow((min(fract(wavePos + wobble), 1.0 - fract(wavePos + wobble))) / max(thickness * 1.4, 0.01), 1.6));

  float fadeOuter = exp(-dist * mix(2.2, 0.75, uSoftness));
  float centerCalm = smoothstep(0.0, 0.14, dist);
  float energy = (ring * 0.75 + ring2 * 0.35) * fadeOuter * centerCalm * uIntensity;

  vec3 ringCol = mix(uColor1, uColor2, clamp(dist * 1.4, 0.0, 1.0));
  ringCol = mix(ringCol, uColor3, ring * 0.55);
  vec3 col = uTransparent > 0.5 ? ringCol * energy : (uColor0 + ringCol * energy);

  fragColor = finishColor(col, clamp(energy * 0.85, 0.0, 1.0));
}
`;

const MESH_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.3);

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float s = uSeed * 0.19;

  // Angular prism light bands sweeping across dark architectural plane
  float cols = mix(3.0, 9.0, uDensity);
  float warp = sin(p.y * 1.7 + phase + s) * 0.35 + cos(p.x * 1.2 - phase) * 0.25;
  float stripeCoord = (p.x + warp * 0.55) * cols * 0.65;
  float cell = floor(stripeCoord);
  float f = fract(stripeCoord);

  float beam = pow(max(0.0, 1.0 - abs(f - 0.5) * 2.0), mix(2.8, 0.7, uSoftness));
  float sway = 0.5 + 0.5 * sin(phase + cell * 0.9 + s);
  float vFalloff = exp(-pow(p.y * 1.15, 2.0));
  float rib = beam * mix(0.35, 1.0, sway) * vFalloff * uIntensity;

  // Layered cross diagonal shimmer
  float diag = pow(max(0.0, sin((p.x * 1.8 - p.y * 1.1) * 2.2 - phase + s) * 0.5 + 0.5), mix(3.0, 1.1, uSoftness)) * 0.45 * uIntensity;

  vec3 bandCol = mix(uColor1, uColor2, fract(cell * 0.37 + 0.25));
  vec3 prism = bandCol * rib + uColor3 * diag * vFalloff;
  vec3 col = uTransparent > 0.5 ? prism : (mix(uColor0, uColor1 * 0.32, vFalloff) + prism);

  fragColor = finishColor(col, clamp((rib + diag) * 0.65, 0.0, 1.0));
}
`;

const HORIZON_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float hy = uOrigin.y;
  float dy = vUv.y - hy;
  float absY = abs(dy);

  vec2 uv = vec2((vUv.x - 0.5) * aspect, dy) / max(uScale, 0.35);

  // Serene atmospheric sky gradient + luminous horizon seam + calm reflection
  float horizonLine = exp(-pow(absY / mix(0.015, 0.09, uSoftness), 1.35));
  float broadGlow = exp(-absY * mix(4.2, 1.5, uSoftness));

  float cloud = fbm3(vec3(uv.x * 1.4 + cos(phase) * 0.4, max(dy, 0.0) * 3.8 + uSeed * 0.13, sin(phase) * 0.4));
  float waterShimmer = fbm3(vec3(uv.x * mix(4.0, 10.0, uDensity) + sin(phase) * 0.35, -min(dy, 0.0) * 22.0 + cos(phase) * 0.4, uSeed * 0.21));

  float upperMask = smoothstep(-0.02, 0.05, dy);
  float lowerMask = 1.0 - upperMask;

  vec3 skyCol = mix(uColor0, uColor1, smoothstep(0.65, 0.0, max(dy, 0.0)));
  skyCol += mix(uColor2, uColor3, 0.45) * cloud * broadGlow * 0.55 * upperMask * uIntensity;

  float reflectBands = smoothstep(0.38, 0.86, waterShimmer) * exp(-absY * 3.8);
  vec3 waterCol = mix(uColor0 * 0.82, uColor1 * 0.68, exp(-absY * 3.2));
  waterCol += mix(uColor2, uColor3, reflectBands) * reflectBands * 0.68 * lowerMask * uIntensity;

  vec3 col = mix(waterCol, skyCol, upperMask);
  col += mix(uColor2, uColor3, 0.72) * horizonLine * (0.78 + 0.22 * sin(phase + uv.x * 2.0)) * uIntensity;
  col += uColor1 * broadGlow * 0.22 * uIntensity;

  float alpha = clamp((horizonLine + broadGlow * 0.45 + reflectBands * 0.35) * uIntensity, 0.0, 1.0);
  fragColor = finishColor(uTransparent > 0.5 ? col * alpha : col, alpha);
}
`;

const SPOTLIGHTS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec3 col = uTransparent > 0.5 ? vec3(0.0) : uColor0;
  float alphaAccum = 0.0;

  // Concert stage truss moving-head spotlights sweeping down from top edge
  int beamCount = 6;
  float spreadScale = mix(0.18, 0.42, uDensity);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float normX = (fi + 0.5) / float(beamCount);
    float srcX = mix(0.1, 0.9, normX) + (uOrigin.x - 0.5) * 0.4;
    float srcY = 1.04 + (uOrigin.y - 0.05) * 0.12;

    // Alternating seamless pan sweep
    float dir = mod(fi, 2.0) < 0.5 ? 1.0 : -1.0;
    float baseTilt = (normX - 0.5) * -0.55;
    float pan = baseTilt + sin(phase + fi * 1.05 + uSeed * 0.17) * spreadScale * dir + uAngle * 0.35;

    vec2 delta = vec2((vUv.x - srcX) * aspect, vUv.y - srcY);
    vec2 dirVec = normalize(vec2(sin(pan), -cos(pan)));
    float along = dot(delta, dirVec);
    if (along <= 0.0) continue;

    float perp = abs(dot(delta, vec2(-dirVec.y, dirVec.x)));
    float coneWidth = (0.022 + along * mix(0.11, 0.28, uSoftness)) * max(uScale, 0.45);
    float beam = exp(-pow(perp / max(coneWidth, 0.005), 1.65));

    // Crisp hot filament bulb flare at truss mount
    float bulbDist = length(delta);
    float bulb = exp(-bulbDist * 14.0) * 1.55;

    // Atmospheric volumetric haze breakup
    float haze = 0.7 + 0.5 * fbm3(vec3(vUv.x * 3.5 + cos(phase) * 0.35, vUv.y * 2.2 - sin(phase) * 0.25, fi + uSeed * 0.2));
    float falloff = exp(-along * mix(1.0, 0.48, uSoftness));
    float energy = (beam * haze * falloff * 0.72 + bulb * 0.85) * uIntensity;

    // Alternate primary/secondary fixture colors like a real stage rig
    vec3 fixtureCol = mod(fi, 2.0) < 0.5 ? uColor1 : uColor2;
    fixtureCol = mix(fixtureCol, uColor3, clamp(bulb * 0.8 + beam * falloff * 0.35, 0.0, 1.0));
    col += fixtureCol * energy;
    alphaAccum += energy * 0.72;
  }

  // Subtle floor bounce haze near bottom edge
  float floorBounce = exp(-vUv.y * 4.2) * 0.18 * uIntensity;
  col += mix(uColor1, uColor2, 0.5) * floorBounce;
  alphaAccum += floorBounce;

  fragColor = finishColor(col, clamp(alphaAccum, 0.0, 1.0));
}
`;

const LED_GRID_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));

  // Crisp LED panel pixel pitch + subtle travelling scan wave
  float cellsY = mix(28.0, 96.0, uDensity) / max(uScale, 0.35);
  vec2 gridUv = vec2(vUv.x * aspect, vUv.y) * cellsY;
  vec2 id = floor(gridUv);
  vec2 gv = fract(gridUv) - 0.5;

  float dotR = mix(0.32, 0.44, uSoftness);
  float dist = length(gv);
  float dotMask = smoothstep(dotR, max(0.05, dotR - 0.12), dist);

  // Subtle horizontal scanlines + slow sweeping vertical refresh shimmer
  float scan = 0.72 + 0.28 * sin(vUv.y * cellsY * TAU);
  float wave = 0.55 + 0.45 * sin((vUv.y - uT * max(1.0, floor(uCycles + 0.5))) * TAU * 2.0);
  float twinkle = 0.78 + 0.22 * sin(phase * 2.0 + hash21(id + uSeed) * TAU);

  float cellPulse = dotMask * scan * mix(0.7, 1.15, wave) * twinkle;
  float bandMask = smoothstep(0.0, 0.15, vUv.y) * smoothstep(1.0, 0.85, vUv.y);
  float energy = cellPulse * (0.28 + 0.72 * bandMask) * uIntensity * 0.55;

  vec3 dotCol = mix(uColor1, uColor2, hash21(id * 0.37 + uSeed));
  dotCol = mix(dotCol, uColor3, wave * 0.35);
  vec3 col = uTransparent > 0.5 ? dotCol * energy : (uColor0 + dotCol * energy);

  // Slight dark grid seam alpha when opaque
  float alpha = uTransparent > 0.5 ? clamp(energy * 0.9, 0.0, 1.0) : 1.0;
  fragColor = finishColor(col, alpha);
}
`;

const STROBE_BARS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.3);

  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));
  float phase = TAU * tNorm;
  float count = mix(3.0, 11.0, uDensity);

  // Seamless sliding architectural light bars
  float coord = p.y * count + tNorm * 2.0;
  float cell = floor(coord);
  float f = fract(coord) - 0.5;
  float width = mix(0.08, 0.34, uSoftness);
  float bar = exp(-pow(abs(f) / max(width, 0.01), 2.4));

  float modWave = 0.5 + 0.5 * sin(phase + cell * 1.15 + uSeed * 0.3);
  float hMask = smoothstep(1.3, 0.15, abs(p.x * (0.8 + 0.3 * modWave)));
  float e = bar * mix(0.32, 1.0, modWave) * hMask * uIntensity;

  // Crisp glowing center line inside each light bar
  float core = exp(-pow(abs(f) / max(width * 0.18, 0.004), 2.0)) * hMask * modWave * uIntensity * 0.65;

  vec3 barCol = mix(uColor1, uColor2, fract(cell * 0.31 + 0.2));
  vec3 outCol = barCol * e + uColor3 * core;
  vec3 col = uTransparent > 0.5 ? outCol : (uColor0 + outCol);

  fragColor = finishColor(col, clamp((e + core) * 0.72, 0.0, 1.0));
}
`;

const WARP_TUNNEL_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 delta = vUv - uOrigin;
  delta.x *= aspect;
  vec2 p = rotate2D(delta, uAngle);

  float dist = max(length(p), 0.004);
  float ang = atan(p.y, p.x);
  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));
  float phase = TAU * tNorm;

  // Radial fiber streaks streaming outward seamlessly (Sunday Screens burst)
  float spokes = mix(42.0, 128.0, uDensity);
  float sector = ang * spokes / TAU + uSeed * 0.37;
  float id = floor(sector);
  float localA = fract(sector) - 0.5;
  float rnd = hash21(vec2(id, uSeed * 1.9));
  float rnd2 = hash21(vec2(id + 13.7, 4.1));

  // Seamless log-radius travel outward (safe for extended slider ranges)
  float safeScale = max(uScale, 0.1);
  float safeSoft = max(uSoftness, 0.0);
  float radialCoord = log(dist + 0.06) * mix(1.8, 3.6, safeScale * 0.5) - tNorm * 2.0 + rnd * 4.0;
  float seg = fract(radialCoord);
  float falloffStart = clamp(mix(0.45, 0.85, safeSoft), 0.25, 0.96);
  float streak = smoothstep(0.0, 0.25, seg) * smoothstep(1.0, falloffStart, seg);

  float lineW = clamp(mix(0.14, 0.42, rnd2 * (0.4 + 0.6 * clamp(safeSoft, 0.0, 1.8))), 0.04, 0.65);
  float fiber = exp(-pow(abs(localA) / max(lineW, 0.02), 2.2)) * streak;

  // Secondary broader ray wash for volumetric depth
  float rayWash = pow(max(0.0, sin(ang * 14.0 + sin(phase) * 0.25 + uSeed) * 0.5 + 0.5), 2.5) * 0.38;
  float centerFlare = exp(-dist * max(0.6, mix(5.5, 2.4, clamp(safeSoft, 0.0, 1.3))));
  float midFade = smoothstep(0.0, 0.1, dist) * exp(-dist * max(0.18, mix(1.35, 0.55, clamp(safeSoft, 0.0, 1.25))));

  float energy = (fiber * midFade * (0.55 + 0.85 * rnd2) + rayWash * exp(-dist * 1.8) + centerFlare * 0.9) * uIntensity;
  vec3 streakCol = mix(uColor1, uColor2, rnd2);
  streakCol = mix(streakCol, uColor3, clamp(centerFlare + fiber * 0.55, 0.0, 1.0));
  vec3 col = uTransparent > 0.5 ? streakCol * energy : (mix(uColor0, uColor1 * 0.25, exp(-dist * 2.2)) + streakCol * energy);

  fragColor = finishColor(col, clamp(energy * 0.85, 0.0, 1.0));
}
`;

const HORIZON_GRAD_SHADER = `${COMMON_GLSL}
void main() {
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float y = vUv.y;

  // Ultra-smooth breathing 4-stop vertical atmospheric horizon gradient
  float breathe = sin(phase + uSeed * 0.1) * 0.045 * max(0.25, uIntensity * 0.6);
  float tilt = (vUv.x - 0.5) * sin(uAngle) * 0.35;
  float h = clamp(y + tilt + breathe - (uOrigin.y - 0.5) * 0.45, 0.0, 1.0);

  // Bottom warm horizon glow -> mid sky -> cobalt -> deep midnight top
  float s1 = smoothstep(0.0, mix(0.26, 0.38, uSoftness), h);
  float s2 = smoothstep(mix(0.14, 0.22, uSoftness), mix(0.55, 0.72, uSoftness), h);
  float s3 = smoothstep(mix(0.45, 0.58, uSoftness), 1.0, h);

  vec3 col = mix(uColor3, uColor2, s1);
  col = mix(col, uColor1, s2);
  col = mix(col, uColor0, s3);

  // Subtle silk luminescence along the warm-to-cool transition band
  float bandCenter = 0.22 + breathe * 1.4;
  float shimmer = fbm3(vec3(vUv.x * 2.2 * max(uScale, 0.3) + cos(phase) * 0.35, h * 3.0, sin(phase) * 0.35 + uSeed * 0.2));
  float band = exp(-pow((h - bandCenter) / mix(0.12, 0.28, uSoftness), 2.0));
  col += mix(uColor2, uColor3, 0.4) * band * (shimmer - 0.35) * 0.22 * uIntensity;
  col *= mix(0.85, 1.15, clamp(uIntensity * 0.6, 0.0, 1.3));

  fragColor = finishColor(col, 1.0);
}
`;

const DOT_TUNNEL_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - vec2(uOrigin.x, uOrigin.y * 0.65);
  p.x *= aspect;
  p = rotate2D(p, uAngle);

  // Arch-shaped distance metric (taller vertical arch at top, flat ground feel)
  vec2 archP = p;
  if (archP.y < 0.0) archP.y *= 1.35;
  float r = max(length(archP), 0.015);
  float ang = atan(archP.y, archP.x);

  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));
  // Seamless infinite receding perspective depth
  float depth = (0.36 / r) * max(uScale, 0.35) + tNorm * 2.0;
  float ringFreq = mix(4.0, 11.0, uDensity);
  float colFreq = mix(18.0, 48.0, uDensity);

  float dRow = depth * ringFreq;
  float dCol = (ang / TAU + 0.5) * colFreq;
  vec2 gv = fract(vec2(dCol, dRow)) - 0.5;
  float d = length(gv);

  // Dots shrink smoothly into vanishing darkness
  float dotSize = mix(0.18, 0.38, uSoftness) * clamp(r * 1.45, 0.35, 1.15);
  float dotMask = smoothstep(dotSize, max(0.02, dotSize - 0.11), d);

  // Fade nicely into horizon abyss and screen edges
  float depthFade = smoothstep(0.04, 0.32, r) * exp(-r * 0.45);
  float energy = dotMask * depthFade * uIntensity;

  // Alternating brightness wave travelling down the tunnel
  float wave = 0.55 + 0.45 * sin((depth - tNorm * 2.0) * TAU * 0.5 + uSeed);
  vec3 dotCol = mix(uColor1, uColor2, wave);
  dotCol = mix(dotCol, uColor3, smoothstep(0.75, 1.0, wave) * 0.65);

  vec3 col = uTransparent > 0.5 ? dotCol * energy : (uColor0 + dotCol * energy * wave);
  fragColor = finishColor(col, clamp(energy * wave, 0.0, 1.0));
}
`;

const OP_WAVE_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.25);

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float s = uSeed * 0.15;

  // Editorial 2026 undulating optical checkerboard wave ribbon
  vec2 q = p;
  q.y += sin(p.x * 3.2 + phase + s) * 0.16 * mix(0.4, 1.25, uSoftness);
  q.x += cos(p.y * 2.8 - phase + s * 1.3) * 0.12 * mix(0.4, 1.25, uSoftness);
  float bend = 1.0 + 0.45 * sin(length(p) * 3.0 - phase);
  vec2 grid = q * mix(8.0, 24.0, uDensity) * bend;

  // Anti-aliased checkerboard using smooth sin product
  float cx = sin(grid.x * PI);
  float cy = sin(grid.y * PI);
  float aa = mix(0.06, 0.35, uSoftness * 0.45);
  float checker = smoothstep(-aa, aa, cx * cy);

  // Subtle curved vignette lighting so it looks dimensional, not flat MS Paint
  float light = 0.55 + 0.45 * sin(p.x * 2.0 - p.y * 1.5 + phase);
  vec3 col = mix(uColor0, mix(uColor2, uColor3, light), checker) * mix(0.7, 1.25, light * 0.7);
  col = mix(col, uColor1, (1.0 - checker) * 0.32 * light);
  col *= mix(0.7, 1.25, clamp(uIntensity * 0.65, 0.0, 1.3));

  fragColor = finishColor(col, clamp(checker * uIntensity * 0.85, 0.0, 1.0));
}
`;

const GOLD_PARCHMENT_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 delta = vUv - uOrigin;
  delta.x *= aspect;
  vec2 p = rotate2D(delta, uAngle);
  float dist = length(p);
  float ang = atan(p.y, p.x);

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));

  // Brushed weathered parchment / antique gold grain texture
  float t1 = fbm3(vec3(vUv * vec2(aspect * 5.0, 5.0) / max(uScale, 0.35) + uSeed * 0.21, sin(phase) * 0.12));
  float t2 = fbm3(vec3(vUv * vec2(aspect * 16.0, 16.0) + vec2(t1 * 0.9, -t1 * 0.6), cos(phase) * 0.12));
  float fine = hash21(floor(vUv * uResolution * 0.45) + uSeed * 3.1);
  float patina = mix(t1, t2, 0.55) * 0.85 + fine * 0.15;

  // Classic hymnal radiant starburst beams from center
  float rayCount = mix(10.0, 26.0, uDensity);
  float rays = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float freq = floor(rayCount * (0.65 + fi * 0.48) + 0.5);
    float wave = sin(ang * freq + sin(phase + fi * 2.1) * 0.18 + uSeed + fi * 1.37);
    rays += pow(max(0.0, wave * 0.5 + 0.5), mix(3.4, 1.2, uSoftness)) * (0.46 - fi * 0.1);
  }

  float core = exp(-dist * mix(2.8, 1.3, uSoftness));
  float radial = exp(-dist * mix(1.45, 0.65, uSoftness));
  float burst = (core * 0.85 + rays * radial * 0.92) * uIntensity;

  // Rich distressed dark edges -> warm bronze -> antique gold -> luminous core
  vec3 col = mix(uColor0, uColor1, smoothstep(0.18, 0.88, patina * (0.45 + 0.75 * radial)));
  col = mix(col, uColor2, clamp(burst * (0.62 + 0.58 * t1), 0.0, 1.0));
  col += uColor3 * pow(max(0.0, burst * 0.78), 1.65) * 0.95;

  // Tactile weathered scratches/dust highlights
  float scratch = smoothstep(0.76, 0.96, t2) * 0.16;
  col += uColor3 * scratch * radial;

  fragColor = finishColor(uTransparent > 0.5 ? col * clamp(burst, 0.0, 1.0) : col, clamp(burst * 0.85, 0.0, 1.0));
}
`;

const MOLTEN_SILK_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.25);

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  float s = uSeed * 0.23;

  // Rich dark-bordered molten ember/silk wash (2026 Sunday Screens fiery reds & teals)
  vec2 q = p;
  q += vec2(sin(p.y * 2.1 + phase + s), cos(p.x * 1.9 - phase + s * 1.2)) * mix(0.22, 0.52, uSoftness);
  float n1 = fbm3(vec3(q * 1.35 + vec2(cos(phase), sin(phase)) * 0.35, sin(phase) * 0.4 + s));
  float n2 = fbm3(vec3(q * 2.3 + vec2(n1 * 1.4, -n1 * 0.9), cos(phase) * 0.45 + s));

  // Luminous diagonal fold rising from corner/center
  float fold = smoothstep(0.18, 0.88, n1 * 0.65 + n2 * 0.55);
  float hotCore = pow(max(0.0, fold), mix(3.2, 1.6, uSoftness));
  float edgeMask = exp(-dot(p * vec2(0.85, 1.15), p * vec2(0.85, 1.15)) * mix(1.4, 0.45, uSoftness));

  vec3 col = mix(uColor0, uColor1, smoothstep(0.05, 0.62, fold * (0.4 + 0.75 * edgeMask)));
  col = mix(col, uColor2, hotCore * (0.55 + 0.65 * edgeMask));
  col += uColor3 * pow(max(0.0, hotCore * edgeMask), 1.4) * 0.85 * uIntensity;
  col *= mix(0.82, 1.28, clamp(uIntensity * 0.65, 0.0, 1.4));

  fragColor = finishColor(col, clamp((fold * edgeMask) * uIntensity, 0.0, 1.0));
}
`;

const STARFALL_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));
  vec3 col = uTransparent > 0.5 ? vec3(0.0) : uColor0;
  float alphaAccum = 0.0;

  // 2 parallax layers of vertical glowing meteor rain streaks falling seamlessly
  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    float cols = (layer == 0 ? mix(22.0, 56.0, uDensity) : mix(12.0, 32.0, uDensity)) / max(uScale, 0.35);
    float rows = layer == 0 ? 3.0 : 2.0;
    vec2 p = vec2(vUv.x * aspect, vUv.y);
    p = rotate2D(p - 0.5, uAngle) + 0.5;

    float colId = floor(p.x * cols);
    float colX = fract(p.x * cols) - 0.5;
    float rnd = hash21(vec2(colId + fl * 17.3, uSeed * 2.1));
    float rnd2 = hash21(vec2(colId * 3.1 + fl * 9.7, uSeed + 5.2));

    // Exact integer wrap speeds so frame N == frame 0
    float fallSpeed = (layer == 0 ? 1.0 : 2.0) + floor(rnd * 2.0);
    float yTrack = fract(p.y * rows + tNorm * fallSpeed + rnd2);

    float tailLen = mix(0.28, 0.68, uSoftness) * (0.65 + 0.55 * rnd);
    float tail = smoothstep(0.0, 0.05, yTrack) * smoothstep(tailLen, 0.02, yTrack);
    float head = exp(-abs(yTrack - 0.03) * 42.0);
    float width = mix(0.06, 0.16, uSoftness) * (layer == 0 ? 0.85 : 1.15);
    float streakX = exp(-pow(abs(colX) / max(width, 0.02), 2.0));

    float streakMask = step(mix(0.62, 0.12, uDensity), rnd);
    float e = (tail * 0.85 + head * 1.45) * streakX * streakMask * uIntensity * (layer == 0 ? 0.72 : 1.0);
    vec3 sCol = mix(uColor1, uColor2, rnd2);
    sCol = mix(sCol, uColor3, clamp(head * 0.9 + tail * 0.35, 0.0, 1.0));
    col += sCol * e;
    alphaAccum += e * 0.78;
  }

  fragColor = finishColor(col, clamp(alphaAccum, 0.0, 1.0));
}
`;

const VELVET_CURTAINS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 p = vUv - 0.5;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.35);

  float pleats = mix(8.0, 26.0, uDensity);
  float sway = sin(phase + p.y * 1.4 + uSeed * 0.2) * 0.08 * mix(0.4, 1.2, uSoftness);
  float xCoord = (p.x + sway) * pleats;

  // Multi-harmonic velvet drapery folds
  float fold1 = 0.5 + 0.5 * sin(xCoord * TAU + sin(p.y * 2.2 + phase) * 0.5);
  float fold2 = 0.5 + 0.5 * sin(xCoord * TAU * 0.5 + 1.3 + cos(phase + p.x * 2.0) * 0.35);
  float ridge = pow(max(0.0, fold1), mix(2.6, 0.9, uSoftness)) * (0.65 + 0.35 * fold2);

  // Subtle fabric weave noise
  float weave = hash21(floor(vUv * vec2(uResolution.x * 0.5, uResolution.y * 0.15))) * 0.06;
  float vLight = smoothstep(-0.65, 0.65, p.y) * 0.45 + 0.55;
  float spec = pow(max(0.0, ridge), 3.4) * vLight;

  vec3 col = mix(uColor0, uColor1, ridge * vLight + weave);
  col = mix(col, uColor2, spec * 0.72);
  col += uColor3 * pow(max(0.0, spec), 2.2) * 0.45 * uIntensity;
  col *= mix(0.75, 1.25, clamp(uIntensity * 0.65, 0.0, 1.35));

  fragColor = finishColor(uTransparent > 0.5 ? col * clamp(ridge * 0.85, 0.0, 1.0) : col, clamp(ridge * 0.85, 0.0, 1.0));
}
`;

const CANDLE_BOKEH_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec3 col = uTransparent > 0.5 ? vec3(0.0) : uColor0;
  float alphaAccum = 0.0;

  // Row of staggered soft-focus glowing taper candles along bottom half (Silent Night)
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float rnd = hash21(vec2(fi * 3.17, uSeed * 1.43));
    float rnd2 = hash21(vec2(fi * 7.11 + 2.3, uSeed));
    if (rnd < mix(0.45, 0.0, uDensity)) continue;

    float cx = (fi + 0.5) / 12.0 + (rnd - 0.5) * 0.055;
    float flameY = mix(0.32, 0.56, rnd2) + (uOrigin.y - 0.5) * 0.25;
    float flicker = sin(phase * (1.0 + floor(rnd * 2.0)) + rnd * TAU);
    float fScale = mix(0.85, 1.28, rnd2) * max(uScale, 0.45);
    float soft = mix(0.008, 0.024, uSoftness) * fScale;

    vec2 fp = vec2((vUv.x - cx) * aspect, vUv.y - flameY);
    fp.x -= flicker * 0.004 * smoothstep(0.0, 0.08, fp.y);

    // Teardrop flame SDF approximation
    float fy = fp.y / (0.095 * fScale);
    float widthAtY = max(0.002, (1.0 - smoothstep(-0.35, 1.0, fy)) * smoothstep(-0.55, 0.05, fy) * 0.026 * fScale);
    float flameDist = length(vec2(fp.x / max(widthAtY, 0.004), fy - 0.22));
    float flame = exp(-flameDist * flameDist * mix(1.4, 0.65, uSoftness)) * (0.85 + 0.15 * flicker);

    // Out-of-focus warm golden bokeh halo around each flame
    float halo = exp(-length(fp) * mix(12.0, 5.8, uSoftness) / fScale) * 0.72;

    // Soft glowing candle wax body underneath flame
    float bodyTop = flameY - 0.025 * fScale;
    float bodyMask = smoothstep(bodyTop, bodyTop - 0.03, vUv.y) * smoothstep(0.0, 0.12, vUv.y);
    float bodyX = exp(-pow(abs((vUv.x - cx) * aspect) / max(0.018 * fScale + soft * 0.5, 0.008), 2.8));
    float body = bodyX * bodyMask * (0.35 + 0.65 * exp(-max(0.0, bodyTop - vUv.y) * 3.8));

    vec3 cFlame = mix(uColor2, uColor3, clamp(flame * 1.15, 0.0, 1.0));
    vec3 cBody = mix(uColor1, uColor2, 0.45) * body * 0.85;
    vec3 cHalo = mix(uColor1, uColor2, 0.65) * halo * 0.62;

    float e = (flame + halo * 0.5 + body * 0.6) * uIntensity;
    col += (cFlame * flame * 1.2 + cHalo + cBody) * uIntensity;
    alphaAccum += e * 0.65;
  }

  fragColor = finishColor(col, clamp(alphaAccum, 0.0, 1.0));
}
`;

const RECT_TUNNEL_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.35);

  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));
  // Seamless infinite perspective nested rounded rectangles (2026 warm amber tunnel)
  vec2 boxScale = vec2(0.55, 1.0);
  vec2 q = abs(p) * boxScale;
  float r = (length(max(q, 0.0)) + max(q.x, q.y)) * 0.5;
  r = max(r, 0.02);

  float rings = mix(3.5, 9.0, uDensity);
  float depth = log(r + 0.03) * 1.85 - tNorm * 2.0;
  float f = fract(depth * rings * 0.35);
  float edge = min(f, 1.0 - f);

  float thickness = mix(0.035, 0.14, uSoftness);
  float frameLine = exp(-pow(edge / max(thickness, 0.008), 1.9));
  float innerGlow = exp(-pow(edge / max(thickness * 2.8, 0.02), 1.3)) * 0.48;

  // Inner bright core fades cleanly into deep outer walls
  float fade = exp(-r * 0.72) * (0.45 + 0.55 * smoothstep(0.0, 0.2, r));
  float centerCore = exp(-r * mix(8.0, 4.2, uSoftness)) * 0.85;

  float energy = (frameLine * 0.95 + innerGlow + centerCore) * fade * uIntensity;
  vec3 tint = mix(uColor1, uColor2, clamp(1.0 - r * 1.4, 0.0, 1.0));
  tint = mix(tint, uColor3, clamp(frameLine * 0.55 + centerCore, 0.0, 1.0));
  vec3 col = uTransparent > 0.5 ? tint * energy : (uColor0 + tint * energy);

  fragColor = finishColor(col, clamp(energy * 0.85, 0.0, 1.0));
}
`;

const PAINT_CANVAS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.35);

  // Impasto Renaissance brush strokes + weathered gold-leaf flake highlights
  vec2 drift = vec2(cos(phase), sin(phase)) * 0.22;
  float warp1 = fbm3(vec3(p * 2.1 + drift, sin(phase) * 0.25 + uSeed * 0.17));
  float warp2 = fbm3(vec3(p * 3.8 + vec2(warp1 * 1.6, -warp1 * 1.1) - drift * 0.7, cos(phase) * 0.25 + uSeed * 0.31));
  float stroke = fbm3(vec3(vec2(p.x * 8.5, p.y * 2.2) + warp2 * 1.8, sin(phase + 1.1) * 0.2 + uSeed));
  float grain = hash21(floor(vUv * uResolution * 0.55) + uSeed * 2.9);

  float pigment = smoothstep(0.18, 0.84, warp1 * 0.55 + stroke * 0.45);
  float goldLeaf = smoothstep(mix(0.72, 0.54, uDensity), 0.92, warp2 * 0.7 + stroke * 0.3) * (0.65 + 0.35 * grain);
  float centerMask = exp(-dot(p * vec2(0.8, 1.05), p * vec2(0.8, 1.05)) * mix(1.8, 0.45, uSoftness));

  vec3 col = mix(uColor0, uColor1, pigment * (0.45 + 0.65 * centerMask));
  col = mix(col, uColor2, smoothstep(0.42, 0.88, warp2) * centerMask * 0.85);
  col += uColor3 * goldLeaf * (0.45 + 0.65 * centerMask) * uIntensity * 0.95;
  col *= (0.9 + 0.16 * grain) * mix(0.82, 1.22, clamp(uIntensity * 0.65, 0.0, 1.3));

  fragColor = finishColor(col, clamp((pigment * 0.7 + goldLeaf) * uIntensity, 0.0, 1.0));
}
`;

const FLUTED_GLASS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 p = vUv - 0.5;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.35);

  // Vertical ribbed architectural glass panes catching sweeping light
  float flutes = mix(14.0, 48.0, uDensity);
  float ribPhase = p.x * flutes * TAU;
  float rib = 0.5 + 0.5 * cos(ribPhase);
  float edge = pow(max(0.0, sin(ribPhase * 0.5)), mix(6.0, 2.2, uSoftness));
  float sweep = 0.5 + 0.5 * sin(p.x * 2.2 + phase + uSeed * 0.25);
  float vHaze = exp(-pow(p.y * 1.4, 2.0));

  float light = (edge * 0.72 + rib * 0.28) * mix(0.32, 1.15, sweep) * (0.45 + 0.55 * vHaze) * uIntensity;
  vec3 tint = mix(uColor1, uColor2, rib);
  tint = mix(tint, uColor3, edge * sweep * 0.7);
  vec3 col = uTransparent > 0.5 ? tint * light : (uColor0 + tint * light);

  fragColor = finishColor(col, clamp(light * 0.78, 0.0, 1.0));
}
`;

const CHROMATIC_BLOOM_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 delta = vUv - uOrigin;
  delta.x *= aspect;
  vec2 p = rotate2D(delta, uAngle);
  float dist = length(p);
  float ang = atan(p.y, p.x);

  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  // Soft prismatic lens dispersion rays ("Gratitude — Visual: Fragrance")
  float fan = pow(max(0.0, sin(ang * mix(4.0, 10.0, uDensity) + sin(phase) * 0.45 + uSeed) * 0.5 + 0.5), mix(2.2, 0.85, uSoftness));
  float radial = exp(-dist * mix(2.4, 0.85, uSoftness) / max(uScale, 0.35));
  float prism = 0.5 + 0.5 * cos(ang * 3.0 + phase + vec3(0.0, 2.094, 4.188)).x;
  vec3 spectrum = 0.5 + 0.5 * cos(ang * 2.0 + dist * 4.0 + phase + vec3(0.0, 2.09, 4.19));

  vec3 warmWash = mix(uColor1, uColor2, clamp(fan * 0.8 + dist * 0.4, 0.0, 1.0));
  vec3 leak = mix(warmWash, spectrum * uColor3, mix(0.25, 0.68, prism) * smoothstep(0.1, 0.6, dist)) * (fan * 0.75 + 0.42) * radial * uIntensity;
  vec3 col = uTransparent > 0.5 ? leak : (uColor0 + leak);

  fragColor = finishColor(col, clamp(length(leak) * 0.62, 0.0, 1.0));
}
`;

const STORM_OCEAN_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 p = vUv;
  p.x = (p.x - 0.5) * aspect;
  p = rotate2D(p, uAngle * 0.35) / max(uScale, 0.35);

  // Rolling dark foamy ocean waves with ridge fBM crests
  vec2 waveUv = vec2(p.x * 2.2, p.y * 4.8);
  vec2 flow = vec2(cos(phase) * 0.38, sin(phase) * 0.45);
  float n1 = fbm3(vec3(waveUv + flow, sin(phase) * 0.55 + uSeed * 0.13));
  float n2 = fbm3(vec3(waveUv * 2.1 + vec2(n1 * 1.4, -n1 * 0.8) - flow * 0.6, cos(phase) * 0.55 + uSeed * 0.27));
  float ridge = pow(max(0.0, 1.0 - abs(n2 * 2.0 - 1.0)), mix(2.8, 1.2, uSoftness));
  float foam = smoothstep(mix(0.62, 0.38, uDensity), 0.94, n1 * 0.45 + ridge * 0.75);

  vec3 water = mix(uColor0, uColor1, smoothstep(0.12, 0.88, n1));
  water = mix(water, uColor2, ridge * 0.68);
  water += uColor3 * foam * 0.85 * uIntensity;
  water *= (0.65 + 0.42 * smoothstep(0.0, 1.0, vUv.y));

  fragColor = finishColor(uTransparent > 0.5 ? water * clamp(foam + ridge * 0.4, 0.0, 1.0) : water, clamp(foam + ridge * 0.45, 0.0, 1.0));
}
`;

const KING_STAR_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec3 col = uTransparent > 0.5 ? vec3(0.0) : uColor0;

  // Deep starfield sky
  if (uTransparent < 0.5) {
    vec2 sg = vUv * vec2(72.0 * aspect, 72.0);
    vec2 sid = floor(sg);
    vec2 sgv = fract(sg) - 0.5;
    float srnd = hash21(sid + uSeed * 4.3);
    if (srnd > mix(0.985, 0.94, uDensity)) {
      float tw = 0.5 + 0.5 * sin(phase * (1.0 + floor(srnd * 2.0)) + srnd * TAU);
      col += mix(vec3(1.0), uColor2, 0.3) * smoothstep(0.14, 0.0, length(sgv)) * tw * 0.65;
    }
  }

  // Radiant Bethlehem King Star flare + rainbow halo ring
  vec2 sp = vec2((vUv.x - uOrigin.x) * aspect, vUv.y - uOrigin.y) / max(uScale, 0.35);
  float d = length(sp);
  float pulse = 0.9 + 0.1 * sin(phase + uSeed);
  float core = exp(-d * mix(16.0, 7.5, uSoftness)) * 1.45 * pulse;
  float halo = exp(-d * mix(5.5, 2.8, uSoftness)) * 0.65 * pulse;

  // Crisp anisotropic 4-point cross flare
  float rayH = exp(-abs(sp.y) * 68.0) * exp(-abs(sp.x) * 4.8) * 0.9;
  float rayV = exp(-abs(sp.x) * 68.0) * exp(-abs(sp.y) * 3.8) * 1.15;

  // Subtle rainbow lens ring around star
  float ringR = 0.42;
  float lensRing = exp(-pow((d - ringR) / 0.065, 2.0)) * 0.28;
  vec3 prismRing = 0.5 + 0.5 * cos(d * 24.0 + atan(sp.y, sp.x) * 2.0 + vec3(0.0, 2.09, 4.19));

  vec3 starCol = uColor3 * (core + rayH + rayV) + uColor2 * halo + prismRing * lensRing;
  col += starCol * uIntensity;

  // Illuminated dark mountain silhouette ridge along bottom
  if (uTransparent < 0.5) {
    float mx = vUv.x * aspect * 2.4 + uSeed * 0.17;
    float ridgeH = 0.14 + 0.24 * exp(-pow((vUv.x - 0.5) * 3.8, 2.0)) + (fbm3(vec3(mx * 1.8, 1.3, uSeed * 0.1)) - 0.5) * 0.16;
    if (vUv.y < ridgeH) {
      float slopeLight = smoothstep(ridgeH - 0.12, ridgeH, vUv.y);
      float tex = fbm3(vec3(mx * 4.5, vUv.y * 8.0, 0.5));
      col = mix(uColor0 * 0.65, uColor1 * (0.45 + 0.85 * tex), slopeLight * exp(-abs(vUv.x - 0.5) * 3.2));
    }
  }

  fragColor = finishColor(col, clamp((core + halo + rayH + rayV) * 0.85, 0.0, 1.0));
}
`;

const LIGHT_STREAKS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 p = (vUv - 0.5);
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.35);

  // Soft vertical motion-blurred light veil (warm amber, white, slate-blue)
  vec3 col = uTransparent > 0.5 ? vec3(0.0) : uColor0;
  float alphaAccum = 0.0;

  float bands = mix(6.0, 18.0, uDensity);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float rnd = hash21(vec2(fi * 4.3, uSeed * 1.7));
    float cx = (rnd - 0.5) * 1.55 + sin(phase + fi * 1.3 + uSeed) * 0.14;
    float w = mix(0.035, 0.16, uSoftness) * (0.7 + 0.7 * hash21(vec2(fi, 8.1)));
    float streakX = exp(-pow(abs(p.x - cx) / max(w, 0.01), 2.2));
    float vDrift = sin(p.y * 2.4 + phase + fi * 1.7 + uSeed * 0.3) * 0.4 + 0.6;
    float vBlur = exp(-pow(p.y * mix(1.5, 0.65, uSoftness), 2.0));
    float n = fbm3(vec3(p.x * bands * 0.35 + fi, p.y * 0.45 + sin(phase) * 0.25, cos(phase) * 0.25 + uSeed));
    float e = streakX * vBlur * vDrift * (0.45 + 0.9 * n) * uIntensity * 0.58;

    vec3 bandCol = i < 2 ? uColor1 : (i < 4 ? uColor2 : uColor3);
    col += bandCol * e;
    alphaAccum += e * 0.7;
  }

  fragColor = finishColor(col, clamp(alphaAccum, 0.0, 1.0));
}
`;

const SOLAR_ORB_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 delta = vUv - uOrigin;
  delta.x *= aspect;
  float dist = length(delta);

  // Soft minimal glowing sun / amber orb floating in matte darkness
  float breathe = 1.0 + sin(phase + uSeed * 0.2) * 0.035;
  float r = mix(0.2, 0.42, clamp(uScale * 0.5, 0.1, 1.0)) * breathe;
  float blurEdge = mix(0.04, 0.22, uSoftness);

  float disc = smoothstep(r + blurEdge, max(0.0, r - blurEdge * 0.65), dist);
  float rimGlow = exp(-abs(dist - r * 0.88) * mix(10.0, 4.5, uSoftness)) * 0.55;
  float outerAura = exp(-dist * mix(4.2, 1.8, uSoftness)) * 0.48;

  // Vertical warmth fade inside the orb (golden top -> deep burnt orange bottom)
  float innerGrad = smoothstep(r, -r, delta.y);
  float tex = fbm3(vec3(delta * 4.5 + vec2(cos(phase), sin(phase)) * 0.28, sin(phase) * 0.25 + uSeed * 0.1));
  vec3 orbCol = mix(uColor3, uColor2, clamp(innerGrad * 0.78 + (tex - 0.5) * 0.25, 0.0, 1.0));
  orbCol = mix(orbCol, uColor1, smoothstep(0.5, 1.0, dist / max(r, 0.05)));

  vec3 col = uTransparent > 0.5 ? vec3(0.0) : uColor0;
  col += (orbCol * disc + uColor2 * rimGlow + mix(uColor1, uColor2, 0.5) * outerAura) * uIntensity;
  float alpha = clamp((disc + rimGlow * 0.65 + outerAura * 0.45) * uIntensity, 0.0, 1.0);

  fragColor = finishColor(col, alpha);
}
`;

const CHROME_FOLD_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 p = vUv - uOrigin;
  p.x *= aspect;
  p = rotate2D(p, uAngle) / max(uScale, 0.35);

  // Sculptural liquid chrome / satin ridge gliding across obsidian void
  float s = uSeed * 0.19;
  float curve = sin(p.x * 2.1 + phase + s) * 0.26 + cos(p.x * 1.15 - phase) * 0.14;
  float d1 = p.y - curve;
  float d2 = p.y - curve * 0.65 + 0.28;

  float ridgeSharp = mix(14.0, 4.2, uSoftness);
  float silk1 = exp(-pow(abs(d1) * ridgeSharp, 1.65));
  float silk2 = exp(-pow(abs(d2) * (ridgeSharp * 0.55), 1.8)) * 0.52;
  float broad = exp(-pow(abs(d1) * 2.2, 1.8)) * 0.35;

  // Fine directional metallic sheen
  float sheen = 0.68 + 0.32 * fbm3(vec3(p * 3.0 + vec2(cos(phase), sin(phase)) * 0.3, s));
  float light = (silk1 * 1.05 + silk2 + broad) * sheen * uIntensity;

  vec3 metal = mix(uColor1, uColor2, clamp(silk1 + broad * 0.4, 0.0, 1.0));
  metal = mix(metal, uColor3, clamp(pow(max(0.0, silk1), 2.1), 0.0, 1.0));
  vec3 col = uTransparent > 0.5 ? metal * light : (uColor0 + metal * light);

  fragColor = finishColor(col, clamp(light * 0.85, 0.0, 1.0));
}
`;

const SKY_CLOUDS_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float phase = TAU * uT * max(1.0, floor(uCycles + 0.5));
  vec2 p = vec2((vUv.x - 0.5) * aspect, vUv.y) * (1.8 / max(uScale, 0.35));

  // Daylight peaceful cumulus clouds drifting lazily across azure sky
  vec2 drift = vec2(cos(phase) * 0.35, sin(phase) * 0.14);
  float n1 = fbm3(vec3(p + drift + uSeed * 0.17, sin(phase) * 0.25));
  float n2 = fbm3(vec3(p * 2.15 + vec2(n1 * 0.8, -n1 * 0.45) - drift * 0.5, cos(phase) * 0.28 + uSeed * 0.11));
  float puffs = n1 * 0.62 + n2 * 0.48;

  float cover = mix(0.62, 0.34, uDensity);
  float cloudMask = smoothstep(cover - mix(0.1, 0.26, uSoftness), cover + 0.26, puffs);
  float sunlit = smoothstep(0.32, 0.92, n2 + vUv.y * 0.25);

  vec3 sky = mix(uColor1, uColor0, smoothstep(0.12, 0.96, vUv.y));
  vec3 cloudShade = mix(uColor2, uColor3, sunlit);
  vec3 col = mix(sky, cloudShade, clamp(cloudMask * uIntensity, 0.0, 1.0));
  if (uTransparent > 0.5) {
    col = cloudShade * cloudMask * uIntensity;
  }

  fragColor = finishColor(col, clamp(cloudMask * uIntensity, 0.0, 1.0));
}
`;

export const GLITTER_WARP_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 delta = vUv - uOrigin;
  delta.x *= aspect;
  vec2 p = rotate2D(delta, uAngle);

  float dist = max(length(p), 0.008);
  float ang = atan(p.y, p.x);
  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));
  float phase = TAU * tNorm;
  float safeScale = max(uScale, 0.12);
  float safeSoft = clamp(uSoftness, 0.0, 2.0);
  float safeDens = clamp(uDensity, 0.05, 2.5);

  vec3 col = uTransparent > 0.5 ? vec3(0.0) : mix(uColor0, uColor1 * 0.28, exp(-dist * 0.72));
  float alphaAccum = 0.0;

  // Natural cluster shafts across the sky fan (subtle valleys, never empty edges)
  float fan = 0.72 + 0.28 * pow(max(0.0, sin(ang * 9.0 + uSeed * 0.4) * 0.5 + 0.5), 1.2);
  fan *= 0.78 + 0.22 * sin(ang * 21.0 - uSeed * 0.7 + sin(phase) * 0.12);

  // 3 dense ultra-fine radial needle-streak + sparkling starlight sheets (100% seamless log flow)
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float spokes = (layer == 0 ? 165.0 : (layer == 1 ? 260.0 : 380.0)) * mix(0.55, 1.45, min(safeDens, 2.0) * 0.65);
    float sector = ang * spokes / TAU + uSeed * (0.43 + fl * 0.29) + fl * 11.7;
    float id = floor(sector);
    float localA = fract(sector) - 0.5;
    float rnd = hash21(vec2(id + fl * 31.1, uSeed * 1.7 + fl * 5.3));
    float rnd2 = hash21(vec2(id * 2.3 + fl * 7.9, uSeed + 9.4));

    float keepMask = step(mix(0.45, 0.0, clamp(safeDens * 0.85, 0.0, 1.0)), rnd);
    float speed = layer == 0 ? 1.0 : (layer == 1 ? 2.0 : 3.0);
    float rFreq = mix(2.0, 4.4, clamp(safeScale * 0.42, 0.0, 1.0)) * (layer == 2 ? 1.35 : 1.0);
    float radialCoord = log(dist + 0.08) * rFreq - tNorm * speed + rnd2 * 6.0;
    float seg = fract(radialCoord);

    float lineW = mix(0.068, 0.22, rnd2 * (0.35 + 0.65 * clamp(safeSoft, 0.0, 1.3)));
    float needle = exp(-pow(abs(localA) / max(lineW, 0.015), 2.1));
    float needleHalo = exp(-pow(abs(localA) / max(lineW * 2.4, 0.035), 2.0)) * 0.34;

    float tail = smoothstep(0.0, 0.14, seg) * smoothstep(1.0, clamp(mix(0.32, 0.72, safeSoft * 0.55), 0.18, 0.94), seg);
    float dTip = (seg - 0.14) / max(0.03, 0.062 * safeSoft);
    float tipSpark = exp(-(dTip * dTip)) * (0.8 + 0.6 * sin(phase * speed + rnd * TAU));

    // Pinpoint glitter star dots riding inside each streak
    float starPos = fract(radialCoord * 3.0 + rnd * 3.7);
    float dStar = (starPos - 0.5) / 0.09;
    float starDot = exp(-(dStar * dStar)) * exp(-pow(abs(localA) / max(lineW * 1.25, 0.02), 2.0));
    float twinkle = 0.6 + 0.4 * sin(phase * (1.0 + mod(floor(rnd * 3.0), 2.0)) + rnd2 * TAU);
    float starMask = step(0.32, fract(rnd * 7.3));

    float distFade = smoothstep(0.02, 0.15, dist) * exp(-dist * mix(0.24, 0.04, clamp(safeSoft * 0.65, 0.0, 1.0)));
    float layerGain = layer == 0 ? 0.98 : (layer == 1 ? 0.78 : 0.58);
    float e = (tail * 0.96 + tipSpark * 0.95 + starDot * starMask * twinkle * 1.45) * (needle + needleHalo) * keepMask * fan * distFade * layerGain * uIntensity;

    vec3 rayCol = mix(uColor1, uColor2, 0.35 + 0.65 * rnd2);
    rayCol = mix(rayCol, uColor3, clamp(tipSpark * 0.85 + starDot * starMask * 0.95 + tail * 0.28, 0.0, 1.0));
    col += rayCol * e;
    alphaAccum += e * 0.78;
  }

  // Soft wide luminous haze across the upward starlight canopy
  float aura = exp(-dist * 0.95) * fan * 0.34 * uIntensity;
  col += mix(uColor1, uColor2, 0.42) * aura;
  alphaAccum += aura * 0.48;

  fragColor = finishColor(col, clamp(alphaAccum, 0.0, 1.0));
}
`;

const EMBER_RAIN_SHADER = `${COMMON_GLSL}
void main() {
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  float tNorm = fract(uT * max(1.0, floor(uCycles + 0.5)));
  float safeScale = max(uScale, 0.12);
  float safeSoft = clamp(uSoftness, 0.0, 2.0);
  float safeDens = clamp(uDensity, 0.05, 2.5);

  vec2 uvBase = vec2((vUv.x - uOrigin.x) * aspect, vUv.y - uOrigin.y);
  uvBase = rotate2D(uvBase, uAngle);

  vec3 col = uTransparent > 0.5 ? vec3(0.0) : mix(uColor0, uColor1 * 0.26, smoothstep(0.0, 0.8, 1.0 - abs(vUv.y - 0.5)));
  float alphaAccum = 0.0;

  // 3 parallax curtains of staggered vertical golden light-tubes (seamless integer speeds)
  for (int layer = 0; layer < 3; layer++) {
    float fl = float(layer);
    float baseCols = layer == 0 ? 72.0 : (layer == 1 ? 46.0 : 28.0);
    float cols = baseCols * mix(0.45, 1.35, min(safeDens, 2.0) * 0.65) / clamp(safeScale * 0.72, 0.25, 2.8);
    float rows = layer == 0 ? 3.0 : (layer == 1 ? 2.0 : 1.0);

    float xScaled = uvBase.x * cols + fl * 7.13;
    float colId = floor(xScaled);
    float colX = fract(xScaled) - 0.5;
    float rnd = hash21(vec2(colId + fl * 23.7, uSeed * 1.9 + fl * 4.1));
    float rnd2 = hash21(vec2(colId * 3.1 + fl * 11.3, uSeed + 6.7));

    // Rhythmic chevron wave stagger creating cathedral curtain rows
    float waveFreq = mix(2.2, 4.8, clamp(safeScale * 0.3, 0.0, 1.0));
    float chevron = abs(fract((uvBase.x + fl * 0.09) * waveFreq + uSeed * 0.07) - 0.5) * 1.15;
    float fallSpeed = (layer == 0 ? 1.0 : (layer == 1 ? 2.0 : 1.0)) + floor(rnd * 2.0);
    float yTrack = fract(uvBase.y * rows + chevron + tNorm * fallSpeed + rnd2 * 0.55);

    float tailLen = clamp(mix(0.32, 0.88, clamp(safeSoft * 0.6, 0.0, 1.0)) * (0.65 + 0.55 * rnd), 0.12, 0.96);
    float tail = smoothstep(0.0, 0.03, yTrack) * smoothstep(tailLen, 0.025, yTrack);
    float head = exp(-abs(yTrack - 0.04) * mix(44.0, 20.0, clamp(safeSoft * 0.5, 0.0, 1.0)));

    float tubeW = mix(0.055, 0.155, clamp(safeSoft * 0.55, 0.0, 1.0)) * (layer == 0 ? 0.72 : (layer == 1 ? 1.0 : 1.32));
    float streakX = exp(-pow(abs(colX) / max(tubeW, 0.015), 2.1));
    float haloX = exp(-pow(abs(colX) / max(tubeW * 3.4, 0.04), 2.0)) * 0.48;

    float keepMask = step(mix(0.55, 0.0, clamp(safeDens * 0.95, 0.0, 1.0)), rnd);
    float gain = layer == 0 ? 0.58 : (layer == 1 ? 0.88 : 1.05);
    float body = (tail * 0.82 + head * 1.45) * streakX;
    float glow = (tail * 0.5 + head * 0.9) * haloX;
    float e = (body + glow) * keepMask * gain * uIntensity;

    vec3 tubeCol = mix(uColor1, uColor2, clamp(tail * 0.85 + rnd2 * 0.25, 0.0, 1.0));
    tubeCol = mix(tubeCol, uColor3, clamp(head * 0.92 + body * 0.32, 0.0, 1.0));
    col += tubeCol * e;
    alphaAccum += e * 0.78;
  }

  fragColor = finishColor(col, clamp(alphaAccum, 0.0, 1.0));
}
`;

export const SHADER_SOURCES: Record<ShaderKind, string> = {
  aurora: AURORA_SHADER,
  liquid: LIQUID_SHADER,
  rays: RAYS_SHADER,
  particles: PARTICLES_SHADER,
  waves: WAVES_SHADER,
  nebula: NEBULA_SHADER,
  caustics: CAUSTICS_SHADER,
  starfield: STARFIELD_SHADER,
  rings: RINGS_SHADER,
  mesh: MESH_SHADER,
  horizon: HORIZON_SHADER,
  spotlights: SPOTLIGHTS_SHADER,
  'led-grid': LED_GRID_SHADER,
  'strobe-bars': STROBE_BARS_SHADER,
  'warp-tunnel': WARP_TUNNEL_SHADER,
  'horizon-grad': HORIZON_GRAD_SHADER,
  'dot-tunnel': DOT_TUNNEL_SHADER,
  'op-wave': OP_WAVE_SHADER,
  'gold-parchment': GOLD_PARCHMENT_SHADER,
  'molten-silk': MOLTEN_SILK_SHADER,
  starfall: STARFALL_SHADER,
  'velvet-curtains': VELVET_CURTAINS_SHADER,
  'candle-bokeh': CANDLE_BOKEH_SHADER,
  'rect-tunnel': RECT_TUNNEL_SHADER,
  'paint-canvas': PAINT_CANVAS_SHADER,
  'fluted-glass': FLUTED_GLASS_SHADER,
  'chromatic-bloom': CHROMATIC_BLOOM_SHADER,
  'storm-ocean': STORM_OCEAN_SHADER,
  'king-star': KING_STAR_SHADER,
  'light-streaks': LIGHT_STREAKS_SHADER,
  'solar-orb': SOLAR_ORB_SHADER,
  'chrome-fold': CHROME_FOLD_SHADER,
  'sky-clouds': SKY_CLOUDS_SHADER,
  'glitter-warp': GLITTER_WARP_SHADER,
  'ember-rain': EMBER_RAIN_SHADER,
};

export const SHADER_META: Record<
  ShaderKind,
  { label: string; description: string; defaultTransparent: boolean }
> = {
  aurora: {
    label: 'Aurora Ribbons',
    description: 'Layered northern-lights curtains with subtle stars',
    defaultTransparent: false,
  },
  liquid: {
    label: 'Liquid Silk',
    description: 'Smooth domain-warped gradient mesh',
    defaultTransparent: false,
  },
  rays: {
    label: 'Sanctuary Rays',
    description: 'Volumetric beams from an adjustable anchor',
    defaultTransparent: true,
  },
  particles: {
    label: 'Bokeh & Embers',
    description: 'Seamless looping depth dust & glowing orbs',
    defaultTransparent: true,
  },
  waves: {
    label: 'Still Waves',
    description: 'Layered luminous ribbons for reflective sets',
    defaultTransparent: false,
  },
  nebula: {
    label: 'Atmospheric Mist',
    description: 'Periodic domain-warped fog & clouds',
    defaultTransparent: false,
  },
  caustics: {
    label: 'Glass Caustics',
    description: 'Prism refraction light overlay',
    defaultTransparent: true,
  },
  starfield: {
    label: 'Deep Starfield',
    description: 'Parallax twinkling stars & subtle flares',
    defaultTransparent: true,
  },
  rings: {
    label: 'Ripple Rings',
    description: 'Concentric meditative wave rings',
    defaultTransparent: true,
  },
  mesh: {
    label: 'Prism Mesh',
    description: 'Vertical editorial light planes & shimmer',
    defaultTransparent: false,
  },
  horizon: {
    label: 'Horizon Bloom',
    description: 'Calm sky glow & rippled water reflection',
    defaultTransparent: false,
  },
  spotlights: {
    label: 'Stage Spotlights',
    description: 'Sweeping concert truss beams & floor haze',
    defaultTransparent: true,
  },
  'led-grid': {
    label: 'LED Pixel Grid',
    description: 'Stage LED dot-matrix & scanline overlay',
    defaultTransparent: true,
  },
  'strobe-bars': {
    label: 'Kinetic Light Bars',
    description: 'Sliding architectural bars for praise sets',
    defaultTransparent: true,
  },
  'warp-tunnel': {
    label: 'Warp Starburst',
    description: 'High-speed radial streaks bursting outward',
    defaultTransparent: false,
  },
  'horizon-grad': {
    label: 'Horizon Gradient',
    description: 'Ultra-smooth breathing 4-stop vertical sky',
    defaultTransparent: false,
  },
  'dot-tunnel': {
    label: 'Halftone Arch Tunnel',
    description: 'Perspective dotted arch receding in depth',
    defaultTransparent: false,
  },
  'op-wave': {
    label: 'Optical Checker Wave',
    description: 'Rippling monochrome 2026 wave grid',
    defaultTransparent: false,
  },
  'gold-parchment': {
    label: 'Gold Parchment Burst',
    description: 'Weathered brushed-gold texture & starburst',
    defaultTransparent: false,
  },
  'molten-silk': {
    label: 'Molten Liquid Glow',
    description: 'Deep obsidian fold with radiant warm silk',
    defaultTransparent: false,
  },
  starfall: {
    label: 'Starfall Rain',
    description: 'Seamless falling glowing meteor streaks',
    defaultTransparent: true,
  },
  'velvet-curtains': {
    label: 'Velvet Curtains',
    description: 'Swaying pleated stage drapery & sheen',
    defaultTransparent: false,
  },
  'candle-bokeh': {
    label: 'Candlelight Flames',
    description: 'Soft-focus flickering sanctuary candles',
    defaultTransparent: true,
  },
  'rect-tunnel': {
    label: 'Nested Frame Tunnel',
    description: 'Glowing rounded-rect perspective loop',
    defaultTransparent: false,
  },
  'paint-canvas': {
    label: 'Renaissance Paint',
    description: 'Oil brush canvas with gold-leaf highlights',
    defaultTransparent: false,
  },
  'fluted-glass': {
    label: 'Fluted Glass',
    description: 'Vertical ribbed sanctuary glass refraction',
    defaultTransparent: true,
  },
  'chromatic-bloom': {
    label: 'Chromatic Lens Leak',
    description: 'Soft prismatic rainbow lens dispersion',
    defaultTransparent: true,
  },
  'storm-ocean': {
    label: 'Stormy Ocean Waves',
    description: 'Turbulent dark sea & rolling foam crests',
    defaultTransparent: false,
  },
  'king-star': {
    label: 'King Star Ridge',
    description: 'Bethlehem flare & rainbow halo over peak',
    defaultTransparent: false,
  },
  'light-streaks': {
    label: 'Vertical Light Veil',
    description: 'Soft motion-blurred glowing vertical streaks',
    defaultTransparent: true,
  },
  'solar-orb': {
    label: 'Amber Solar Orb',
    description: 'Minimal glowing warm sun disc on dark stage',
    defaultTransparent: false,
  },
  'chrome-fold': {
    label: 'Liquid Chrome Fold',
    description: 'Sculptural satin-silver light wave on black',
    defaultTransparent: false,
  },
  'sky-clouds': {
    label: 'Daylight Sky Clouds',
    description: 'Peaceful cumulus clouds on bright azure sky',
    defaultTransparent: false,
  },
  'glitter-warp': {
    label: 'Starlight Burst',
    description: 'Fine radial starlight needles & glitter streaks',
    defaultTransparent: true,
  },
  'ember-rain': {
    label: 'Golden Light Rain',
    description: 'Dense staggered vertical glowing light curtains',
    defaultTransparent: true,
  },
};
