import test from 'node:test';
import assert from 'node:assert/strict';
import { buildUserCreatePayload } from './firebasePayload';

test('buildUserCreatePayload blocks client privilege/balance escalation and bounds arrays/strings', () => {
  const customerPayload = buildUserCreatePayload({
    uid: 'user_123',
    fullName: 'A'.repeat(200),
    email: 'USER@GMAIL.COM',
    phone: '+963 900 000 000',
    role: 'admin',
    walletBalance: 9999,
    provider: 'google.com',
    favoriteProductIds: Array.from({ length: 150 }, (_, i) => i + 1).concat([-5, 0, 1]),
  });

  assert.equal(customerPayload.role, 'customer');
  assert.equal(customerPayload.walletBalance, 0);
  assert.equal(customerPayload.email, 'user@gmail.com');
  assert.equal(customerPayload.fullName.length, 120);
  assert.equal(customerPayload.favoriteProductIds.length, 100);
  assert.equal(customerPayload.favoriteProductIds[0], 1);

  const ownerPayload = buildUserCreatePayload({
    uid: 'owner_1',
    fullName: 'Store Owner',
    email: 'idlebx4@gmail.com',
    phone: '',
    role: 'admin',
    walletBalance: 50,
    provider: 'google.com',
    favoriteProductIds: [3, 5],
  });
  assert.equal(ownerPayload.role, 'admin');
  assert.equal(ownerPayload.walletBalance, 50);
});
