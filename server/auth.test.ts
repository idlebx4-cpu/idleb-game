import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  hashPassword,
  resolveFirebaseAccountRole,
  verifyPassword,
} from './authUtils';

test('resolveFirebaseAccountRole grants admin only when bootstrapped email is verified', () => {
  assert.equal(resolveFirebaseAccountRole(BOOTSTRAP_ADMIN_EMAIL, true, null), 'admin');
  assert.equal(resolveFirebaseAccountRole('IDLEBX4@GMAIL.COM', true, 'customer'), 'admin');
  assert.equal(resolveFirebaseAccountRole(BOOTSTRAP_ADMIN_EMAIL, false, null), 'customer');
  assert.equal(resolveFirebaseAccountRole('other@gmail.com', true, null), 'customer');
  assert.equal(resolveFirebaseAccountRole('other@gmail.com', true, 'admin'), 'admin');
});

test('verifyPassword validates scrypt hashes and rejects firebase-managed placeholders', () => {
  const hash = hashPassword('StrongPass123!');
  assert.equal(verifyPassword('StrongPass123!', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);
  assert.equal(verifyPassword('firebase-managed', 'firebase-managed'), false);
});
