/* =========================================================
 * おうち編：部屋の映り込みと照り返し
 *   組み上がった部屋をキューブで撮影して
 *   - 映り込み（PMREM）：床・木部・金属・ガラスに、本物の窓・照明・家具が映る
 *   - 照り返し（球面調和の光）：床や壁で跳ね返った柔らかい光を、壁・天井・布にも当てる
 *  床は「箱に投影した映り込み」にして、窓の映り込みが歩いても正しい位置に見えるようにする。
 *
 *  - 撮影は部屋を作り直したとき（resetWorld）に1回だけ。毎フレームは撮らない
 *  - 照り返しの読み出しは非同期（readRenderTargetPixelsAsync）で、GPU を待たせない
 *  - 半精度の描画先が作れない端末では available=false（今までどおり半球光だけで照らす）
 * ========================================================= */
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js";

/* 映り込みの素材は、拡散光（ぼんやり明るくなる分）を照り返しの光に任せる（二重に明るくしない） */
const IBL_DIFFUSE_LINE = "iblIrradiance += getIBLIrradiance( geometryNormal );";
function patchEnv(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace(
      "#include <lights_fragment_maps>",
      THREE.ShaderChunk.lights_fragment_maps.replace(IBL_DIFFUSE_LINE, "iblIrradiance += getIBLIrradiance( geometryNormal ) * 0.3;"),
    )
    // つるつるの面（鏡・ガラス・金属）に点光源が映ると、半精度の描画先で無限大になることがある。
    // 1画素でも無限大・NaN があると、ぼかし（ブルーム・映り込みの撮影）で画面全体に広がるので抑える
    .replace(
      "#include <dithering_fragment>",
      "#include <dithering_fragment>\n\tgl_FragColor.rgb = any( isnan( gl_FragColor.rgb ) ) ? vec3( 0.0 ) : min( gl_FragColor.rgb, vec3( 2000.0 ) );",
    );
}
/* 箱に投影した映り込み（部屋の大きさに合わせて、撮影位置からのずれを直す） */
function patchBox(shader) {
  patchEnv(shader);
  const b = this.userData.envBox;
  shader.uniforms.envBoxMin = { value: b.min };
  shader.uniforms.envBoxMax = { value: b.max };
  shader.uniforms.envBoxPos = { value: b.pos };
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vEnvWorld;")
    .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n\tvEnvWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vEnvWorld;\nuniform vec3 envBoxMin;\nuniform vec3 envBoxMax;\nuniform vec3 envBoxPos;")
    .replace(
      "#include <envmap_physical_pars_fragment>",
      THREE.ShaderChunk.envmap_physical_pars_fragment.replace(
        "reflectVec = inverseTransformDirection( reflectVec, viewMatrix );",
        `reflectVec = inverseTransformDirection( reflectVec, viewMatrix );
			{
				vec3 rMax = ( envBoxMax - vEnvWorld ) / reflectVec;
				vec3 rMin = ( envBoxMin - vEnvWorld ) / reflectVec;
				vec3 rr = max( rMax, rMin );
				float tHit = max( 0.0, min( min( rr.x, rr.y ), rr.z ) );
				reflectVec = normalize( vEnvWorld + reflectVec * tHit - envBoxPos );
			}`,
      ),
    );
}

/**
 * 映り込みの素材にシェーダーの手直しを付ける
 * @param {THREE.MeshStandardMaterial} m
 * @param {{min:THREE.Vector3,max:THREE.Vector3,pos:THREE.Vector3}|null} box 床など、箱に投影するとき
 */
export function patchEnvMaterial(m, box = null) {
  if (box) {
    m.userData.envBox = box;
    m.onBeforeCompile = patchBox;
  } else {
    m.onBeforeCompile = patchEnv;
  }
  m.needsUpdate = true;
}

/**
 * 部屋の撮影器を作る
 * @param {THREE.WebGLRenderer} renderer
 * @param {{size?:number}} opts
 */
export function createRoomCapture(renderer, { size = 256 } = {}) {
  const ext = renderer.extensions;
  const hdr = ext.has("EXT_color_buffer_float") || ext.has("EXT_color_buffer_half_float");
  if (!hdr) return { available: false };
  const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(0.03, 30, cube);
  const SHN = 24;
  const shCube = new THREE.WebGLCubeRenderTarget(SHN, { type: THREE.HalfFloatType, generateMipmaps: false });
  const shCam = new THREE.CubeCamera(0.03, 30, shCube);
  const pmrem = new THREE.PMREMGenerator(renderer);

  /** 照り返し（球面調和 L2）を非同期で求める（読み出しの命令はこの関数を呼んだ時点で出る） */
  async function readSH() {
    const bufs = Array.from({ length: 6 }, () => new Uint16Array(SHN * SHN * 4));
    await Promise.all(bufs.map((b, f) => renderer.readRenderTargetPixelsAsync(shCube, 0, 0, SHN, SHN, b, f)));
    const flip = renderer.coordinateSystem === THREE.WebGLCoordinateSystem ? -1 : 1;
    const sh = new THREE.SphericalHarmonics3();
    const co = sh.coefficients;
    const basis = new Array(9).fill(0);
    const coord = new THREE.Vector3();
    const ps = 2 / SHN;
    const H = THREE.DataUtils.fromHalfFloat;
    let total = 0;
    for (let f = 0; f < 6; f++) {
      const d = bufs[f];
      for (let i = 0; i < d.length; i += 4) {
        // 念のため、無限大・NaN の画素は使わない
        const r = Math.min(200, H(d[i]) || 0);
        const g = Math.min(200, H(d[i + 1]) || 0);
        const b = Math.min(200, H(d[i + 2]) || 0);
        const p = i / 4;
        const col = (1 - ((p % SHN) + 0.5) * ps) * flip;
        const row = 1 - (Math.floor(p / SHN) + 0.5) * ps;
        switch (f) {
          case 0: coord.set(-1 * flip, row, col * flip); break;
          case 1: coord.set(1 * flip, row, -col * flip); break;
          case 2: coord.set(col, 1, -row); break;
          case 3: coord.set(col, -1, row); break;
          case 4: coord.set(col, row, 1); break;
          default: coord.set(-col, row, -1); break;
        }
        const l2 = coord.lengthSq();
        const w = 4 / (Math.sqrt(l2) * l2);
        total += w;
        coord.normalize();
        THREE.SphericalHarmonics3.getBasisAt(coord, basis);
        for (let j = 0; j < 9; j++) {
          co[j].x += basis[j] * r * w;
          co[j].y += basis[j] * g * w;
          co[j].z += basis[j] * b * w;
        }
      }
    }
    const norm = (4 * Math.PI) / total;
    for (let j = 0; j < 9; j++) co[j].multiplyScalar(norm);
    return sh;
  }

  return {
    available: true,
    /**
     * 1か所を撮影する
     * @returns {{ env: THREE.WebGLRenderTarget, sh: Promise<THREE.SphericalHarmonics3|null> }}
     */
    capture(scene, pos, prevEnv = null) {
      cam.position.copy(pos);
      cam.updateMatrixWorld(true);
      cam.update(renderer, scene);
      const env = pmrem.fromCubemap(cube.texture, prevEnv);
      shCam.position.copy(pos);
      shCam.updateMatrixWorld(true);
      shCam.update(renderer, scene);
      const sh = readSH().catch(() => null);
      return { env, sh };
    },
  };
}
