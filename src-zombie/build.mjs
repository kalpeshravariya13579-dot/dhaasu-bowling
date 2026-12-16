import { build } from 'esbuild';
await build({
  entryPoints: ['game.js'], bundle: true, minify: true, format: 'iife',
  target: ['chrome80', 'safari14'], outfile: '../zombie/zombie.js', legalComments: 'none',
  nodePaths: ['/home/claude/bowling3d/node_modules'],
  banner: { js: '/* Dhaasu Zombie Attack - three.js r162 (MIT), qrcode-generator (MIT) */' }, logLevel: 'warning',
});
console.log('built');
