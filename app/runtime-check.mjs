import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  ['romdevtools', '0.87.1'],
  ['romdev-core-vice', '0.10.0']
];

const result = {
  node: process.version,
  nodeMajor: Number.parseInt(process.versions.node.split('.')[0], 10),
  packages: {},
  imports: {},
  coreInitialization: null,
  ok: true
};

if (result.nodeMajor < 24) {
  result.ok = false;
  result.nodeError = 'Node 24 oder neuer ist erforderlich.';
}

for (const [name, expected] of required) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8'));
    result.packages[name] = { expected, actual: data.version, ok: data.version === expected };
    if (data.version !== expected) result.ok = false;
  } catch (error) {
    result.packages[name] = { expected, actual: null, ok: false, error: String(error) };
    result.ok = false;
  }
}

let LibretroHost;
let core;

try {
  const module = await import(
    pathToFileURL(path.join(root, 'node_modules', 'romdevtools', 'src', 'host', 'index.js')).href
  );
  LibretroHost = module.LibretroHost;
  result.imports.LibretroHost = typeof LibretroHost === 'function';
  if (!result.imports.LibretroHost) result.ok = false;
} catch (error) {
  result.imports.LibretroHost = false;
  result.imports.LibretroHostError = String(error);
  result.ok = false;
}

try {
  const module = await import(
    pathToFileURL(path.join(root, 'node_modules', 'romdev-core-vice', 'index.js')).href
  );
  core = module.core;
  result.imports.core = Boolean(core?.jsPath && core?.wasmPath);
  result.imports.coreJsPath = core?.jsPath ?? null;
  result.imports.coreWasmPath = core?.wasmPath ?? null;
  result.imports.coreJsExists = Boolean(core?.jsPath && fs.existsSync(core.jsPath));
  result.imports.coreWasmExists = Boolean(core?.wasmPath && fs.existsSync(core.wasmPath));
  if (!result.imports.core || !result.imports.coreJsExists || !result.imports.coreWasmExists) result.ok = false;
} catch (error) {
  result.imports.core = false;
  result.imports.coreError = String(error);
  result.ok = false;
}

if (result.ok) {
  try {
    const host = new LibretroHost({ log: () => {} });
    await host.loadCore(core.jsPath, core.wasmPath, { platform: 'c64' });
    result.coreInitialization = {
      ok: true,
      status: typeof host.getStatus === 'function' ? host.getStatus() : null
    };
  } catch (error) {
    result.coreInitialization = { ok: false, error: String(error) };
    result.ok = false;
  }
}

console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 1);
