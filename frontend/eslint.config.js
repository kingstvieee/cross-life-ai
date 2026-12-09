// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const globals = require('globals');

// B265: React Compiler is not enabled for this app (no experiments.reactCompiler in app.json). These rules check
// whether the compiler could optimise a component; they do not report runtime defects in uncompiled code, and most
// hits are the React Native `useRef(new Animated.Value()).current` and ref-as-prop patterns. They stay visible as
// warnings so they are tracked, and must be cleared before the compiler is turned on.
const reactCompilerReadiness = {
  'react-hooks/refs': 'warn',
  'react-hooks/set-state-in-effect': 'warn',
  'react-hooks/immutability': 'warn',
  'react-hooks/purity': 'warn',
  'react-hooks/preserve-manual-memoization': 'warn',
};

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'generated/*', 'scripts/cmd-guard/vendor/*'],
  },
  { rules: reactCompilerReadiness },
  {
    // Node test files and build scripts run under Node, not in the app
    files: ['tests/**/*.mjs', 'scripts/**/*.{js,mjs,cjs}', 'scene-src/*.mjs'],
    languageOptions: { globals: { ...globals.node } },
  },
]);
