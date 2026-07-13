import { defineConfig } from 'tsup';

export default defineConfig([
  // Library: ESM + CJS + types, no Node built-ins imported anywhere inside.
  {
    entry: ['src/index.ts'],
    format: ['esm', 'cjs'],
    dts: true,
    clean: true,
    sourcemap: true,
    minify: false,
    target: 'es2021',
  },
  // CLI: ESM-only bin with a shebang; shares sources via bundling.
  {
    entry: ['src/cli.ts'],
    format: ['esm'],
    dts: false,
    clean: false,
    sourcemap: true,
    minify: false,
    target: 'es2021',
    banner: { js: '#!/usr/bin/env node' },
  },
]);
