import { build } from 'esbuild';
await build({
  entryPoints: ['engine.js'], bundle: true, minify: true, format: 'iife',
  target: ['chrome61', 'safari12'], outfile: '../assets3d/dhaasu3d.js', legalComments: 'none',
  banner: { js: '/* Dhaasu Bowling 3D - three.js r162 (MIT) + Rapier (Apache-2.0) */' },
  define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'warning',
});
console.log('built');
