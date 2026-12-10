import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccess, canToggleMenu, menuClosed, ROLES } from '../src/lib/access.js';

const user = (role) => ({ role, disabledMenus: ['permits'] });

test('menu nonaktif: halaman & perubahan data ditutup untuk selain HO HSE, pembacaan API tetap terbuka', () => {
  for (const role of ROLES.filter((r) => r !== 'HO_HSE')) {
    assert.equal(menuClosed(user(role), '/permits'), true, role);
    assert.equal(menuClosed(user(role), '/api/permits/abc', 'PUT'), true, role);
    assert.equal(menuClosed(user(role), '/api/permits'), false, role);
    assert.equal(menuClosed(user(role), '/mcu'), false, role);
  }
  assert.equal(menuClosed(user('HO_HSE'), '/permits'), false);
  assert.equal(menuClosed({ role: 'HSE_SITE' }, '/permits'), false);
});

test('hanya HO HSE yang mengatur menu; menu inti tidak dapat dimatikan', () => {
  for (const role of ROLES) assert.equal(canAccess(role, '/api/menus', 'PUT'), role === 'HO_HSE', role);
  for (const key of ['dashboard', 'users', 'menus', 'settings', 'tidak-ada', 'toString']) assert.equal(canToggleMenu(key), false, key);
  assert.equal(canToggleMenu('work-permits'), true);
});
