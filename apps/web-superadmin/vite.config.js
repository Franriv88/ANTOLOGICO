import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import versionPlugin from '../../scripts/vite-version-plugin.mjs';

export default defineConfig({
  plugins: [react(), versionPlugin()],
  server: {
    port: 5174,
  },
});
