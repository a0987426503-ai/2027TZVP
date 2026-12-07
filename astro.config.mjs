import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import { resolveRootOrigin } from './src/lib/domain-hub.ts';

export default defineConfig({
  site: resolveRootOrigin(),
  output: 'static',
  trailingSlash: 'always',
  vite: {
    plugins: [tailwindcss()],
  },
});
