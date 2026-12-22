import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Each page builds to one self-contained file, so it can be shared for playtesting on its own.
// `vite build` makes the game; `vite build --mode fold-lab` adds the folding test page.
export default defineConfig(({ mode }) => ({
  plugins: [viteSingleFile()],
  build: mode === 'fold-lab'
    ? { emptyOutDir: false, rollupOptions: { input: 'fold-lab.html' } }
    : {},
}))
