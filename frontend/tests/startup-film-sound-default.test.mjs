import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const components = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../components/staarwardd');
const boundary = readFileSync(path.join(components, 'startup-film.tsx'), 'utf8');
const nativePlayer = readFileSync(path.join(components, 'startup-film-player.tsx'), 'utf8');
const webPlayer = readFileSync(path.join(components, 'startup-film-player.web.tsx'), 'utf8');

test('native startup is sound-on by default, replay uses same state, and mute remains available', () => {
  assert.match(boundary, /WEB_REQUIRES_MUTED_AUTOPLAY = Platform\.OS === "web"/);
  assert.match(boundary, /useState\(WEB_REQUIRES_MUTED_AUTOPLAY\)/);
  assert.match(boundary, /setMuted\(WEB_REQUIRES_MUTED_AUTOPLAY\)/);
  assert.match(boundary, /setMuted\(value => !value\)/);
  assert.match(boundary, /accessibilityLabel=\{muted \? "Unmute startup film"/);
});

test('native player does not force the first frame muted; only approved original film is used', () => {
  assert.match(nativePlayer, /require\("@\/assets\/videos\/guardian-startup\.mp4"\)/);
  assert.match(nativePlayer, /p\.muted = approvedMusicAvailable \|\| muted/);
  assert.doesNotMatch(nativePlayer, /p\.muted = true/);
});

test('browser still has muted autoplay and explicit audible activation', () => {
  assert.match(webPlayer, /muted=\{muted\}/);
  assert.match(webPlayer, /autoPlay=\{playing\}/);
  assert.match(boundary, /Play with sound/);
});

test('native cinematic configures foreground sound before playback without microphone or background audio', () => {
  assert.match(nativePlayer, /import \{ setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus \} from "expo-audio"/);
  assert.match(nativePlayer, /playsInSilentMode: true/);
  assert.match(nativePlayer, /shouldPlayInBackground: false/);
  assert.match(nativePlayer, /allowsRecording: false/);
  assert.match(nativePlayer, /if \(!audioSessionReady\) return/);
  assert.match(nativePlayer, /soundtrack\.muted = gate\.muteMusic/);
  assert.match(nativePlayer, /if \(gate\.playFilm\) player\.play\(\)/);
  assert.match(nativePlayer, /soundtrack\.pause\(\)/);
  assert.match(nativePlayer, /setApprovedMusicFailed\(true\)/);
  assert.match(nativePlayer, /playbackStatusUpdate/);
  assert.match(nativePlayer, /const timeout = setTimeout\(\(\) => setApprovedMusicFailed\(true\), 3500\)/);
  assert.match(nativePlayer, /gate\.playApprovedMusic/);
  assert.match(nativePlayer, /useAudioPlayerStatus\(soundtrack\)/);
  assert.match(nativePlayer, /if \(status\.error\)/);
  assert.match(nativePlayer, /subscription\.remove\(\)/);
  assert.ok(nativePlayer.indexOf("if (!audioSessionReady) return") < nativePlayer.lastIndexOf("player.play()"));
});

 test('web skip and end dismiss the overlay without an animation callback; native fade is retained', () => {
  assert.match(boundary, /setPlaying\(false\);\s*setEntered\(true\);[\s\S]*?if \(Platform.OS === "web"\) \{\s*setVisible\(false\);\s*return;\s*\}[\s\S]*?Animated.timing\(opacity, \{ toValue: 0, duration: reduced \? 0 : 450, useNativeDriver: true \}\).start\(\(\) => setVisible\(false\)\)/);
  assert.match(boundary, /onEnd=\{finish\}/);
  assert.match(boundary, /accessibilityLabel="Skip startup film" onPress=\{finish\}/);
  assert.match(webPlayer, /pointerEvents: "none"/);
  assert.match(boundary, /setInstance\(value => value \+ 1\); setVisible\(true\)/);
});
