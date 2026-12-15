import { defineConfig } from 'vite';

// `base: './'` keeps the build portable for GitHub Pages project sites, where
// the app lives under /<repository>/ rather than at the domain root.  The
// story itself uses hash routing, so no server-side rewrite rules are needed.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
  },
});
