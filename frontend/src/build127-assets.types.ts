export type Build127WorldVariant = 'realm' | 'singles';

export type Build127BinaryAsset = {
  schema: string;
  key: string;
  modelSha256: string;
  byteLength: number;
  glbBase64: string;
  internalQaOnly: true;
  productionApproved: false;
  physicalIphoneCertified?: false;
  build127Review: true;
  sourceImageSha256?: string;
  prefittedFace?: true;
  rigModelSha256?: string;
};

export type Build127SceneAssets = {
  worldAsset: Build127BinaryAsset | null;
  guardianAsset: Build127BinaryAsset | null;
  guardianReadFailed?: boolean;
};
