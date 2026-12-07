import type { Build127SceneAssets, Build127WorldVariant } from './build127-assets.types';

/** Public, web and ordinary builds never contain the private Build 127 binary package. */
export async function loadBuild127SceneAssets(
  _world: string,
  _variant: Build127WorldVariant,
  _readOnly: boolean,
  _nativeSignedWork = false,
): Promise<Build127SceneAssets | null> {
  return null;
}
