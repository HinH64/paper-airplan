import { defineConfig } from 'vite'
import { viteSingleFile } from 'vite-plugin-singlefile'

// The game builds to one self-contained file, so it can be shared for playtesting on its own.
export default defineConfig({ plugins: [viteSingleFile()] })
