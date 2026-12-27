import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const text = path => readFile(path, 'utf8');
const [html, css, font, bundle, threeLicense, jerseyLicense, menuCss, icon] = await Promise.all([
  text('src/layout.html'), text('src/style.css'),
  readFile('node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2', 'base64'),
  build({entryPoints: ['src/app.js'], bundle: true, write: false, minify: true,
    target: 'es2020', format: 'iife', legalComments: 'inline'}),
  text('node_modules/three/LICENSE'), text('node_modules/@fontsource/jersey-10/LICENSE'),
  text('src/menus.css'), readFile('desktop/assets/64.png','base64')
]);
const page = html.replace('/*CSS*/', () => css.replace('FONTDATA',font)+'\n'+menuCss)
  .replaceAll('ICONDATA',icon)
  .replace('/*GAME*/', () => bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script'))
  .replace('LICENSES', () => `${threeLicense}\n${jerseyLicense}`);
await writeFile('index.html', page);
console.log(`Skyvale • offline game built (${Math.round(page.length/1024)} KB)`);
