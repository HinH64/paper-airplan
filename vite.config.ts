import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// Each page builds to one self-contained file, so it can be shared for playtesting on its own.
// `vite build` makes the game; `vite build --mode fold` adds the folding page.
export default defineConfig(({ mode }) => ({
  plugins: [viteSingleFile()],
  build: mode === 'fold'
    ? { emptyOutDir: false, rollupOptions: { input: 'fold.html' } }
    : {},
}))
