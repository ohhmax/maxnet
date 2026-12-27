// MAXNET Router OS — Frontend Integrity & Architecture Verifier
// Copyright (c) 2026 Mahendra Mali - Max. All Rights Reserved.
// Proprietary and confidential. Unauthorized copying or redistribution prohibited.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const frontendRoot = path.join(repoRoot, 'frontend');
const srcRoot = path.join(frontendRoot, 'src');
const templatesDir = path.join(srcRoot, 'templates');
const coreDir = path.join(srcRoot, 'core');
const appDir = path.join(srcRoot, 'app');
const featuresDir = path.join(srcRoot, 'features');
const mainTsPath = path.join(srcRoot, 'main.ts');
const wwwDir = path.join(repoRoot, 'files', 'www');

const JS_BUILTINS = new Set([
  'if', 'for', 'while', 'switch', 'return', 'typeof', 'void', 'delete', 'new',
  'try', 'catch', 'finally', 'throw', 'await', 'async', 'function',
  'alert', 'confirm', 'prompt', 'parseInt', 'parseFloat', 'Number', 'String',
  'Boolean', 'Object', 'Array', 'JSON', 'Math', 'Date', 'RegExp', 'Error',
  'Promise', 'Set', 'Map', 'URL', 'URLSearchParams', 'encodeURIComponent',
  'decodeURIComponent', 'encodeURI', 'decodeURI', 'setTimeout', 'clearTimeout',
  'setInterval', 'clearInterval', 'requestAnimationFrame', 'fetch', 'console',
  'document', 'window', 'history', 'location', 'navigator', 'localStorage',
  'sessionStorage', 'event', 'this', 'true', 'false', 'null', 'undefined',
]);

function walkFiles(dir, predicate) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, predicate));
    else if (entry.isFile() && predicate(full, entry.name)) out.push(full);
  }
  return out;
}

function stripHtmlCommentsAndScripts(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
}

function checkDuplicateTemplateIds(errors) {
  const htmlFiles = walkFiles(templatesDir, (_f, name) => /\.html$/i.test(name));
  const seen = new Map();
  let totalIds = 0;

  for (const file of htmlFiles) {
    const rel = path.relative(repoRoot, file);
    const cleaned = stripHtmlCommentsAndScripts(fs.readFileSync(file, 'utf8'));
    const re = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/gi;
    let m;
    while ((m = re.exec(cleaned)) !== null) {
      const id = (m[1] ?? m[2] ?? '').trim();
      if (!id || id.includes('${')) continue;
      totalIds++;
      const line = cleaned.slice(0, m.index).split('\n').length;
      const loc = `${rel}:${line}`;
      if (seen.has(id)) {
        errors.push(`Duplicate template id="${id}": ${seen.get(id)} and ${loc}`);
      } else {
        seen.set(id, loc);
      }
    }
  }
  return { fileCount: htmlFiles.length, totalIds };
}

function collectSourceScripts() {
  return [
    ...walkFiles(appDir, (_f, name) => /\.(js|ts)$/i.test(name)),
    ...walkFiles(coreDir, (_f, name) => /\.(js|ts)$/i.test(name)),
    ...walkFiles(featuresDir, (_f, name) => /\.(js|ts)$/i.test(name)),
    ...(fs.existsSync(mainTsPath) ? [mainTsPath] : []),
  ];
}

function collectWindowExports() {
  const exported = new Set();
  for (const file of collectSourceScripts()) {
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/\bwindow\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g)) {
      exported.add(m[1]);
    }
    for (const m of src.matchAll(/Object\.assign\(\s*window\s*,\s*\{/g)) {
      const start = m.index + m[0].length;
      const end = src.indexOf('});', start);
      if (end === -1) continue;
      const block = src.slice(start, end);
      for (const line of block.split('\n')) {
        const cleaned = line.replace(/\/\/.*$/, '').trim();
        const km = cleaned.match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:,|:|$)/);
        if (km) exported.add(km[1]);
      }
    }
  }
  return exported;
}

function extractInlineHandlerCalls(handlerExpr) {
  const calls = [];
  const sanitized = handlerExpr
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/"(?:\\.|[^"\\])*"/g, '""');

  const re = /(^|[^A-Za-z0-9_$.])([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g;
  let m;
  while ((m = re.exec(sanitized)) !== null) {
    const fn = m[2];
    if (JS_BUILTINS.has(fn)) continue;
    calls.push(fn);
  }
  return calls;
}

function checkInlineTemplateHandlers(errors, warnings) {
  const htmlFiles = walkFiles(templatesDir, (_f, name) => /\.html$/i.test(name));
  if (htmlFiles.length === 0) {
    errors.push(`No HTML template files found in ${templatesDir}`);
    return { handlerCount: 0, uniqueFns: 0, exportCount: 0 };
  }

  const exported = collectWindowExports();
  const calledMap = new Map();
  let handlerCount = 0;

  for (const file of htmlFiles) {
    const rel = path.relative(repoRoot, file);
    const cleaned = stripHtmlCommentsAndScripts(fs.readFileSync(file, 'utf8'));
    const attrRe = /\b(on[a-z]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    let m;
    while ((m = attrRe.exec(cleaned)) !== null) {
      handlerCount++;
      const expr = m[2] ?? m[3] ?? '';
      const line = cleaned.slice(0, m.index).split('\n').length;
      for (const fn of extractInlineHandlerCalls(expr)) {
        if (!calledMap.has(fn)) calledMap.set(fn, []);
        calledMap.get(fn).push(`${rel}:${line}`);
      }
    }
  }

  for (const [fn, locs] of [...calledMap.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (!exported.has(fn)) {
      errors.push(`Inline handler "${fn}()" (${locs.slice(0, 3).join(', ')}) is not exported on window`);
    }
  }
  if (exported.size === 0) warnings.push('No window exports discovered.');
  return { handlerCount, uniqueFns: calledMap.size, exportCount: exported.size };
}

function checkDuplicateObjectAssignKeys(errors) {
  let blockCount = 0;
  let keyCount = 0;
  for (const file of collectSourceScripts()) {
    const rel = path.relative(repoRoot, file);
    const src = fs.readFileSync(file, 'utf8');
    for (const m of src.matchAll(/Object\.assign\(\s*window\s*,\s*\{/g)) {
      blockCount++;
      const start = m.index + m[0].length;
      const end = src.indexOf('});', start);
      if (end === -1) {
        errors.push(`Unterminated Object.assign(window, { ... }) block in ${rel}`);
        continue;
      }
      const baseLine = src.slice(0, start).split('\n').length;
      const lines = src.slice(start, end).split('\n');
      const seen = new Map();
      lines.forEach((rawLine, idx) => {
        const cleaned = rawLine.replace(/\/\/.*$/, '').trim();
        const km = cleaned.match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:,|:|$)/);
        if (!km) return;
        const key = km[1];
        const lineNo = baseLine + idx;
        if (seen.has(key)) {
          errors.push(`Duplicate Object.assign(window) key "${key}" in ${rel} (lines ${seen.get(key)} and ${lineNo})`);
        } else {
          seen.set(key, lineNo);
          keyCount++;
        }
      });
    }
  }
  return { blockCount, keyCount };
}

function checkNoSourceMaps(errors) {
  const mapFiles = walkFiles(wwwDir, (_f, name) => name.toLowerCase().endsWith('.map'));
  for (const file of mapFiles) {
    errors.push(`Forbidden source map found in files/www: ${path.relative(repoRoot, file)}`);
  }
  return mapFiles.length;
}

const errors = [];
const warnings = [];

const tplStats = checkDuplicateTemplateIds(errors);
const handlerStats = checkInlineTemplateHandlers(errors, warnings);
const assignStats = checkDuplicateObjectAssignKeys(errors);
const mapCount = checkNoSourceMaps(errors);

for (const w of warnings) console.warn(`[WARN] ${w}`);

if (errors.length > 0) {
  console.error(`[FAIL] Frontend verification found ${errors.length} issue(s):`);
  for (const err of errors) console.error(`  - ${err}`);
  process.exit(1);
}

console.log('[OK] Frontend verification passed:');
console.log(`  - Template IDs: ${tplStats.totalIds} unique across ${tplStats.fileCount} file(s) (0 duplicates)`);
console.log(`  - Inline handlers: ${handlerStats.uniqueFns} unique fn(s) in ${handlerStats.handlerCount} attr(s) all exported (${handlerStats.exportCount} window exports)`);
console.log(`  - Object.assign(window): ${assignStats.keyCount} unique key(s) across ${assignStats.blockCount} block(s) (0 duplicates)`);
console.log(`  - Source maps in files/www: ${mapCount}`);
