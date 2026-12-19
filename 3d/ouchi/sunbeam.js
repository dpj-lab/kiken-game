/* =========================================================
 * おうち編：窓から差しこむ光の筋（光芒）と、光の中に舞うほこり
 *   窓の形を太陽の向きに押し出した範囲だけを、レイマーチで少しずつ明るくする。
 *   床に落ちる日だまり（影の計算）と同じ形になるので、光の筋と日だまりがずれない。
 *  - 加算・深度は書かない（環境遮蔽や当たり判定に影響しない）
 *  - 毎フレームの CPU の処理はない（時間を uniform で渡すだけ）
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

const BEAM_COMMON = /* glsl */ `
uniform vec3 uToSun;     // 太陽の方向（単位ベクトル）
uniform float uWinX;     // 窓の面（x）
uniform vec4 uWin;       // 窓の開口 y0, y1, z0, z1（上の階のベランダの影を含む）
uniform vec2 uMull;      // 召し合わせ（窓の中央の縦枠）z の中心・半分の幅
vec3 beamW;   // 窓の面で、この点に届く光が通った位置
float beamT;  // 窓からの距離
float inBeam(vec3 p) {
  float t = (uWinX - p.x) / uToSun.x;
  if (t <= 0.0) return 0.0;
  vec3 w = p + uToSun * t;
  beamW = w;
  beamT = t;
  float s = 0.025 + t * 0.012; // 遠くほど輪郭がぼける（半影）
  float e = smoothstep(-s, s, w.y - uWin.x) * smoothstep(-s, s, uWin.y - w.y)
          * smoothstep(-s, s, w.z - uWin.z) * smoothstep(-s, s, uWin.w - w.z);
  e *= 1.0 - 0.85 * (1.0 - smoothstep(uMull.y * 0.6, uMull.y + s, abs(w.z - uMull.x)));
  return e;
}`;

const VOL_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const VOL_FRAG = /* glsl */ `
${BEAM_COMMON}
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform vec3 uColor;
uniform float uStrength;
uniform float uTime;
varying vec3 vWorld;
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
void main() {
  vec3 ro = cameraPosition;
  vec3 rd = vWorld - ro;
  float len = length(rd);
  rd /= len;
  vec3 inv = 1.0 / rd;
  vec3 ta = (uBoxMin - ro) * inv;
  vec3 tb = (uBoxMax - ro) * inv;
  vec3 tmin = min(ta, tb);
  vec3 tmax = max(ta, tb);
  float tn = max(max(tmin.x, tmin.y), max(tmin.z, 0.0));
  float tf = min(min(min(tmax.x, tmax.y), tmax.z), len);
  if (tf <= tn) discard;
  float dt = (tf - tn) / float(STEPS);
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float acc = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = ro + rd * (tn + (float(i) + j) * dt);
    float b = inBeam(p);
    if (b > 0.001) {
      // 光の筋：窓の面での位置ごとに濃さを変える（光の向きにそろった縞になる）＋ 空気のゆらぎ
      float streak = vnoise(vec3(beamW.y * 7.0, beamW.z * 5.0, uTime * 0.05));
      streak = 0.25 + 1.1 * streak * streak;
      float haze = 0.7 + 0.6 * vnoise(p * 2.2 + vec3(uTime * 0.04, uTime * 0.02, -uTime * 0.03));
      acc += b * streak * haze * exp(-beamT * 0.35);
    }
  }
  vec3 c = uColor * (acc * dt * uStrength);
  gl_FragColor = vec4(c, 1.0);
}`;

const DUST_VERT = /* glsl */ `
${BEAM_COMMON}
attribute vec4 aMove; // xyz: 流れる速さ, w: 位相
uniform vec3 uBoxMin;
uniform vec3 uBoxMax;
uniform float uTime;
uniform float uSize;
uniform float uScale;
varying float vA;
void main() {
  vec3 size = uBoxMax - uBoxMin;
  vec3 p = uBoxMin + mod(position - uBoxMin + aMove.xyz * uTime, size);
  p += vec3(sin(uTime * 0.7 + aMove.w * 6.3), sin(uTime * 0.5 + aMove.w * 4.1), cos(uTime * 0.6 + aMove.w * 5.2)) * 0.02;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  // きらっと光る（向きで明るさが変わる小さな粒）
  float tw = 0.35 + 0.65 * pow(0.5 + 0.5 * sin(uTime * (1.1 + aMove.w) + aMove.w * 40.0), 3.0);
  // 箱の端では消える（流れて反対側から出てくるときに急に現れない）
  vec3 q = (p - uBoxMin) / size;
  float edge = smoothstep(0.0, 0.06, q.x) * smoothstep(1.0, 0.94, q.x) * smoothstep(0.0, 0.06, q.z) * smoothstep(1.0, 0.94, q.z);
  vA = inBeam(p) * tw * edge * smoothstep(0.15, 0.6, -mv.z);
  gl_PointSize = uSize * uScale / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const DUST_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vA;
void main() {
  if (vA < 0.003) discard;
  vec2 d = gl_PointCoord - 0.5;
  float r = 1.0 - smoothstep(0.1, 0.5, length(d));
  gl_FragColor = vec4(uColor * r * vA, 1.0);
}`;

/**
 * @param {{ toSun: THREE.Vector3, winX: number, win: number[], mull: number[], box: THREE.Box3, color?: THREE.Color, steps?: number, dust?: number, strength?: number }} o
 */
export function createSunbeam(o) {
  const group = new THREE.Group();
  const common = {
    uToSun: { value: o.toSun.clone().normalize() },
    uWinX: { value: o.winX },
    uWin: { value: new THREE.Vector4(...o.win) },
    uMull: { value: new THREE.Vector2(...o.mull) },
    uBoxMin: { value: o.box.min.clone() },
    uBoxMax: { value: o.box.max.clone() },
    uTime: { value: 0 },
  };
  const color = o.color ?? new THREE.Color(1.0, 0.93, 0.8);
  const vol = new THREE.ShaderMaterial({
    vertexShader: VOL_VERT,
    fragmentShader: VOL_FRAG,
    defines: { STEPS: o.steps ?? 14 },
    uniforms: { ...common, uColor: { value: color }, uStrength: { value: o.strength ?? 0.8 } },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  o.box.getSize(size);
  o.box.getCenter(center);
  const box = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), vol);
  box.position.copy(center);
  box.renderOrder = 5;
  box.frustumCulled = false;
  group.add(box);

  const N = o.dust ?? 160;
  const pos = new Float32Array(N * 3);
  const mv = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = o.box.min.x + Math.random() * size.x;
    pos[i * 3 + 1] = o.box.min.y + Math.random() * size.y;
    pos[i * 3 + 2] = o.box.min.z + Math.random() * size.z;
    mv[i * 4] = (Math.random() - 0.5) * 0.03;
    mv[i * 4 + 1] = -0.004 - Math.random() * 0.012; // ゆっくり落ちる
    mv[i * 4 + 2] = (Math.random() - 0.5) * 0.03;
    mv[i * 4 + 3] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("aMove", new THREE.BufferAttribute(mv, 4));
  const dustMat = new THREE.ShaderMaterial({
    vertexShader: DUST_VERT,
    fragmentShader: DUST_FRAG,
    uniforms: { ...common, uColor: { value: color.clone().multiplyScalar(1.6) }, uSize: { value: 0.011 }, uScale: { value: 600 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const dust = new THREE.Points(g, dustMat);
  dust.frustumCulled = false;
  dust.renderOrder = 6;
  group.add(dust);

  return {
    group,
    /**
     * @param {number} time 秒
     * @param {number} k 明るさ（0で非表示）
     * @param {number} scale 画面の高さ（画素）÷ 2tan(視野角/2)
     */
    update(time, k, scale) {
      common.uTime.value = time;
      vol.uniforms.uStrength.value = (o.strength ?? 0.8) * k;
      dustMat.uniforms.uScale.value = scale;
      dustMat.uniforms.uColor.value.copy(color).multiplyScalar(1.6 * k);
      group.visible = k > 0.01;
    },
    dispose() {
      box.geometry.dispose();
      vol.dispose();
      g.dispose();
      dustMat.dispose();
    },
  };
}
