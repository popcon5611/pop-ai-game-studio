import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist/standalone-3d',
    emptyOutDir: true,
    sourcemap: false,
    lib: {
      entry: 'src/standalone/standalone3dEntry.ts',
      name: 'PopStandalone3D',
      formats: ['iife'],
      fileName: () => 'runtime3d.js',
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
      },
    },
  },
});
