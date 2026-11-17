import { build } from 'esbuild';
await build({ entryPoints: ['src/app.mjs'], bundle: true, minify: true, format: 'esm', target: ['es2022'], outfile: 'app.js', legalComments: 'eof' });
await build({ entryPoints: ['zuhause/src/hub-backup.mjs'], bundle: true, minify: true, format: 'esm', target: ['es2022'], outfile: 'zuhause/hub-backup.js', legalComments: 'eof' });

await build({ entryPoints: ['zuhause/src/logout-client.mjs'], bundle: true, minify: true, format: 'esm', target: ['es2022'], outfile: 'zuhause/logout-client.js', legalComments: 'eof' });
await build({ entryPoints: ['zuhause/src/session-actions.mjs'], bundle: true, minify: true, format: 'iife', target: ['es2022'], outfile: 'zuhause/session-actions.js', legalComments: 'eof' });
