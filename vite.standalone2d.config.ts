import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist/standalone-2d',
    emptyOutDir: true,
    sourcemap: false,
    lib: {
      entry: 'src/standalone/standalone2dEntry.ts',
      name: 'PopStandalone2D',
      formats: ['iife'],
      fileName: () => 'runtime2d.js',
    },
    rollupOptions: {
      external: ['phaser'],
      output: {
        globals: {
          phaser: 'Phaser',
        },
        inlineDynamicImports: true,
      },
    },
  },
});
