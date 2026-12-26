// Release build: one self-contained HTML file that opens from file:// with no server.
// It bundles src/view.js and its imports, and puts the script and src/styles.css into index.html.
//
// Usage: node scripts/build.js  ->  dist/skill-designer.html

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

const { version } = JSON.parse(await read('package.json'));

const bundle = await build({
  entryPoints: [new URL('src/view.js', root).pathname],
  bundle: true,
  format: 'iife',
  target: 'es2022',
  minify: true,
  write: false,
});
// "</script" in the code would end the inline script too early.
const script = bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = await read('src/styles.css');

let html = await read('index.html');
const replace = (pattern, value, label) => {
  if (!pattern.test(html)) throw new Error(`index.html: cannot find the ${label}.`);
  html = html.replace(pattern, () => value);
};
replace(/<link rel="stylesheet" href="\.\/src\/styles\.css">/, `<style>\n${css}</style>`, 'stylesheet link');
replace(/<script type="module" src="\.\/src\/view\.js"><\/script>/, '', 'script tag');
// The script reads elements of the page, so it runs at the end of the body.
replace(/<\/body>/, `<script>\n${script}</script>\n</body>`, 'end of the body');
replace(/<meta charset="utf-8">/, `<meta charset="utf-8">\n    <meta name="version" content="${version}">`, 'charset meta tag');

await mkdir(new URL('dist/', root), { recursive: true });
const out = new URL('dist/skill-designer.html', root);
await writeFile(out, html);
console.log(`Built ${out.pathname} (version ${version}, ${Math.round(html.length / 1024)} KB)`);
