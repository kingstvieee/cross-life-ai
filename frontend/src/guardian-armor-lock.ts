/** STAARWAARDD — founder-approved Guardian ARMOUR reference.
 * Approval applies ONLY to the pictured 2D visual design, not to a new 3D mesh.
 * Source: Library /STAARWAARDD/Guardian/Locked References/
 * STAARWAARDD_Guardian_Armored_Locked_Reference.png
 */
import { GUARDIAN_VISEMES, type GuardianFacialRig } from './guardian-visemes.ts';

export const LOCKED_ARMORED_GUARDIAN = Object.freeze({
  version: '2026-11-15-armored-v1',
  libraryPath: '/STAARWAARDD/Guardian/Locked References/STAARWAARDD_Guardian_Armored_Locked_Reference.png',
  sourceImageSha256: 'd7f18158a91778a7f3ce97c7326b1c75afefdc792c77ab02c4fead0e3ffa659c',
  sourceWidth: 1199,
  sourceHeight: 1312,
  approval: '2d-character-appearance-only',
  visualRequirements: [
    'Maintain face and hairstyle from the locked image without substitution',
    'Short closely cropped hair with visible curved shaved detailing',
    'Visible stud earrings and subtle nose stud',
    'Layered silver and gunmetal hard-surface armour, not a tracksuit',
    'Oversized articulated silver shoulder plates and high armoured collar',
    'Fine illuminated gold seams across chest, shoulders and collar',
    'Large circular gold maple-leaf emblem centered on breastplate',
    'Toronto dusk skyline and CN Tower are scene context, not part of the mesh',
  ],
} as const);

// A 2D cinematic approval does not override the Build 202 rejected 3D-model verdict.
export const REJECTED_BUILD202_GUARDIAN_MODEL_SHA256 = '847c2f412b0184a372cd8a6a9149b78fcfe33a7e3127297196a80611f5e0f50d' as const;

export const PRIVATE_BUILD208_QA_ONLY_MODEL_SHA256 = '09dcb3cb56b70f5a2b38e5d5f68de627a62df5ad42ad89e2f9d9123d92cf70b5' as const;
export const PRIVATE_BUILD222_UNAPPROVED_ARTIST_MODEL_SHA256 = '325bc975ccae49db54e5c5ac761a229d7b66930663cb68f5ff5844a507771a36' as const;
export const PRIVATE_BUILD225_UNAPPROVED_MULTIVIEW_SHA256 = '3332367a0085c1c7a873704564aa7decbde906a17a95960eb7eb39805d59228a' as const;
// Review-only Build 227 profile/neck repair has no final likeness or physical-device proof.
export const PRIVATE_BUILD227_UNAPPROVED_PROFILE_QA_SHA256 = '8168758c8d8b3c448069315b451147f7d655227f8e1963adfc7fac915e595ab3' as const;
// Founder has visually accepted the exact Build 228 binary; physical-device/neck/armour/release evidence has NOT been accepted.
export const PRIVATE_BUILD228_OWNER_VISUAL_APPROVED_DEVICE_PENDING_SHA256 = '4d739795c55711a19cd6c4ccb670053697b3ed8e23c2e3648940dac43433540b' as const;
// Private Build 229 static-body and 230 approximate-body-rig candidates have no owner/full device acceptance.
export const PRIVATE_BUILD229_STATIC_BODY_REVIEW_SHA256 = '84295da28d4b580f83cad8786cf684ea498c45d5185c85a7d09955b9c6b5f5b4' as const;
export const PRIVATE_BUILD230_EXPERIMENTAL_BODY_RIG_SHA256 = '656a12b79a334e6d0a4301b666df5098f0ab6ae1387a5195904b978fc5415130' as const;
// Selected user finish is NOT a declaration of complete body rig or Apple release acceptance.
export const LOCKED_BUILD229_FULLBODY_ARMOR_FINISH = Object.freeze({
  ownerSelected: true,
  name: 'black titanium + gold',
  materialVariantName: 'Black titanium + gold (saved no-silver note)',
  variantIndex: 1,
  productionColorIntent: 'black-titanium-gold',
  approvedFaceModelSha256: '4d739795c55711a19cd6c4ccb670053697b3ed8e23c2e3648940dac43433540b',
  scope: 'Build 229 full-body armour finish only; locked prior reference is preserved',
  bodyRigAccepted: false,
  deviceVerified: false,
  appleReleaseApproved: false,
} as const);
export const PRIVATE_BUILD231_BLACK_TITANIUM_RIG_REVIEW_SHA256 = '91bac844779ea58cb45804efd4ffe441f68fab6c2dbbae11e8868f7418b04fbc' as const;
// Build232 owner-approved BLACK/GOLD default PBR; body skin/real-device approval still missing.
export const PRIVATE_BUILD232_BLACK_TITANIUM_RIG_QA_SHA256 = 'ecc3c9660cd3bacef39c5ca28193b2c67a4ec5ff433c77347ce58b741bc456f9' as const;
// This separate chrome/gold candidate is private QA only, not a material-lock override.
export const PRIVATE_BUILD231_CHROME_GOLD_RIG_QA_SHA256 = 'cca5092a8971c7817dab3301b4540c8a9b53844bc1aa0257840bf9db957a077c' as const;
// Build233 in-place foot QA is never a founder-approved runtime, independent of finish selection.
export const PRIVATE_BUILD233_CHROME_FOOT_PLANT_QA_SHA256 = '66e6821f4e776ac7a957e8a566de71731a555cdc006714e1e448d58a85fb80dc' as const;
// Build234 prototype walk/run tracks are not a verified final actor performance.
export const PRIVATE_BUILD234_WALK_RUN_QA_SHA256 = '2ae8eda577a5f60a0c82bb73d04be8280065acba9083b7c4d480e572cb0a58b8' as const;
// Build 236 transition GLB is private and not a physical-iPhone or full-rig acceptance.
export const PRIVATE_BUILD236_TRANSITION_QA_SHA256 = '283a1d5175c59f07f68373feb81ba417f9ea689de21f41ef0abdeb182fa0cec8' as const;

// Exact review-only 3D assets, including the private collar variant, cannot be released.
export const PRIVATE_BUILD241_REVIEW_ONLY_SHA256 = '667f68dc172cd8dde66b25227604929582d2b86e39e50c1eb87a368e94bd59da' as const;
export const PRIVATE_BUILD242_REVIEW_ONLY_SHA256 = '8c2ed15001070453e232809492de8916d2e46313d835d21556e6a8fc80dcb768' as const;
export const PRIVATE_BUILD243_REVIEW_ONLY_SHA256 = '804f4e0f714bcbde63572d8ac83cb11a9a6c2e6ee888117b749a591df163ae78' as const;
export const PRIVATE_BUILD244_REVIEW_ONLY_SHA256 = 'afdf2b3deccc96786faf7cc8357f2d9abed9dd20796bec7b6bd848ff8cc5cfcc' as const;
export const PRIVATE_BUILD247_CHROME_MATCH_REVIEW_ONLY_SHA256 = '41ee34c1fb2baf82082a7f8aa6426242be0a69df636617858c467f87fb8897a4' as const;
export const PRIVATE_BUILD247_TITANIUM_MATCH_REVIEW_ONLY_SHA256 = '22d91cf0f516d95d1f98f1c69826ec8f3219d14daafd8e9e62c9c0b7305d5755' as const;
// Exact Build248 duplicate-ear fixes remain private, not final identity acceptance.
export const PRIVATE_BUILD248_CHROME_EAR_CLEANUP_REVIEW_ONLY_SHA256 = '2a3ef97275db797daa4247297770b3c062051fcc6461adb39c4faa99a8205c8d' as const;
export const PRIVATE_BUILD248_TITANIUM_EAR_CLEANUP_REVIEW_ONLY_SHA256 = '3b3ccefe72bd5f9dc3828fc09f8f080c06d7f9f356e771e108e57e6db9d8d525' as const;
// Build249 is a texture/proportion/collar experiment; no exact-model owner/device proof.
export const PRIVATE_BUILD249_FACE_COLLAR_REVIEW_SHA256 = 'f2465c2a670af1e22d884689253bffc6ade39094313d11be7269f00e26774114' as const;
// Build250 material/neck repair remains private pending owner/device sign-off.
export const PRIVATE_BUILD250_CHROME_NECK_REVIEW_SHA256 = '057099cac71e04d6e1282b23fb52c9d593b8c1a4e055309254ca1f5609a42134' as const;
// B254 winged prefitted review build (owner-locked Build 229 finish on the winged body): private QA only.
export const PRIVATE_B254_WINGED_REVIEW_ONLY_SHA256 = '65e8ec7cc939a36871e8b2186aba778c6bc821c2d09f1497c693b96752a31ed5' as const;
// B255 = B254 + Land airborne-drift fix: private QA only.
export const PRIVATE_B255_WINGED_REVIEW_ONLY_SHA256 = '15a62b7a8cecc4b93c4209e3a409d19ab122dcf4fc556566f05c04cad6e589fa' as const;
// Owner instruction 2026-12-01: the Build 229 black titanium + gold finish is locked on the winged body too.
export const LOCKED_WINGED_BODY_ARMOR_FINISH = Object.freeze({
  ownerSelected: true,
  name: 'black titanium + gold (Build 229 finish on the winged body)',
  materialVariantName: LOCKED_BUILD229_FULLBODY_ARMOR_FINISH.materialVariantName,
  variantIndex: 1,
  wingedBodySourceSha256: '4a06b9a96e0ea6068394b9ccb1a2c74d61c455a94ddd201a935268309d4c961f',
  scope: 'winged body armour, high collar and emblem finish only',
  bodyRigAccepted: false,
  deviceVerified: false,
  appleReleaseApproved: false,
} as const);
export const REJECTED_LEGACY_GUARDIAN_MODEL_SHA256 = Object.freeze([
  'da1848abf56884827abe3315a7ed2108a4301eb62be9bfd5b6d0e058354e8395',
  'e6e81a37cbc142c4d82fe8aff53adce3fb39b18f364aac18b599dccb4a80b8a1',
]) as readonly string[];

export type GuardianArmoredRigEvidence = {
  sourceImageSha256: string;
  identityAssetId: string;
  rigModelSha256: string;
  founderApprovedRig: boolean;
  faceFidelityReviewed: boolean;
  armorFidelityReviewed: boolean;
  frontThreeQuarterProfileReviewed: boolean;
  blendshapeTargets: readonly string[];
  speechSyncDeviceVerified: boolean;
};

/** Only a verified, founder-reviewed rig can replace the static Guardian art.
 * A color-matched generic 3D person or a 2D reference image can NEVER pass.
 */
export function canActivateArmoredGuardian3D(
  evidence: GuardianArmoredRigEvidence | null | undefined,
): boolean {
  if (!evidence) return false;
  return evidence.sourceImageSha256 === LOCKED_ARMORED_GUARDIAN.sourceImageSha256
    && /^[a-f0-9]{64}$/.test(evidence.rigModelSha256)
    && evidence.rigModelSha256 !== REJECTED_BUILD202_GUARDIAN_MODEL_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD208_QA_ONLY_MODEL_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD222_UNAPPROVED_ARTIST_MODEL_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD225_UNAPPROVED_MULTIVIEW_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD227_UNAPPROVED_PROFILE_QA_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD228_OWNER_VISUAL_APPROVED_DEVICE_PENDING_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD229_STATIC_BODY_REVIEW_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD230_EXPERIMENTAL_BODY_RIG_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD231_BLACK_TITANIUM_RIG_REVIEW_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD232_BLACK_TITANIUM_RIG_QA_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD231_CHROME_GOLD_RIG_QA_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD233_CHROME_FOOT_PLANT_QA_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD234_WALK_RUN_QA_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD236_TRANSITION_QA_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD241_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD242_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD243_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD244_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD247_CHROME_MATCH_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD247_TITANIUM_MATCH_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD248_CHROME_EAR_CLEANUP_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD248_TITANIUM_EAR_CLEANUP_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD249_FACE_COLLAR_REVIEW_SHA256
    && evidence.rigModelSha256 !== PRIVATE_BUILD250_CHROME_NECK_REVIEW_SHA256
    && evidence.rigModelSha256 !== PRIVATE_B254_WINGED_REVIEW_ONLY_SHA256
    && evidence.rigModelSha256 !== PRIVATE_B255_WINGED_REVIEW_ONLY_SHA256
    && !REJECTED_LEGACY_GUARDIAN_MODEL_SHA256.includes(evidence.rigModelSha256)
    && evidence.identityAssetId.trim().length > 0
    && evidence.founderApprovedRig === true
    && evidence.faceFidelityReviewed === true
    && evidence.armorFidelityReviewed === true
    && evidence.frontThreeQuarterProfileReviewed === true
    && evidence.speechSyncDeviceVerified === true
    && GUARDIAN_VISEMES.every(v => evidence.blendshapeTargets.includes(v));
}
export function armoredGuardianFacialRig(
  evidence: GuardianArmoredRigEvidence | null | undefined,
): GuardianFacialRig | null {
  if (!canActivateArmoredGuardian3D(evidence)) return null;
  return {
    identityAssetId: evidence!.identityAssetId,
    approvedIdentitySha256: LOCKED_ARMORED_GUARDIAN.sourceImageSha256,
    morphTargetNames: GUARDIAN_VISEMES,
    approved: true,
  };
}
