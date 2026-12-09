import assert from 'node:assert/strict';
import test from 'node:test';
import {
  compareSemver,
  hasVersionChanged,
  isValidVersionManifest,
  type VersionManifest,
} from '../src/lib/versioning.ts';

test('compareSemver orders versions properly across major, minor, patch', () => {
  assert.equal(compareSemver('0.1.1', '0.1.0'), 1);
  assert.equal(compareSemver('0.2.0', '0.1.9'), 1);
  assert.equal(compareSemver('1.0.0', '0.9.9'), 1);
  assert.equal(compareSemver('v0.1.0', '0.1.0'), 0);
  assert.equal(compareSemver('0.1.0', '0.1.2'), -1);
});

test('isValidVersionManifest accepts complete payloads and rejects malformed ones', () => {
  assert.equal(
    isValidVersionManifest({
      version: '0.1.0',
      commit: 'e2161f8',
      buildId: '0.1.0+e2161f8',
      builtAt: '2026-12-09T12:30:00Z',
    }),
    true,
  );
  assert.equal(isValidVersionManifest(null), false);
  assert.equal(isValidVersionManifest({ version: '0.1.0' }), false);
});

test('hasVersionChanged detects newer SemVer or commit updates while preventing downgrades', () => {
  const current: VersionManifest = {
    version: '0.2.0',
    commit: 'aaa1111',
    buildId: '0.2.0+aaa1111',
    builtAt: '2026-12-09T12:00:00Z',
  };

  assert.equal(hasVersionChanged(current, current), false);
  assert.equal(
    hasVersionChanged({ ...current, commit: 'bbb2222', buildId: '0.2.0+bbb2222' }, current),
    true,
  );
  assert.equal(
    hasVersionChanged({ ...current, version: '0.2.1', buildId: '0.2.1+ccc3333' }, current),
    true,
  );
  assert.equal(
    hasVersionChanged({ ...current, version: '0.1.9', buildId: '0.1.9+9999999' }, current),
    false,
  );
});
