import test from 'node:test';
import assert from 'node:assert/strict';
import {validateLockedGuardianWingedFinish,validateLockedGuardianArmorFinish,LOCKED_GUARDIAN_WINGED_FINISH} from '../scene-src/locked-guardian-armor-finish.mjs';
import {assertGuardianModelNotRejected,PRIVATE_B254_WINGED_REVIEW_ONLY_SHA256,PRIVATE_B255_WINGED_REVIEW_ONLY_SHA256} from '../scene-src/approved-guardian-asset.mjs';
import {canActivateArmoredGuardian3D,LOCKED_ARMORED_GUARDIAN} from '../src/guardian-armor-lock.ts';

test('exact B254 and B255 private hashes are denied in importer and runtime even with claimed approval',()=>{
 for(const hash of [PRIVATE_B254_WINGED_REVIEW_ONLY_SHA256,PRIVATE_B255_WINGED_REVIEW_ONLY_SHA256]){
  assert.throws(()=>assertGuardianModelNotRejected(hash),/private_winged_review_not_owner_device_approved/);
  assert.equal(canActivateArmoredGuardian3D({sourceImageSha256:LOCKED_ARMORED_GUARDIAN.sourceImageSha256,rigModelSha256:hash,identityAssetId:'test-only',founderApprovedRig:true,faceFidelityReviewed:true,armorFidelityReviewed:true,frontThreeQuarterProfileReviewed:true,speechSyncDeviceVerified:true,blendshapeTargets:['rest','sil','PP','FF','TH','DD','kk','CH','SS','nn','RR','aa','E','I','O','U']}),false);
 }
});
test('winged-body finish lock: exact locked textures, reversible variant, founder record', () => {
  const spec = LOCKED_GUARDIAN_WINGED_FINISH;
  const bin = Buffer.alloc(12 * 8);
  const gltf = {
    extras: {STAAR_Guardian_Winged_Armor_Finish_Lock: {schema: spec.schema, founderSelected: spec.founderSelected,
      finishReference: {build229SourceSha256: spec.build229SourceSha256}, wingedBodySourceSha256: spec.wingedBodySourceSha256,
      defaultVariantIndex: 1, alternateVariantIndex: 0, alternateNotApprovedAsDefault: true}},
    extensions: {KHR_materials_variants: {variants: [{name: 'Winged original - review only'}, {name: spec.materialVariantName}]}},
    bufferViews: Array.from({length: 6}, (_, i) => ({byteOffset: i * 8, byteLength: 8})),
    images: Array.from({length: 6}, (_, i) => ({bufferView: i})), textures: Array.from({length: 6}, (_, i) => ({source: i})),
    materials: [0, 1, 2].map(i => ({pbrMetallicRoughness: {metallicFactor: 1, roughnessFactor: 1, baseColorTexture: {index: 2 * i}, metallicRoughnessTexture: {index: 2 * i + 1}}}))
      .concat([0, 1, 2].map(() => ({pbrMetallicRoughness: {}}))),
    meshes: [{name: 'STAARWAARDD_Guardian_Winged_Body', primitives: [0, 1, 2].map(i => ({material: i,
      extensions: {KHR_materials_variants: {mappings: [{material: i, variants: [1]}, {material: 3 + i, variants: [0]}]}}}))}],
  };
  const pinned = spec.lockedTextures.flat();
  const sha = b => pinned[b.byteOffset / 8];                            // stands in for SHA-256 of each image's bytes
  assert.equal(validateLockedGuardianArmorFinish(gltf, bin, sha).wingedBody, true);
  assert.throws(() => validateLockedGuardianWingedFinish(gltf, bin, () => 'f'.repeat(64)), /locked_texture_mismatch/);
  const noVariant = structuredClone(gltf); noVariant.extensions.KHR_materials_variants.variants[1].name = 'chrome';
  assert.throws(() => validateLockedGuardianWingedFinish(noVariant, bin, sha), /missing_black_variant/);
  const notDefault = structuredClone(gltf); notDefault.extras.STAAR_Guardian_Winged_Armor_Finish_Lock.defaultVariantIndex = 0;
  assert.throws(() => validateLockedGuardianWingedFinish(notDefault, bin, sha), /missing_winged_founder_lock/);
  // a GLB without the winged record still goes through the original Build 229 / 232 rules
  assert.throws(() => validateLockedGuardianArmorFinish({}, bin, sha), /missing_founder_lock/);
});
