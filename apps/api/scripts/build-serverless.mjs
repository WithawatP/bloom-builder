// Builds the Vercel function (api/index.mjs → dist/serverless/index.mjs) after `nest build`.
//
// Why: @nestjs/* v12 (and zod, @vercel/blob, @bloom-builder/shared) are ES modules only. `nest build`
// emits CommonJS, whose `require()` of an ES module works only where Node allows require(esm); the
// Vercel runtime does not (ERR_REQUIRE_ESM). The function therefore runs an ES module build:
//   1. tsc (tsconfig.serverless.json): src/serverless.ts and everything it imports, as ESM syntax,
//      with decorator metadata (esbuild cannot emit it; Nest's DI needs it);
//   2. esbuild: those files into one ES module. Every package stays external (`import` from
//      node_modules at run time), so Nest's optional requires, mongoose and argon2's native binary
//      load exactly as in `node dist/main`, and Vercel traces them from node_modules as before.
// `pnpm dev`, jest and e2e do not use this output.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const esmDir = join(root, 'dist', '.serverless-esm');
const outfile = join(root, 'dist', 'serverless', 'index.mjs');
const requireFromApi = createRequire(join(root, 'package.json'));

function packageNameOf(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/** True when the package ships no ES module entry (no `type: module`, no `import` condition). */
function isCommonJsOnly(name) {
  // Read from disk: `exports` may not list ./package.json. The app imports only its own
  // dependencies, which pnpm links into apps/api/node_modules.
  const manifest = JSON.parse(
    readFileSync(join(root, 'node_modules', name, 'package.json'), 'utf8'),
  );
  return manifest.type !== 'module' && !JSON.stringify(manifest.exports ?? {}).includes('"import"');
}

/** [name, inherited] for every property a named import may ask for: own keys, then the
 * prototype chain's (mongoose's `ConnectionStates` lives on Mongoose.prototype). */
function exportedKeys(value) {
  const keys = new Map();
  const isName = (key) => {
    if (key === 'default' || key === 'constructor' || !/^[A-Za-z_$][\w$]*$/.test(key)) return false;
    try {
      new Function(`var ${key};`);
      return true;
    } catch {
      return false; // a reserved word
    }
  };
  for (const key of Object.keys(value)) if (isName(key)) keys.set(key, false);
  for (
    let proto = Object.getPrototypeOf(value);
    proto && proto !== Object.prototype && proto !== Function.prototype;
    proto = Object.getPrototypeOf(proto)
  ) {
    for (const key of Object.getOwnPropertyNames(proto)) {
      if (isName(key) && !keys.has(key)) keys.set(key, true);
    }
  }
  return keys;
}

/**
 * Node's ESM loader guesses a CommonJS package's named exports by scanning its source, and misses
 * many (`import { Types } from 'mongoose'` → "does not provide an export named"). A default import
 * of CommonJS is always `module.exports`, so each CommonJS-only package is imported once that way
 * and its keys (read here, at build time) are re-exported by name. Same module instance as
 * require() would give; packages with an ESM entry (@nestjs/*, stripe, rxjs…) are imported as is.
 */
const commonJsNamedExports = {
  name: 'commonjs-named-exports',
  setup(b) {
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.kind === 'entry-point') return undefined; // an absolute path (D:\… on Windows)
      if (args.path.startsWith('node:') || args.namespace === 'cjs-interop') {
        return { path: args.path, external: true };
      }
      const name = packageNameOf(args.path);
      if (!isCommonJsOnly(name)) return { path: args.path, external: true };
      return { path: args.path, namespace: 'cjs-interop' };
    });
    b.onLoad({ filter: /.*/, namespace: 'cjs-interop' }, (args) => {
      const spec = JSON.stringify(args.path);
      const lines = [`import cjs from ${spec};`, 'export default cjs;'];
      for (const [key, inherited] of exportedKeys(requireFromApi(args.path))) {
        // An inherited method (mongoose is a Mongoose instance) needs its `this`.
        lines.push(
          inherited
            ? `export const ${key} = typeof cjs.${key} === 'function' ? cjs.${key}.bind(cjs) : cjs.${key};`
            : `export const ${key} = cjs.${key};`,
        );
      }
      return { contents: lines.join('\n'), loader: 'js' };
    });
  },
};

rmSync(esmDir, { recursive: true, force: true });
const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
execFileSync(process.execPath, [tsc, '-p', join(root, 'tsconfig.serverless.json')], {
  cwd: root,
  stdio: 'inherit',
});

await build({
  entryPoints: [join(esmDir, 'serverless.js')],
  outfile,
  bundle: true,
  plugins: [commonJsNamedExports],
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // esbuild renames clashing top-level classes (AppModule → AppModule2); Nest and Mongoose read
  // Class.name (model names: `@InjectModel(User.name)`, `ref: 'User'`), so names must survive.
  keepNames: true,
  // An ES module has no __dirname; src/config/env.ts uses it for the local snapshot folder
  // (`../../storage/snapshots`). dist/serverless/ is as deep as src/config/, so it resolves to the
  // same apps/api/storage/snapshots.
  banner: {
    js: [
      "import { fileURLToPath as __bbFileURLToPath } from 'node:url';",
      "import { dirname as __bbDirname } from 'node:path';",
      'const __filename = __bbFileURLToPath(import.meta.url);',
      'const __dirname = __bbDirname(__filename);',
    ].join('\n'),
  },
  logLevel: 'warning',
});

rmSync(esmDir, { recursive: true, force: true });
console.log(`serverless: ${outfile}`);
