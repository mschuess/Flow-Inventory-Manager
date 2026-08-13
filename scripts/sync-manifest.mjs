import { mkdir, readFile, writeFile } from 'node:fs/promises';

const rootManifestUrl = new URL('../package.json', import.meta.url);
const publicManifestUrl = new URL('../public/package.json', import.meta.url);
const rootManifest = JSON.parse(await readFile(rootManifestUrl, 'utf8'));

const toolManifest = {
  name: rootManifest.name,
  version: rootManifest.version,
  displayName: rootManifest.displayName,
  description: rootManifest.description,
  main: rootManifest.main,
  icon: rootManifest.icon,
  license: rootManifest.license,
  contributors: rootManifest.contributors,
  configurations: rootManifest.configurations,
  features: rootManifest.features,
};

await mkdir(new URL('../public/', import.meta.url), { recursive: true });
await writeFile(publicManifestUrl, `${JSON.stringify(toolManifest, null, 2)}\n`, 'utf8');

console.log('Synchronized public/package.json from the root package manifest.');
