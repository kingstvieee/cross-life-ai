/** Fit authored portal content into phone view without moving the room camera.
 * x/y/z are already in camera coordinates, where visible geometry has z < 0. */
export function roomViewFov(points, aspect, base = 48, padding = .86, max = 80) {
  if (!Number.isFinite(aspect) || aspect <= 0) return base;
  let tangent = Math.tan(base*Math.PI/360);
  for (const [x,y,z] of points) {
    if (![x,y,z].every(Number.isFinite) || z>=-.05) continue;
    tangent=Math.max(tangent,Math.abs(y/(z*padding)),Math.abs(x/(z*aspect*padding)));
  }
  return Math.min(max,Math.atan(tangent)*360/Math.PI);
}
