/**
 * STAARWAARDD Build 232: founder-selected black titanium + gold armour finish.
 * This checks GLB material data, not merely claimed metadata.
 * Release still requires separate final rig/rights/iPhone/Apple evidence.
 */
export const LOCKED_GUARDIAN_FULLBODY_FINISH = Object.freeze({
  schema: 'staar-guardian-fullbody-finish-v1',
  founderSelected: 'black-titanium-and-gold',
  build229SourceSha256: '84295da28d4b580f83cad8786cf684ea498c45d5185c85a7d09955b9c6b5f5b4',
  approvedBuild228FaceSha256: '4d739795c55711a19cd6c4ccb670053697b3ed8e23c2e3648940dac43433540b',
  materialVariantName: 'LOCKED black titanium and gold — founder selected',
});

function deny(reason) { throw new Error('guardian_rig_finish_' + reason); }
function finiteRGBA(value) {
  return Array.isArray(value) && value.length===4 &&
    value.every(v=>typeof v==='number' && Number.isFinite(v) && v>=0 && v<=1);
}

export function validateLockedGuardianBlackTitaniumFinish(gltf) {
  const record = gltf?.extras?.STAAR_Guardian_Armor_Finish_Lock;
  if (record?.founderSelected !== LOCKED_GUARDIAN_FULLBODY_FINISH.founderSelected ||
      record?.approvedBuild228FaceSourceSha256 !== LOCKED_GUARDIAN_FULLBODY_FINISH.approvedBuild228FaceSha256 ||
      record?.defaultVariantIndex !== 1 ||
      record?.alternateVariantIndex !== 0 ||
      record?.alternateNotApprovedAsDefault !== true) deny('missing_founder_lock');

  const variants = gltf?.extensions?.KHR_materials_variants?.variants;
  if (!Array.isArray(variants) || variants.length<2 ||
      variants[1]?.name !== LOCKED_GUARDIAN_FULLBODY_FINISH.materialVariantName)
    deny('missing_black_variant');

  const armor = gltf?.meshes?.find(m=>m?.name==='B229_chrome');
  const gilded = gltf?.meshes?.find(m=>m?.name==='B229_gold');
  const armorPrimitive = armor?.primitives?.[0];
  const goldPrimitive = gilded?.primitives?.[0];
  const blackMatId = armorPrimitive?.material;
  const goldMatId = goldPrimitive?.material;
  if (!Number.isInteger(blackMatId) || !Number.isInteger(goldMatId) ||
      record?.defaultMaterialIndex!==blackMatId) deny('missing_default_material');

  const black = gltf?.materials?.[blackMatId];
  const gold = gltf?.materials?.[goldMatId];
  const blackRGBA = black?.pbrMetallicRoughness?.baseColorFactor;
  const goldRGBA = gold?.pbrMetallicRoughness?.baseColorFactor;
  if (!/black_titanium/i.test(black?.name??'') ||
      !finiteRGBA(blackRGBA) ||
      Math.max(...blackRGBA.slice(0,3)) >= 0.30 ||
      !(Number.isFinite(black?.pbrMetallicRoughness?.metallicFactor) && black.pbrMetallicRoughness.metallicFactor >= 0.7))
    deny('default_not_black_titanium');
  if (!/gold/i.test(gold?.name??'') ||
      !finiteRGBA(goldRGBA) ||
      goldRGBA[0] < 0.65 || goldRGBA[1] < 0.35 ||
      goldRGBA[2] >= goldRGBA[0] ||
      !(Number.isFinite(gold?.pbrMetallicRoughness?.metallicFactor) && gold.pbrMetallicRoughness.metallicFactor >= 0.7))
    deny('gold_missing');

  const mappings=armorPrimitive?.extensions?.KHR_materials_variants?.mappings;
  if (!Array.isArray(mappings) ||
      !mappings.some(x=>x.material===blackMatId && Array.isArray(x.variants) && x.variants.includes(1)) ||
      !mappings.some(x=>x.material!==blackMatId && Array.isArray(x.variants) && x.variants.includes(0)))
    deny('reversible_variant_mapping_missing');
  return Object.freeze({defaultMaterialIndex:blackMatId,goldMaterialIndex:goldMatId,
    founderSelected:LOCKED_GUARDIAN_FULLBODY_FINISH.founderSelected,
    defaultBlackTitanium:true,alternateChromeReviewOnly:true});
}

/**
 * B254 extension: the same founder-selected Build 229 finish (black titanium + gold, no silver) applied to the
 * winged body. The winged armour is one baked texture per part, so the lock is the exact locked textures the
 * offline grade produced (measured: 0 silver texels, titanium texels under 0.30 linear, metallic 0.88 / 0.90).
 * The un-graded winged materials stay in the file only as variant 0, review only, never the default.
 */
export const LOCKED_GUARDIAN_WINGED_FINISH = Object.freeze({
  schema: 'staar-guardian-winged-finish-lock-v1',
  founderSelected: 'black-titanium-and-gold',
  build229SourceSha256: LOCKED_GUARDIAN_FULLBODY_FINISH.build229SourceSha256,
  wingedBodySourceSha256: '4a06b9a96e0ea6068394b9ccb1a2c74d61c455a94ddd201a935268309d4c961f',
  materialVariantName: LOCKED_GUARDIAN_FULLBODY_FINISH.materialVariantName,
  // per locked primitive: SHA-256 of the base colour and metallic-roughness image bytes
  lockedTextures: Object.freeze([
    ['e7eef398054dc024495b511fee7052192f8a591c79ca103f42353c3c1695ba2d','ea63631ef42171524cbc94487209e841973d3b3916edcc5bfb9211c2ad115021'],
    ['6000ede6b28bc678b3837dd6175161e18634099092e6ce7b785b0c2f9a08c71c','e6af42ae4e151db86111c1fea3528b48f4f4143b0631ef5709cd014491c0dfad'],
    ['f4a31f1f9824a03fe6e313e2d5b138423cc39ce1f876a08ada8b7338d851c6ee','a3dc0f2422664529f965b4f9dcf2a5e86ec8017b85b20470f892d02b80ae1144'],
  ]),
});

function imageSha(gltf, bin, textureIndex, sha256) {
  const t = gltf?.textures?.[textureIndex];
  const src = t?.extensions?.EXT_texture_webp?.source ?? t?.source;
  const view = gltf?.bufferViews?.[gltf?.images?.[src]?.bufferView];
  if (!view || !bin) return null;
  const off = view.byteOffset ?? 0;
  if (off + view.byteLength > bin.length) return null;
  return sha256(bin.subarray(off, off + view.byteLength));
}

export function validateLockedGuardianWingedFinish(gltf, bin, sha256) {
  const spec = LOCKED_GUARDIAN_WINGED_FINISH;
  const record = gltf?.extras?.STAAR_Guardian_Winged_Armor_Finish_Lock;
  if (record?.schema !== spec.schema || record?.founderSelected !== spec.founderSelected ||
      record?.finishReference?.build229SourceSha256 !== spec.build229SourceSha256 ||
      record?.wingedBodySourceSha256 !== spec.wingedBodySourceSha256 ||
      record?.defaultVariantIndex !== 1 || record?.alternateVariantIndex !== 0 ||
      record?.alternateNotApprovedAsDefault !== true) deny('missing_winged_founder_lock');
  const variants = gltf?.extensions?.KHR_materials_variants?.variants;
  if (!Array.isArray(variants) || variants.length !== 2 || variants[1]?.name !== spec.materialVariantName)
    deny('missing_black_variant');
  const body = gltf?.meshes?.find(m => m?.name === 'STAARWAARDD_Guardian_Winged_Body');
  if (!Array.isArray(body?.primitives) || body.primitives.length !== spec.lockedTextures.length) deny('missing_winged_body');
  body.primitives.forEach((p, i) => {
    const mat = gltf.materials?.[p.material];
    const pbr = mat?.pbrMetallicRoughness;
    const maps = p?.extensions?.KHR_materials_variants?.mappings;
    if (!Array.isArray(maps) || !maps.some(x => x.material === p.material && x.variants?.includes(1)) ||
        !maps.some(x => x.material !== p.material && x.variants?.includes(0)))
      deny('reversible_variant_mapping_missing');
    if (pbr?.metallicFactor !== 1 || pbr?.roughnessFactor !== 1) deny('default_not_black_titanium');
    const [base, mr] = spec.lockedTextures[i];
    if (imageSha(gltf, bin, pbr?.baseColorTexture?.index, sha256) !== base ||
        imageSha(gltf, bin, pbr?.metallicRoughnessTexture?.index, sha256) !== mr) deny('locked_texture_mismatch');
  });
  return Object.freeze({founderSelected: spec.founderSelected, defaultBlackTitanium: true, wingedBody: true,
    lockedPrimitives: body.primitives.length, alternateOriginalReviewOnly: true});
}

/** Either the Build 229 / 232 full-body lock or the winged-body extension of the same finish. */
export function validateLockedGuardianArmorFinish(gltf, bin, sha256) {
  if (gltf?.extras?.STAAR_Guardian_Winged_Armor_Finish_Lock) return validateLockedGuardianWingedFinish(gltf, bin, sha256);
  return validateLockedGuardianBlackTitaniumFinish(gltf);
}
