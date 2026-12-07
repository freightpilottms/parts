// Local Windows storage policy. Published releases retain their normal layout.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

async function main() {
  const root = path.resolve(__dirname, '..');
  const external = 'F:\\DEV-FILESandCACHE';
  if (process.platform !== 'win32' || !fs.existsSync('F:\\') ||
      !root.toLowerCase().startsWith('d:\\') || fs.existsSync(path.join(root, 'RELEASE-MANIFEST.json'))) return;
  const destination = path.join(external, path.basename(root));
  const inventory = (directory, prefix = '') => {
    const result = [];
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const relative = path.join(prefix, entry.name);
      const absolute = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Nested link requires manual review: ${absolute}`);
      if (entry.isDirectory()) result.push(...inventory(absolute, relative));
      else result.push([relative, crypto.createHash('sha256').update(fs.readFileSync(absolute)).digest('hex')]);
    }
    return result.sort((a, b) => a[0].localeCompare(b[0]));
  };
  function redirect(relative) {
    const source = path.resolve(root, relative);
    const target = path.resolve(destination, relative);
    if (!source.startsWith(root + path.sep) || !target.startsWith(destination + path.sep)) throw new Error('Unsafe cache path');
    if (fs.existsSync(source) && fs.lstatSync(source).isSymbolicLink()) {
      if (fs.realpathSync(source).toLowerCase() !== target.toLowerCase()) throw new Error(`Unexpected cache link: ${source}`);
      return;
    }
    fs.mkdirSync(target, { recursive: true });
    if (fs.existsSync(source)) {
      const before = inventory(source);
      fs.cpSync(source, target, { recursive: true });
      const copied = new Map(inventory(target));
      if (before.some(([name, hash]) => copied.get(name) !== hash) || JSON.stringify(before) !== JSON.stringify(inventory(source))) {
        throw new Error(`Cache changed or verification failed; source preserved: ${source}`);
      }
      fs.rmSync(source, { recursive: true });
    }
    fs.mkdirSync(path.dirname(source), { recursive: true });
    fs.symlinkSync(target, source, 'junction');
    console.log(`External cache: ${relative} -> ${target}`);
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  if (process.env.DEV_CACHE_MIGRATE_EXISTING === '1') {
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && /^\.next(?:-|$)/.test(entry.name) && fs.existsSync(path.join(root, entry.name, 'cache'))) {
        redirect(path.join(entry.name, 'cache'));
      }
    }
    for (const relative of ['release', 'output', 'outputs', 'test-results', 'playwright-report', 'coverage']) {
      if (fs.existsSync(path.join(root, relative))) redirect(relative);
    }
  }
  if (pkg.dependencies?.next || pkg.devDependencies?.next) {
    const { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } = require('next/constants');
    const phase = process.env.npm_lifecycle_event?.includes('dev') ? PHASE_DEVELOPMENT_SERVER : PHASE_PRODUCTION_BUILD;
    const config = await require('next/dist/server/config').default(phase, root);
    const dist = path.resolve(root, config.distDir || '.next');
    if (!dist.startsWith(root + path.sep)) throw new Error('Build directory is outside project');
    redirect(path.join(path.relative(root, dist), 'cache'));
  }
  redirect(path.join('node_modules', '.cache'));
  if (pkg.dependencies?.vite || pkg.devDependencies?.vite) redirect(path.join('node_modules', '.vite'));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
