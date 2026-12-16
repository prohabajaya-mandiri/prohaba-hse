import assert from 'node:assert/strict';
import test from 'node:test';
import { randomPassword, sitePassword } from '../src/lib/initial-password.js';

test('kata sandi awal HSE site: nama site + 4 angka yang berbeda-beda', () => {
  assert.match(sitePassword('Tabang'), /^tabang\d{4}$/);
  assert.match(sitePassword('Sorowako/Morowali'), /^sorowako\d{4}$/);
  assert.match(sitePassword('Puruk Cahu'), /^puruk\d{4}$/);
  assert.match(sitePassword(undefined), /^prohaba\d{4}$/);
  assert.ok(new Set(Array.from({ length: 50 }, () => sitePassword('Tabang'))).size > 40);
  assert.ok(randomPassword().length >= 12);
});
