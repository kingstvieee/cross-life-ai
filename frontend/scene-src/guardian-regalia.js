import {AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial,
  PlaneGeometry, ShaderMaterial, SkinnedMesh, Vector3} from 'three';

/** B271 the Guardian's regalia, after the owner's reference picture (7 Dec 2026): a white fur mantle over his shoulders
 * and collar, a long pearl satin cape open at the front with a gold edge, and a soft light around him.
 *
 * Prototype only: it is added to the local Guardian v2 study (pearl-gold, not owner-approved), never to the approved
 * Guardian asset. Nothing is added to the face, jaw or morph targets.
 *  - Fur grows from his own shoulder and collar surface (the skinned mesh's own triangles in its bind pose), as shells
 *    that ride the same skeleton, so it fits him exactly and moves with him. Strands thin out toward the tips.
 *  - The cape hangs from his upper back, follows his chest, trails behind him as he walks and ripples a little.
 *  - The light is a soft glow behind him, stronger in a dark room than in a bright one.
 */
const SHELLS = 12;

function largestSkinnedMesh(root) {
  let best = null;
  root.traverse(n => { if (n.isSkinnedMesh && (!best || n.geometry.attributes.position.count > best.geometry.attributes.position.count)) best = n; });
  return best;
}

function furGeometry(src) {
  const g = src.geometry, pos = g.attributes.position, nor = g.attributes.normal;
  if (!pos || !nor || !g.attributes.skinIndex || !g.attributes.skinWeight) return null;
  g.computeBoundingBox(); const bb = g.boundingBox, H = bb.max.y - bb.min.y, y0 = bb.min.y;
  // which bind axis is his side (the arms' band is widest along it) and which way he faces (the nose leads)
  const spread = (axis, lo, hi) => { let a = Infinity, b = -Infinity; for (let i = 0; i < pos.count; i++) { const y = (pos.getY(i) - y0) / H;
    if (y < lo || y > hi) continue; const v = axis === 'x' ? pos.getX(i) : pos.getZ(i); a = Math.min(a, v); b = Math.max(b, v); } return [a, b]; };
  const sx = spread('x', .7, .8), sz = spread('z', .7, .8), side = (sz[1] - sz[0]) > (sx[1] - sx[0]) ? 'z' : 'x', fwd = side === 'z' ? 'x' : 'z';
  const head = spread(fwd, .9, .97), front = Math.abs(head[1]) >= Math.abs(head[0]) ? 1 : -1;
  const L = i => side === 'z' ? pos.getZ(i) : pos.getX(i), F = i => front * (fwd === 'x' ? pos.getX(i) : pos.getZ(i));
  const NF = i => front * (fwd === 'x' ? nor.getX(i) : nor.getZ(i));
  const keep = i => {
    const y = (pos.getY(i) - y0) / H, l = Math.abs(L(i)) / H, ny = nor.getY(i);
    if (y < .74 || y > .885) return false;
    if (NF(i) > .45 && l < .07) return false;                  // the throat and the emblem stay bare
    if (l <= .155) return ny > -.3;                              // collar and the tops of the shoulders
    return l <= .24 && y <= .84 && ny > .3;                      // shoulder caps, upward faces only
  };
  const index = g.index ? g.index.array : null, tri = index ? index.length / 3 : pos.count / 3, picked = [];
  for (let t = 0; t < tri; t++) { const a = index ? index[t * 3] : t * 3, b = index ? index[t * 3 + 1] : t * 3 + 1, c = index ? index[t * 3 + 2] : t * 3 + 2;
    if (keep(a) && keep(b) && keep(c)) picked.push(a, b, c); }
  if (picked.length < 300) return null;
  const map = new Map(), order = [];
  for (const v of picked) if (!map.has(v)) { map.set(v, order.length); order.push(v); }
  const out = new BufferGeometry();
  // read through the attribute (it may be interleaved or quantized), write plain arrays
  const read = (s, v, c) => c === 0 ? s.getX(v) : c === 1 ? s.getY(v) : c === 2 ? s.getZ(v) : s.getW(v);
  for (const name of ['position', 'normal', 'skinIndex', 'skinWeight']) {
    const s = g.attributes[name], n = s.itemSize, arr = name === 'skinIndex' ? new Uint16Array(order.length * n) : new Float32Array(order.length * n);
    order.forEach((v, k) => { for (let c = 0; c < n; c++) arr[k * n + c] = read(s, v, c); });
    out.setAttribute(name, new BufferAttribute(arr, n));
  }
  out.setIndex(picked.map(v => map.get(v)));
  return {geometry: out, H, triangles: picked.length / 3};
}

function furMaterial(layer, thickness, H) {
  const m = new MeshStandardMaterial({color: new Color('#f3ebde'), roughness: .96, metalness: 0});
  m.onBeforeCompile = shader => {
    shader.uniforms.uShell = {value: layer * thickness};
    shader.uniforms.uLayer = {value: layer};
    shader.uniforms.uFreq = {value: 420 / (H / .873)};
    shader.vertexShader = 'uniform float uShell;varying vec3 vFurP;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvFurP = position; transformed += normal * uShell;');
    shader.fragmentShader = 'uniform float uLayer;uniform float uFreq;varying vec3 vFurP;\n' +
      'float furHash(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}\n' +
      shader.fragmentShader.replace('#include <alphatest_fragment>',
        '#include <alphatest_fragment>\n' +
        'vec3 fp=vFurP*uFreq;float strand=furHash(floor(fp))*.7+furHash(floor(fp*.37))*.3;' +
        'if(uLayer>.001&&strand<.08+uLayer*.86)discard;' +
        'diffuseColor.rgb*=mix(.5,1.04,uLayer)*(.93+.1*furHash(floor(fp*.5)));');
  };
  m.customProgramCacheKey = () => 'staar-guardian-fur-v1';
  return m;
}

// B274 owner direction (9 Dec 2026): no cape. The cape is off unless a caller asks for it.
export function createGuardianRegalia(guardian, {reducedMotion = false, cape: withCape = false} = {}) {
  const parts = [], src = largestSkinnedMesh(guardian);
  if (!src) return {ready: false, update() {}, setRoomBrightness() {}, snapshot: () => ({ready: false}), dispose() {}};
  guardian.updateMatrixWorld(true);
  // fur mantle
  const fur = furGeometry(src); let furShells = 0;
  if (fur) {
    const thickness = .032 * fur.H;
    for (let i = 0; i < SHELLS; i++) {
      const shell = new SkinnedMesh(fur.geometry, furMaterial(i / (SHELLS - 1), thickness, fur.H));
      shell.bind(src.skeleton, src.bindMatrix); shell.frustumCulled = false; shell.name = 'staar-guardian-fur-' + i;
      shell.position.copy(src.position); shell.quaternion.copy(src.quaternion); shell.scale.copy(src.scale);
      src.parent.add(shell); parts.push(shell); furShells++;
    }
  }
  // cape: built in his own rest frame (he faces +Z), carried by his chest
  const chest = guardian.getObjectByName('B230_QA_Joint_Chest'), neck = guardian.getObjectByName('NeckTwist01') ?? chest;
  const shoulder = guardian.getObjectByName('B230_QA_Joint_UpperArm_L'), pelvis = guardian.getObjectByName('B230_QA_Joint_Pelvis');
  let cape = null, capeUniforms = null;
  if (withCape && chest && shoulder && pelvis) {
    const inv = new Matrix4().copy(guardian.matrixWorld).invert(), at = o => o.getWorldPosition(new Vector3()).applyMatrix4(inv);
    const s = at(shoulder), n = at(neck), p = at(pelvis), half = Math.abs(s.x);
    // an oval section: wide over the shoulder armour, close across the back, flaring toward the hem; open in front
    const top = s.y - .2 * (s.y - p.y), bottom = p.y * .26, zc = (s.z + p.z) / 2; // starts under the fur mantle
    const rx0 = half * 1.36, rz0 = half * .86, rx1 = half * 1.72, rz1 = half * 1.55;
    const cols = 42, rows = 30, span = 1.84, verts = [], uvs = [], trims = [], idx = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const t = j / rows, a = (i / cols - .5) * 2 * span, k = Math.pow(t, .8);
      // fabric: soft folds that deepen toward the hem, a longer back, a gently waved hem
      const fold = Math.sin(a * 5.5 + .6) * .55 + Math.sin(a * 9.3 + 1.7) * .45, depth = half * .3 * (.12 + .88 * t);
      const rx = rx0 + (rx1 - rx0) * k + fold * depth, rz = rz0 + (rz1 - rz0) * k + fold * depth;
      const hem = (bottom - top) * t * (1 + .1 * Math.cos(a) * t) + Math.sin(a * 7.1) * half * .05 * t * t;
      verts.push(Math.sin(a) * rx, top + hem, zc - Math.cos(a) * rz);
      uvs.push(i / cols, t);
      trims.push(i <= 1 || i >= cols - 1 || j >= rows - 2 ? 1 : 0);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2)); g.setAttribute('aTrim', new BufferAttribute(new Float32Array(trims), 1));
    g.setIndex(idx); g.computeVertexNormals();
    const m = new MeshPhysicalMaterial({color: new Color('#dcd3c4'), roughness: .72, metalness: 0, sheen: .7, sheenColor: new Color('#f3d9a6'), sheenRoughness: .55,
      emissive: new Color('#ffe6c4'), emissiveIntensity: .02, side: DoubleSide}); // solid satin: it hides what is behind it
    capeUniforms = {uTime: {value: 0}, uSpeed: {value: 0}, uSway: {value: 0}, uSize: {value: p.y}};
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, capeUniforms);
      shader.vertexShader = 'uniform float uTime,uSpeed,uSway,uSize;attribute float aTrim;varying float vTrim;\n' + shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvTrim=aTrim;float ct=uv.y,ca=(uv.x-.5)*2.;' +
        'transformed.z-=pow(ct,1.5)*uSize*(.025+.16*uSpeed);transformed.y+=pow(ct,2.)*uSize*.05*uSpeed;' +
        'transformed.x+=pow(ct,1.5)*uSize*.045*uSway;' +
        'float rip=sin(uTime*2.1+ct*5.5+ca*2.4)*pow(ct,1.3)*uSize*(.006+.02*uSpeed);transformed.z+=rip;transformed.x+=rip*.4*ca;');
      shader.fragmentShader = 'varying float vTrim;\n' + shader.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.64,.3),vTrim);diffuseColor.a=mix(diffuseColor.a,1.,vTrim);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance=mix(totalEmissiveRadiance,vec3(.9,.62,.22)*.8,vTrim);');
    };
    m.customProgramCacheKey = () => 'staar-guardian-cape-v1';
    cape = new Mesh(g, m); cape.name = 'staar-guardian-cape'; cape.renderOrder = 2; cape.frustumCulled = false;
    cape.matrixAutoUpdate = false; cape.matrixWorldAutoUpdate = false;
    // the chest's rest pose in his own frame: each frame the cape is carried by the chest as it now stands
    const chestRest = new Matrix4().multiplyMatrices(inv, chest.matrixWorld), chestRestInv = chestRest.clone().invert();
    cape.onBeforeRender = () => { cape.matrixWorld.multiplyMatrices(chest.matrixWorld, chestRestInv); };
    guardian.add(cape); parts.push(cape);
  }
  // soft light behind him
  const glowMaterial = new ShaderMaterial({transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    uniforms: {uStrength: {value: .32}}, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform float uStrength;varying vec2 v;void main(){vec2 p=(v-.5)*vec2(2.,2.);float d=length(p*vec2(1.,.62));' +
      'float g=pow(max(0.,1.-d),2.2);gl_FragColor=vec4(vec3(1.,.9,.72)*g*uStrength,1.);}'});
  const glow = new Mesh(new PlaneGeometry(1, 1), glowMaterial); glow.name = 'staar-guardian-glow'; glow.renderOrder = 1; glow.frustumCulled = false;
  const box = new Vector3(); { const b = src.geometry.boundingBox ?? (src.geometry.computeBoundingBox(), src.geometry.boundingBox); b.getSize(box); }
  const glowAt = new Vector3(), lastPos = new Vector3(), camPos = new Vector3();
  let speed = 0, time = 0, sway = 0, first = true;
  glow.onBeforeRender = (_r, _s, camera) => {
    (pelvis ?? guardian).getWorldPosition(glowAt); const h = box.y * guardian.scale.x;
    camera.getWorldPosition(camPos); const back = camPos.clone().sub(glowAt).setY(0).normalize().multiplyScalar(-.25 * h);
    glow.position.copy(glowAt).add(back).add(new Vector3(0, .05 * h, 0)); glow.scale.set(h * .95, h * 1.35, 1);
    glow.lookAt(camPos.x, glow.position.y, camPos.z); glow.updateMatrixWorld();
  };
  guardian.parent?.add(glow); parts.push(glow);
  for (const part of parts) part.traverse(n => { n.userData.staarGuardianPart = true; n.userData.staarRegalia = true; });
  return {
    ready: true,
    update(dt) {
      if (!(dt > 0)) return;
      time += reducedMotion ? 0 : dt;
      guardian.getWorldPosition(glowAt);
      if (first) { lastPos.copy(glowAt); first = false; }
      const v = glowAt.distanceTo(lastPos) / dt; lastPos.copy(glowAt);
      const h = box.y * guardian.scale.x || 1.9;
      speed += (Math.min(1.6, v / (1.3 * h / 1.9)) - speed) * (1 - Math.exp(-dt / .35));
      sway = Math.sin(time * 5.4) * Math.min(1, speed);
      if (capeUniforms) { capeUniforms.uTime.value = time; capeUniforms.uSpeed.value = reducedMotion ? 0 : speed; capeUniforms.uSway.value = reducedMotion ? 0 : sway; }
    },
    // a dark room shows his light more, a bright one less
    setRoomBrightness(l) { glowMaterial.uniforms.uStrength.value = .16 + .34 * (1 - Math.max(0, Math.min(1, l))); },
    snapshot: () => ({schema: 'staar-guardian-regalia-v1', ready: true, furShells, furTriangles: fur?.triangles ?? 0, cape: Boolean(cape), glow: true,
      speed: +speed.toFixed(2), prototypeOnly: true}),
    dispose() { for (const part of parts) { part.parent?.remove(part); part.material?.dispose?.(); if (part.geometry && part.geometry !== fur?.geometry) part.geometry.dispose(); } fur?.geometry.dispose(); },
  };
}
