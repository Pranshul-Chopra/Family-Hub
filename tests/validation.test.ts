import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatInviteCode,
  INVITE_CODE_REGEX,
  normalizeInviteCode,
  safeHttpsUrl,
  validateFamilyName,
  validateInviteCodeInput,
} from '../src/lib/validation.ts';

test('normalizeInviteCode extracts code from full URL, query string, or dashed input', () => {
  assert.equal(normalizeInviteCode('https://family-hub.web.app/?invite=7k9m2p4x'), '7K9M2P4X');
  assert.equal(normalizeInviteCode('?invite=7k9m-2p4x'), '7K9M2P4X');
  assert.equal(normalizeInviteCode('  7k9m-2p4x  '), '7K9M2P4X');
});

test('formatInviteCode formats 8-char codes with a middle hyphen', () => {
  assert.equal(formatInviteCode('7k9m2p4x'), '7K9M-2P4X');
  assert.equal(formatInviteCode('ABCD'), 'ABCD');
});

test('validateInviteCodeInput rejects ambiguous characters (0, 1, I, O) and wrong lengths', () => {
  assert.equal(validateInviteCodeInput('7K9M-2P4X'), null);
  assert.ok(INVITE_CODE_REGEX.test('7K9M2P4X'));
  assert.notEqual(validateInviteCodeInput(''), null);
  assert.notEqual(validateInviteCodeInput('7K9M2P4O'), null);
  assert.notEqual(validateInviteCodeInput('7K9M2P40'), null);
  assert.notEqual(validateInviteCodeInput('7K9M2P41'), null);
  assert.notEqual(validateInviteCodeInput('7K9M2P4I'), null);
  assert.notEqual(validateInviteCodeInput('SHORT'), null);
});

test('validateFamilyName enforces non-empty and 60-character limit', () => {
  assert.equal(validateFamilyName('Chopra Family'), null);
  assert.notEqual(validateFamilyName('   '), null);
  assert.notEqual(validateFamilyName('A'.repeat(61)), null);
});

test('safeHttpsUrl allows clean https URLs and rejects unsafe schemes or whitespace', () => {
  assert.equal(
    safeHttpsUrl('https://lh3.googleusercontent.com/a/avatar'),
    'https://lh3.googleusercontent.com/a/avatar',
  );
  assert.equal(safeHttpsUrl('http://example.com/a.png'), null);
  assert.equal(safeHttpsUrl('javascript:alert(1)'), null);
  assert.equal(safeHttpsUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(safeHttpsUrl('https://example.com/a b.png'), null);
  assert.equal(safeHttpsUrl(null), null);
});
