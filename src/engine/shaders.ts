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
};
