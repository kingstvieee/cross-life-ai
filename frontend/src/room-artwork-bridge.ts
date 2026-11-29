export const MAX_ROOM_ARTWORK_B64 = 7_100_000;

/** The only accepted payload is a local bundled PNG or JPEG. No URL is serialized. */
export function addLockedRoomArtwork(html: string, art: { mime: string; base64: string }) {
  if ((art.mime !== 'image/jpeg' && art.mime !== 'image/png') ||
      !art.base64 || art.base64.length > MAX_ROOM_ARTWORK_B64 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(art.base64)) throw Error('Invalid bundled room artwork');
  const data = 'data:' + art.mime + ';base64,' + art.base64;
  const tag = '<script>window.STAAR_LOCKED_ROOM_ARTWORK=' + JSON.stringify(data) + ';</script>';
  if (!html.includes('</head>')) throw Error('Missing room document head');
  return html.replace('</head>', tag + '</head>');
}
