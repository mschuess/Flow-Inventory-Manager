import { access, readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const failures = [];

const fail = (message) => failures.push(message);
const placeholderPattern =
  /todo|your[-_ ]?(?:scope|name|org|username)|replace[_ -]?with|example\.com/i;

for (const file of [
  'README.md',
  'LICENSE',
  'CHANGELOG.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'CODE_OF_CONDUCT.md',
  'SUPPORT.md',
]) {
  try {
    await access(new URL(file, root));
  } catch {
    fail(`Missing community file: ${file}`);
  }
}

for (const [label, value] of [
  ['name', manifest.name],
  ['contributor name', manifest.contributors?.[0]?.name],
  ['contributor URL', manifest.contributors?.[0]?.url],
  ['repository URL', manifest.configurations?.repository],
  ['README URL', manifest.configurations?.readmeUrl],
]) {
  if (typeof value !== 'string' || !value.trim()) {
    fail(`Missing ${label}.`);
  } else if (placeholderPattern.test(value)) {
    fail(`Replace the placeholder ${label}: ${value}`);
  }
}

if (!/^@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*$/.test(manifest.name ?? '')) {
  fail('Package name must be a lowercase scoped npm name such as @scope/tool-name.');
}

for (const [label, value] of [
  ['repository URL', manifest.configurations?.repository],
  ['website URL', manifest.configurations?.website],
  ['README URL', manifest.configurations?.readmeUrl],
]) {
  if (typeof value !== 'string' || !value.startsWith('https://')) {
    fail(`${label} must use HTTPS.`);
  }
}

if (manifest.publishConfig?.access !== 'public') {
  fail('publishConfig.access must be "public" for a scoped ToolBox package.');
}

try {
  const icon = await readFile(new URL(`public/${manifest.icon}`, root), 'utf8');
  if (!/currentColor/.test(icon)) {
    fail('The SVG icon must use currentColor for light and dark themes.');
  }
} catch {
  fail(`Icon is missing from public/${manifest.icon}.`);
}

for (const message of failures) {
  console.error(`ERROR: ${message}`);
}

if (failures.length > 0) {
  console.error(`\nCommunity readiness failed with ${failures.length} blocking item(s).`);
  process.exitCode = 1;
} else {
  console.log('Community manifest and repository checks passed.');
}
