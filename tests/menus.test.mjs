import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccess, canToggleMenu, menuClosed, menuVisible, MODULES, moduleOf, ROLES } from '../src/lib/access.js';
import { navLinks } from '../src/lib/module-tabs.js';
import { NAV_ITEMS } from '../src/components/nav-items.js';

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

test('tampilkan semua menu hanya berlaku untuk HO HSE yang memilihnya', () => {
  const show = (role, showAllMenus) => menuVisible({ ...user(role), showAllMenus }, '/permits');
  assert.equal(show('HO_HSE', false), false);
  assert.equal(show('HO_HSE', true), true);
  assert.equal(show('HSE_SITE', true), false);
  assert.equal(menuVisible(user('HSE_SITE'), '/mcu'), true);
  assert.equal(menuVisible({ role: 'HSE_SITE', showAllMenus: true }, '/menus'), false);
});

test('susunan menu: 12 menu, setiap halaman tepat di satu menu', () => {
  assert.equal(NAV_ITEMS.length, 12);
  const pages = NAV_ITEMS.flatMap((g) => g.items.map((i) => moduleOf(i.href)));
  assert.deepEqual([...pages].sort(), Object.keys(MODULES).filter((k) => !['account', 'support', 'chat', 'files'].includes(k)).sort());
});

test('tautan menu mengikuti peran, sub-menu, dan menu yang dimatikan', () => {
  const links = (key, u) => navLinks(NAV_ITEMS.find((g) => g.key === key), u).map((l) => l.href);
  assert.deepEqual(links('kesehatan', user('HSE_SITE')), ['/mcu']);
  assert.deepEqual(links('karyawan', { role: 'HSE_SITE' }), ['/personnel', '/personnel?tab=staff', '/personnel?tab=manpower', '/personnel?tab=arsip', '/placements']);
  assert.deepEqual(navLinks(NAV_ITEMS.find((g) => g.key === 'karyawan'), { role: 'HSE_SITE' }).filter((l) => l.nested).map((l) => l.label), ['Staff', 'Manpower']);
  assert.deepEqual(links('roster', { role: 'HRD' }), ['/roster?tab=board', '/roster?tab=leaves', '/roster?tab=policies', '/mobilization']);
  assert.deepEqual(links('hrd', { role: 'HO_HSE' }), []);
  assert.deepEqual(links('pengaturan', { role: 'HSE_SITE' }), ['/sites']);
});
