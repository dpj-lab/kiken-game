/* =========================================================
 * 仕上げの画面効果（ポストプロセス）
 *   シーンを HDR（半精度・MSAA 4x）で描く
 *   → 環境遮蔽（SSAO：家具の足もと・部屋の隅の柔らかい陰。半分の解像度＋奥行きを見たぼかし）
 *   → ブルーム（照明・窓・非常口サインのにじみ。デュアルフィルターで軽く）
 *   → トーンマップ（ACES）・色調整（コントラスト・彩度・ハイライトとシャドウの色味）・周辺減光・ディザ
 *
 *  - Three.js の追加モジュール（examples/jsm）は使わない（import map が要らず、オフライン保存の対象も増えない）
 *  - 使えない環境（半精度の描画先が作れない など）では available=false を返し、呼び出し側は今までどおり直接描く
 *  - 品質は setQuality(0〜3) で切り替える（0=画面効果なし）
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/* ---------- 環境遮蔽（Scalable Ambient Obscurance の考え方） ---------- */
const AO_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform mat4 projInv;
uniform vec2 depthTexel;   // 深度テクスチャ 1 画素ぶんの UV
uniform vec2 aoSize;       // AO 描画先の画素数
uniform float projScale;   // 1m が 奥行き1m の位置で何画素か（AO 描画先の画素）
uniform float radius;
uniform float intensity;
uniform float bias;
uniform float fadeFar;
varying vec2 vUv;

vec3 viewPos(vec2 uv) {
  // 深度の画素の中心に合わせる（ずれたまま組み合わせると、斜めから見た壁・床に縞が出る）
  uv = (floor(uv / depthTexel) + 0.5) * depthTexel;
  float d = texture2D(tDepth, uv).x;
  vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 v = projInv * c;
  return v.xyz / v.w;
}
// 画素ごとに向きを変える（あとでぼかすのでザラつきは消える）
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

void main() {
  // この AO の画素が受け持つ 2×2 のうち左下の深度の画素（中心）。
  // vUv のまま使うと画素の境目に乗り、丸め誤差で隣の画素を拾って法線がつぶれる（横すじの原因）
  vec2 uv0 = (floor(gl_FragCoord.xy) * 2.0 + 0.5) * depthTexel;
  float d0 = texture2D(tDepth, uv0).x;
  if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 P = viewPos(uv0);
  // 法線は深度から作る（左右・上下のうち、差の小さいほうを使って輪郭のにじみを防ぐ）
  vec3 pr = viewPos(uv0 + vec2(depthTexel.x, 0.0));
  vec3 pl = viewPos(uv0 - vec2(depthTexel.x, 0.0));
  vec3 pu = viewPos(uv0 + vec2(0.0, depthTexel.y));
  vec3 pd = viewPos(uv0 - vec2(0.0, depthTexel.y));
  vec3 dx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl;
  vec3 dy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;
  vec3 N = normalize(cross(dx, dy));

  float ssR = min(radius * projScale / -P.z, aoSize.y * 0.22); // 画面上の半径（画素）
  if (ssR < 1.0) { gl_FragColor = vec4(1.0); return; }
  float r2 = radius * radius;
  float rot = ign(gl_FragCoord.xy) * 6.2831853;
  float sum = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float a = (float(i) + 0.5) / float(SAMPLES);
    float ang = a * TURNS * 6.2831853 + rot;
    vec2 off = vec2(cos(ang), sin(ang)) * (ssR * a) / aoSize;
    vec3 Q = viewPos(uv0 + off);
    vec3 v = Q - P;
    float vv = dot(v, v);
    float vn = dot(v, N);
    float f = max(r2 - vv, 0.0);
    sum += f * f * f * max((vn - bias * -P.z) / (0.01 + vv), 0.0);
  }
  float ao = max(0.0, 1.0 - sum * intensity * (5.0 / (r2 * r2 * r2)) / float(SAMPLES));
  // 遠く（もや・けむりの中）では弱める
  ao = mix(ao, 1.0, smoothstep(fadeFar * 0.6, fadeFar, -P.z));
  gl_FragColor = vec4(ao, 0.0, 0.0, 1.0);
}`;

/* 奥行きを見たぼかし（縦・横の2回） */
const BLUR_FRAG = /* glsl */ `
uniform sampler2D tAO;
uniform sampler2D tDepth;
uniform vec2 dir;          // 1画素ぶんの UV（横 or 縦）
uniform vec2 depthTexel;
uniform float near;
uniform float far;
varying vec2 vUv;
float linZ(float d) { float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
void main() {
  // 深度は AO を計算したのと同じ画素（2×2 の左下）から読む
  vec2 dOff = -0.5 * depthTexel;
  float z0 = linZ(texture2D(tDepth, vUv + dOff).x);
  float acc = 0.0;
  float wsum = 0.0;
  for (int i = -4; i <= 4; i++) {
    vec2 uv = vUv + dir * float(i);
    float z = linZ(texture2D(tDepth, uv + dOff).x);
    float w = exp(-float(i * i) / 8.0) * max(0.0, 1.0 - abs(z - z0) / (0.03 * z0 + 0.015));
    acc += texture2D(tAO, uv).x * w;
    wsum += w;
  }
  gl_FragColor = vec4(acc / max(wsum, 1e-4), 0.0, 0.0, 1.0);
}`;

/* ---------- ブルーム ---------- */
// しきい値（なだらか）＋明るすぎる1画素のチラつきを抑える平均
const PREFILTER_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 texel;
uniform float threshold;
uniform float knee;
varying vec2 vUv;
vec3 pre(vec3 c) {
  float br = max(c.r, max(c.g, c.b));
  float rq = clamp(br - threshold + knee, 0.0, 2.0 * knee);
  rq = rq * rq / (4.0 * knee + 1e-4);
  float k = max(rq, br - threshold) / max(br, 1e-4);
  return c * k;
}
float karis(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
// 無限大・NaN の画素をぼかしに入れない（1画素でも入ると画面全体が黒くなる）
vec3 safe(vec3 c) { return any(isnan(c)) ? vec3(0.0) : min(c, vec3(1000.0)); }
void main() {
  vec3 a = safe(texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb);
  vec3 b = safe(texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)).rgb);
  vec3 c = safe(texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb);
  vec3 d = safe(texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb);
  float wa = karis(a), wb = karis(b), wc = karis(c), wd = karis(d);
  vec3 m = (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
  gl_FragColor = vec4(min(pre(m), vec3(64.0)), 1.0);
}`;
const DOWN_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb;
  s += texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)).rgb;
  s += texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb;
  s += texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(s / 8.0, 1.0);
}`;
const UP_FRAG = /* glsl */ `
uniform sampler2D tSrc;   // 小さいほう（ぼかし済み）
uniform sampler2D tBase;  // 同じ大きさの縮小画像
uniform vec2 texel;       // 小さいほうの1画素
uniform float scatter;
varying vec2 vUv;
void main() {
  vec3 s = vec3(0.0);
  s += texture2D(tSrc, vUv + texel * vec2(-2.0, 0.0)).rgb;
  s += texture2D(tSrc, vUv + texel * vec2(2.0, 0.0)).rgb;
  s += texture2D(tSrc, vUv + texel * vec2(0.0, -2.0)).rgb;
  s += texture2D(tSrc, vUv + texel * vec2(0.0, 2.0)).rgb;
  s += texture2D(tSrc, vUv + texel * vec2(-1.0, -1.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv + texel * vec2(1.0, -1.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv + texel * vec2(-1.0, 1.0)).rgb * 2.0;
  s += texture2D(tSrc, vUv + texel * vec2(1.0, 1.0)).rgb * 2.0;
  gl_FragColor = vec4(texture2D(tBase, vUv).rgb + s / 12.0 * scatter, 1.0);
}`;

/* ---------- 合成：AO・ブルーム → トーンマップ → 色調整 → 出力 ---------- */
const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform sampler2D tBloom;
uniform float aoStrength;
uniform float bloomStrength;
uniform float vignette;
uniform float saturation;
uniform float contrast;
uniform vec3 shadowTint;
uniform vec3 highlightTint;
uniform float aberration;
uniform vec2 resolution;
uniform float time;
uniform float debugAO;
uniform sampler2D tDepth;
uniform vec2 aoTexel;
uniform vec2 depthTexel;
uniform float near;
uniform float far;
uniform float aoOn;
varying vec2 vUv;

float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float linZ(float d) { float z = d * 2.0 - 1.0; return 2.0 * near * far / (far + near - z * (far - near)); }
// 半分の解像度の AO を、奥行きの近い画素だけで引き伸ばす（物の輪郭の外に陰がにじまない）
float aoUpsample() {
  vec2 hp = gl_FragCoord.xy * 0.5 - 0.5;
  vec2 i0 = floor(hp);
  vec2 f = hp - i0;
  float z0 = linZ(texture2D(tDepth, vUv).x);
  float acc = 0.0;
  float ws = 0.0;
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(mod(float(k), 2.0), floor(float(k) * 0.5));
    vec2 ij = i0 + o;
    float a = texture2D(tAO, (ij + 0.5) * aoTexel).x;
    float z = linZ(texture2D(tDepth, (ij * 2.0 + 0.5) * depthTexel).x);
    float bw = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y);
    float w = bw * exp(-abs(z - z0) / z0 * 30.0) + 1e-5;
    acc += a * w;
    ws += w;
  }
  return acc / ws;
}
void main() {
  vec2 uv = vUv;
  vec3 col;
  if (aberration > 0.0001) {
    // 揺れの最中だけ、ほんの少し色がずれる（レンズのにじみ）
    vec2 d = (uv - 0.5) * aberration;
    col = vec3(texture2D(tScene, uv + d).r, texture2D(tScene, uv).g, texture2D(tScene, uv - d).b);
  } else {
    col = texture2D(tScene, uv).rgb;
  }
  col = any(isnan(col)) ? vec3(0.0) : min(col, vec3(1000.0));
  float ao = aoOn > 0.5 ? aoUpsample() : 1.0;
  // 明るく照らされた所ほど AO を弱める（環境光の陰なので）
  float l = luma(col);
  col *= mix(1.0, ao, aoStrength * (1.0 - smoothstep(0.35, 2.0, l) * 0.7));
  col += texture2D(tBloom, uv).rgb * bloomStrength;

  gl_FragColor = vec4(col, 1.0);
  if (debugAO > 0.5) { gl_FragColor = vec4(vec3(ao), 1.0); return; }
  #include <tonemapping_fragment>
  vec3 c = gl_FragColor.rgb;
  // 色調整（トーンマップ後の 0〜1 で）
  float y = luma(c);
  c = mix(vec3(y), c, saturation);
  c = clamp((c - 0.5) * contrast + 0.5, 0.0, 1.0);
  float hl = smoothstep(0.25, 0.9, y);
  c *= mix(shadowTint, highlightTint, hl);
  // 周辺減光
  vec2 q = vUv - 0.5;
  q.x *= resolution.x / resolution.y;
  c *= 1.0 - vignette * smoothstep(0.35, 1.05, length(q));
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  // ディザ（暗い部屋のグラデーションの段差をなくす）
  float n = fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor.rgb += (n - 0.5) / 255.0;
}`;

function fsGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  return g;
}

/**
 * @param {THREE.WebGLRenderer} renderer
 * @returns 画面効果の操作（available=false のときは使わない）
 */
export function createPost(renderer) {
  const ext = renderer.extensions;
  const okFloat = ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float");
  if (!okFloat) return { available: false };

  const geo = fsGeometry();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(geo);
  quad.frustumCulled = false;
  const fsScene = new THREE.Scene();
  fsScene.add(quad);

  const rtOpts = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: 4, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  sceneRT.depthTexture = new THREE.DepthTexture(1, 1, THREE.FloatType); // 32bit：平らな壁で縞が出ないように
  const aoRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const aoRT2 = aoRT.clone();
  const LEVELS = 5;
  const down = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, rtOpts));
  const up = Array.from({ length: LEVELS }, () => new THREE.WebGLRenderTarget(1, 1, rtOpts));

  const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  white.needsUpdate = true;
  const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  black.needsUpdate = true;

  const mat = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const aoMats = {};
  const aoUniforms = {
    tDepth: { value: sceneRT.depthTexture }, projInv: { value: new THREE.Matrix4() },
    depthTexel: { value: new THREE.Vector2() }, aoSize: { value: new THREE.Vector2() },
    projScale: { value: 1 }, radius: { value: 0.2 }, intensity: { value: 0.6 }, bias: { value: 0.005 }, fadeFar: { value: 9 },
  };
  const aoMat = (samples) => {
    if (!aoMats[samples]) aoMats[samples] = mat(AO_FRAG, aoUniforms, { SAMPLES: samples, TURNS: samples >= 14 ? "7.0" : "5.0" });
    return aoMats[samples];
  };
  const blurMat = mat(BLUR_FRAG, {
    tAO: { value: null }, tDepth: { value: sceneRT.depthTexture }, dir: { value: new THREE.Vector2() }, depthTexel: { value: new THREE.Vector2() }, near: { value: 0.05 }, far: { value: 40 },
  });
  const preMat = mat(PREFILTER_FRAG, { tSrc: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 1.0 }, knee: { value: 0.6 } });
  const downMat = mat(DOWN_FRAG, { tSrc: { value: null }, texel: { value: new THREE.Vector2() } });
  const upMat = mat(UP_FRAG, { tSrc: { value: null }, tBase: { value: null }, texel: { value: new THREE.Vector2() }, scatter: { value: 0.85 } });
  const compMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: COMPOSITE_FRAG, depthTest: false, depthWrite: false, toneMapped: true,
    uniforms: {
      tScene: { value: sceneRT.texture }, tAO: { value: white }, tBloom: { value: black },
      aoStrength: { value: 0.85 }, bloomStrength: { value: 0.11 }, vignette: { value: 0.28 },
      saturation: { value: 1.05 }, contrast: { value: 1.04 },
      shadowTint: { value: new THREE.Color(0.975, 0.985, 1.02) }, highlightTint: { value: new THREE.Color(1.015, 1.0, 0.975) },
      aberration: { value: 0 }, debugAO: { value: 0 }, resolution: { value: new THREE.Vector2(1, 1) }, time: { value: 0 },
      tDepth: { value: sceneRT.depthTexture }, aoTexel: { value: new THREE.Vector2(1, 1) }, depthTexel: { value: new THREE.Vector2(1, 1) },
      near: { value: 0.05 }, far: { value: 40 }, aoOn: { value: 0 },
    },
  });

  const size = new THREE.Vector2();
  let W = 0;
  let H = 0;
  let quality = 3;
  const cfg = () => ({
    ao: quality >= 2,
    aoSamples: quality >= 3 ? 16 : 10,
    bloom: quality >= 1,
  });

  function resize(w, h) {
    W = w;
    H = h;
    sceneRT.setSize(w, h);
    const hw = Math.max(1, Math.ceil(w / 2));
    const hh = Math.max(1, Math.ceil(h / 2));
    aoRT.setSize(hw, hh);
    aoRT2.setSize(hw, hh);
    let bw = hw;
    let bh = hh;
    for (let i = 0; i < LEVELS; i++) {
      down[i].setSize(bw, bh);
      up[i].setSize(bw, bh);
      bw = Math.max(1, Math.ceil(bw / 2));
      bh = Math.max(1, Math.ceil(bh / 2));
    }
    compMat.uniforms.resolution.value.set(w, h);
  }

  function pass(material, target) {
    quad.material = material;
    renderer.setRenderTarget(target);
    renderer.render(fsScene, cam);
  }

  const state = {
    available: true,
    /** 揺れの強さ 0〜1（色ずれ） */
    shake: 0,
    params: compMat.uniforms,
    aoParams: aoUniforms,
    bloomParams: preMat.uniforms,
    get quality() { return quality; },
    /** シーンを描く先（シェーダーを先にコンパイルするときに、同じ条件にそろえる） */
    get target() { return sceneRT; },
    setQuality(q) { quality = Math.max(0, Math.min(3, q | 0)); },
    render(scene, camera) {
      renderer.getDrawingBufferSize(size);
      if (size.x !== W || size.y !== H) resize(size.x, size.y);
      const c = cfg();
      const prevAuto = renderer.autoClear;
      renderer.autoClear = true;
      // 1) シーン（HDR・線形）
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      // 2) 環境遮蔽
      if (c.ao) {
        aoUniforms.projInv.value.copy(camera.projectionMatrixInverse);
        aoUniforms.depthTexel.value.set(1 / W, 1 / H);
        aoUniforms.aoSize.value.set(aoRT.width, aoRT.height);
        aoUniforms.projScale.value = camera.projectionMatrix.elements[5] * 0.5 * aoRT.height;
        aoUniforms.fadeFar.value = scene.fog ? Math.max(2.5, scene.fog.far * 0.75) : 12;
        pass(aoMat(c.aoSamples), aoRT);
        blurMat.uniforms.depthTexel.value.set(1 / W, 1 / H);
        blurMat.uniforms.near.value = camera.near;
        blurMat.uniforms.far.value = camera.far;
        blurMat.uniforms.tAO.value = aoRT.texture;
        blurMat.uniforms.dir.value.set(1 / aoRT.width, 0);
        pass(blurMat, aoRT2);
        blurMat.uniforms.tAO.value = aoRT2.texture;
        blurMat.uniforms.dir.value.set(0, 1 / aoRT.height);
        pass(blurMat, aoRT);
        compMat.uniforms.tAO.value = aoRT.texture;
        compMat.uniforms.aoOn.value = 1;
        compMat.uniforms.aoTexel.value.set(1 / aoRT.width, 1 / aoRT.height);
        compMat.uniforms.depthTexel.value.set(1 / W, 1 / H);
        compMat.uniforms.near.value = camera.near;
        compMat.uniforms.far.value = camera.far;
      } else {
        compMat.uniforms.tAO.value = white;
        compMat.uniforms.aoOn.value = 0;
      }
      // 3) ブルーム
      if (c.bloom) {
        preMat.uniforms.tSrc.value = sceneRT.texture;
        preMat.uniforms.texel.value.set(1 / W, 1 / H);
        pass(preMat, down[0]);
        for (let i = 1; i < LEVELS; i++) {
          downMat.uniforms.tSrc.value = down[i - 1].texture;
          downMat.uniforms.texel.value.set(1 / down[i - 1].width, 1 / down[i - 1].height);
          pass(downMat, down[i]);
        }
        let src = down[LEVELS - 1];
        for (let i = LEVELS - 2; i >= 0; i--) {
          upMat.uniforms.tSrc.value = src.texture;
          upMat.uniforms.tBase.value = down[i].texture;
          upMat.uniforms.texel.value.set(1 / src.width, 1 / src.height);
          pass(upMat, up[i]);
          src = up[i];
        }
        compMat.uniforms.tBloom.value = up[0].texture;
      } else {
        compMat.uniforms.tBloom.value = black;
      }
      // 4) 合成して画面へ
      compMat.uniforms.aberration.value = Math.min(1, this.shake) * 0.006;
      compMat.uniforms.time.value = (compMat.uniforms.time.value + 1.7) % 1000;
      pass(compMat, null);
      renderer.autoClear = prevAuto;
    },
    dispose() {
      for (const t of [sceneRT, aoRT, aoRT2, ...down, ...up]) t.dispose();
      for (const m of [...Object.values(aoMats), blurMat, preMat, downMat, upMat, compMat]) m.dispose();
      geo.dispose();
    },
  };
  return state;
}
