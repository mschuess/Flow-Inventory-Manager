import { access, readFile } from 'node:fs/promises';

const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
const absoluteAsset = /(?:src|href)=["']\/(?!\/)/;

if (absoluteAsset.test(html)) {
  throw new Error('ToolBox-incompatible build: dist/index.html contains an absolute asset path.');
}

if (!html.includes('src="./assets/app.js"')) {
  throw new Error('ToolBox-incompatible build: expected the relative JavaScript asset path.');
}

const rootPosition = html.indexOf('<div id="root"></div>');
const scriptPosition = html.indexOf('<script src="./assets/app.js"></script>');

if (rootPosition < 0 || scriptPosition < rootPosition) {
  throw new Error(
    'ToolBox-incompatible build: the application script must load after the React root element.',
  );
}

const manifest = JSON.parse(
  await readFile(new URL('../dist/package.json', import.meta.url), 'utf8'),
);

await access(new URL(`../dist/${manifest.main}`, import.meta.url));
await access(new URL(`../dist/${manifest.icon}`, import.meta.url));
await access(new URL('../dist/assets/app.js', import.meta.url));

console.log('Verified ToolBox-compatible assets, manifest paths, and script order.');
