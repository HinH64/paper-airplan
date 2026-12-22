import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// One self-contained index.html, so a build can be shared for playtesting as a single file.
export default defineConfig({
  plugins: [viteSingleFile()],
})
