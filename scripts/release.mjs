import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const VALID_BUMPS = new Set(['patch', 'minor', 'major']);
const args = process.argv.slice(2);
const bump = args.find((arg) => VALID_BUMPS.has(arg));
const dryRun = args.includes('--dry-run');
const allowDirty = args.includes('--allow-dirty');

if (!bump) {
  console.error('Usage: node scripts/release.mjs <patch|minor|major> [--dry-run] [--allow-dirty]');
  process.exit(1);
}

function run(cmd, cmdArgs, options = {}) {
  const executable = process.platform === 'win32' && cmd === 'npm' ? 'npm.cmd' : cmd;
  const output = execFileSync(executable, cmdArgs, {
    encoding: 'utf8',
    shell: executable.endsWith('.cmd'),
    ...options,
  });
  return typeof output === 'string' ? output.trim() : '';
}

const dirty = run('git', ['status', '--porcelain']);
if (dirty && !allowDirty && !dryRun) {
  console.error('Working tree has uncommitted changes. Commit or stash them before releasing.');
  process.exit(1);
}

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const [major, minor, patch] = pkg.version.split('.').map(Number);
let nextVersion = pkg.version;
if (bump === 'patch') nextVersion = `${major}.${minor}.${patch + 1}`;
if (bump === 'minor') nextVersion = `${major}.${minor + 1}.0`;
if (bump === 'major') nextVersion = `${major + 1}.0.0`;

let lastTag = '';
try {
  lastTag = run('git', ['describe', '--tags', '--abbrev=0'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
} catch {
  lastTag = '';
}

const logRange = lastTag ? `${lastTag}..HEAD` : 'HEAD';
let commits = '';
try {
  commits = run('git', ['log', logRange, '--pretty=format:- %s'], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
} catch {
  commits = '';
}

const today = new Date().toISOString().slice(0, 10);
const section = [
  `## [v${nextVersion}] - ${today}`,
  '',
  commits || '- Maintenance release',
  '',
].join('\n');

if (dryRun) {
  console.log(`[dry-run] Would bump ${pkg.version} -> v${nextVersion}`);
  console.log(section);
  process.exit(0);
}

run('npm', ['version', nextVersion, '--no-git-tag-version'], { stdio: 'inherit' });

const header = '# Changelog\n\nAll notable updates to Family Hub are tracked here.\n\n';
const existing = existsSync('CHANGELOG.md') ? readFileSync('CHANGELOG.md', 'utf8') : header;
const bodyStart = existing.indexOf('\n## ');
const updatedChangelog =
  bodyStart >= 0
    ? `${existing.slice(0, bodyStart + 1)}${section}\n${existing.slice(bodyStart + 1)}`
    : `${existing.trimEnd()}\n\n${section}`;
writeFileSync('CHANGELOG.md', updatedChangelog, 'utf8');

run('npm', ['run', 'typecheck'], { stdio: 'inherit' });
run('npm', ['test'], { stdio: 'inherit' });
run('npm', ['run', 'build'], { stdio: 'inherit' });

run('git', ['add', 'package.json', 'package-lock.json', 'CHANGELOG.md'], { stdio: 'inherit' });
run('git', ['commit', '-m', `chore(release): v${nextVersion}`], { stdio: 'inherit' });
run('git', ['tag', '-a', `v${nextVersion}`, '-m', `Release v${nextVersion}`], { stdio: 'inherit' });

console.log(`\nRelease v${nextVersion} created!`);
console.log('Push to trigger CI/CD auto-deploy:');
console.log('  git push origin main --follow-tags');
