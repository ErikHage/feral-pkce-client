import { defineConfig } from 'tsup';

// ESM only: the package runs in browser apps, which bundle ESM
export default defineConfig({
  entry: ['src/index.ts'],
  tsconfig: 'tsconfig.build.json',
  outDir: 'dist',
  format: ['esm'],
  target: 'es2022',
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
});
