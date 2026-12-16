'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { signOut } from 'next-auth/react';
import { MessageSquareWarning, LogOut, X, ChevronDown, Eye, EyeOff } from 'lucide-react';
import { useDialog } from './DialogProvider';
import { NAV_ITEMS } from './nav-items';
import UserAvatar from './UserAvatar';
import { useSubmit } from './ui';
import { moduleOf, ROLE_LABELS } from '@/lib/access';
import { MODULE_TABS, currentTab, navLinks } from '@/lib/module-tabs';

const isActiveHref = (pathname, href) => pathname === href || pathname.startsWith(href + '/');

// Setiap halaman merender AppLayout-nya sendiri, jadi Sidebar dipasang ulang
// tiap kali halaman berganti. Posisi gulir dan menu yang dibuka/ditutup
// disimpan di sini agar tidak kembali ke awal. Hanya diubah di browser.
const navMemory = { scrollTop: 0, expanded: {}, activeKey: null, anchor: null };

export default function Sidebar({ user, isOpen, setIsOpen, onSupport }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showConfirm } = useDialog();
  const { submit, busy } = useSubmit();
  const navRef = useRef(null);
  const activeGroup = NAV_ITEMS.find((g) => g.items.some((i) => isActiveHref(pathname, i.href)));
  const activeKey = activeGroup?.key ?? null;
  const activePath = activeGroup?.items.find((i) => isActiveHref(pathname, i.href)).href ?? null;
  // Pilihan buka/tutup manual per menu. Menu aktif terbuka secara bawaan;
  // saat berpindah ke menu lain, menu tujuannya dibuka kembali.
  const [expanded, setExpanded] = useState(() => {
    if (activeKey === navMemory.activeKey) return navMemory.expanded;
    const next = { ...navMemory.expanded };
    delete next[activeKey];
    return next;
  });

  useEffect(() => {
    navMemory.expanded = expanded;
    navMemory.activeKey = activeKey;
  }, [expanded, activeKey]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    nav.scrollTop = navMemory.scrollTop;
    const anchor = navMemory.anchor;
    navMemory.anchor = null;
    const current = nav.querySelector('[aria-current="page"]');
    if (current) {
      const box = nav.getBoundingClientRect();
      if (anchor && current.getAttribute('href') === anchor.href) {
        // Menu yang baru diklik tetap di posisi yang sama di layar, walau
        // sub-menu sebelumnya ikut tertutup dan isi sidebar bergeser.
        nav.scrollTop += current.getBoundingClientRect().top - box.top - anchor.top;
      }
      // Pastikan menu aktif terlihat, mis. saat halaman dibuka dari luar sidebar.
      const item = current.getBoundingClientRect();
      if (item.top < box.top) nav.scrollTop -= box.top - item.top + 8;
      else if (item.bottom > box.bottom) nav.scrollTop += item.bottom - box.bottom + 8;
    }
    // Simpan juga saat dilepas: event scroll bisa belum terkirim.
    return () => { navMemory.scrollTop = nav.scrollTop; };
  }, [pathname]);

  const rememberClick = (e) => {
    const link = e.target.closest('a[href]');
    if (!link) return;
    const top = link.getBoundingClientRect().top - e.currentTarget.getBoundingClientRect().top;
    navMemory.anchor = { href: link.getAttribute('href'), top };
  };

  if (!user) return null;
  const role = user.role;
  const activeTab = activePath && MODULE_TABS[activePath] ? currentTab(activePath, searchParams.get(MODULE_TABS[activePath].param), role) : null;
  const isCurrent = (link) => link.path === activePath && link.tab === (link.path === '/personnel' && !user.workforce ? null : activeTab);
  const hiddenFromOthers = (href) => user.disabledMenus?.includes(moduleOf(href));
  const offMark = (href) => hiddenFromOthers(href) && <span className="nav-off" title="Tidak tampil untuk pengguna lain"><EyeOff size={14} aria-label="Tidak tampil untuk pengguna lain" /></span>;

  const demoMark = (group) => group.demo && <span className="nav-demo" title="Masih dikembangkan">Demo</span>;

  const handleLogout = async () => {
    if (await showConfirm('Apakah Anda yakin ingin keluar dari aplikasi?', 'Keluar')) signOut({ callbackUrl: '/login' });
  };

  return (
    <aside className={`sidebar ${isOpen ? 'open' : ''}`} aria-label="Navigasi utama">
      <div className="sidebar-logo">
        <Link href="/dashboard" style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, color: 'inherit' }}>
          <Image src="/brand/prohaba-hse-logo.png" alt="Logo Prohaba Jaya Mandiri dan K3" width={88} height={41} priority />
          <span className="sidebar-logo-text">
            <span className="sidebar-logo-name" style={{ display: 'block' }}>E-HSE</span>
            <span className="sidebar-logo-sub" style={{ display: 'block' }}>Prohaba Jaya Mandiri</span>
          </span>
        </Link>
        <button type="button" className="sidebar-close" onClick={() => setIsOpen?.(false)} aria-label="Tutup navigasi">
          <X size={20} />
        </button>
      </div>

      <nav
        ref={navRef}
        className="sidebar-nav"
        onScroll={(e) => { navMemory.scrollTop = e.currentTarget.scrollTop; }}
        onClickCapture={rememberClick}
      >
        {NAV_ITEMS.map((group) => {
          const links = navLinks(group, user);
          if (!links.length) return null;
          const active = group.key === activeKey;
          const Icon = group.icon;
          // Menu berisi satu halaman langsung dibuka, tanpa sub-menu.
          if (links.length === 1) {
            const [link] = links;
            return (
              <Link key={group.key} href={link.href} className={`nav-item ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined} onClick={() => setIsOpen?.(false)}>
                <Icon className="nav-icon" aria-hidden />
                <span className="nav-label">{link.label}</span>{demoMark(group)}{offMark(link.path)}
              </Link>
            );
          }
          const open = expanded[group.key] ?? active;
          const subId = `nav-sub-${group.key}`;
          return (
            <div key={group.key} className={`nav-group ${open ? 'open' : ''}`}>
              <button
                type="button"
                className={`nav-item has-sub ${active ? 'active' : ''}`}
                aria-expanded={open}
                aria-controls={subId}
                onClick={() => setExpanded((e) => ({ ...e, [group.key]: !open }))}
              >
                <Icon className="nav-icon" aria-hidden />
                <span className="nav-label">{group.label}</span>{demoMark(group)}
                <ChevronDown className="nav-caret" aria-hidden />
              </button>
              {open && (
                <div className="nav-sub" id={subId}>
                  {links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className={`nav-subitem ${isCurrent(link) ? 'active' : ''}`}
                      aria-current={isCurrent(link) ? 'page' : undefined}
                      onClick={() => setIsOpen?.(false)}
                    >
                      {link.label}{offMark(link.path)}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
        <button type="button" className="nav-item nav-support" title="Kirim aduan ke HO HSE" onClick={() => { setIsOpen?.(false); onSupport?.(); }}>
          <MessageSquareWarning className="nav-icon" aria-hidden />
          <span className="nav-label">Aduan</span>
        </button>
        {role === 'HO_HSE' && user.disabledMenus?.length > 0 && (
          <button type="button" className="nav-item nav-show-all" aria-pressed={user.showAllMenus} disabled={busy} onClick={() => submit('/api/menus', { method: 'PATCH', body: { showAll: !user.showAllMenus } })}>
            {user.showAllMenus ? <EyeOff className="nav-icon" aria-hidden /> : <Eye className="nav-icon" aria-hidden />}
            <span className="nav-label">{user.showAllMenus ? 'Tampilkan pilihan saja' : 'Tampilkan semua menu'}</span>
          </button>
        )}
      </nav>

      <div className="sidebar-footer">
        <div className="sidebar-user">
          <Link href="/account" className="sidebar-user-link" title="Profil">
            <UserAvatar name={user.operatorName || user.name} fileId={user.avatarFileId} />
            <div className="user-info">
              <div className="user-name">{user.operatorName || user.name}</div>
              <div className="user-role">
                {ROLE_LABELS[role] || role}{user.operatorName ? ' · ' + user.name : ''}
              </div>
            </div>
          </Link>
          <button type="button" onClick={handleLogout} className="icon-btn danger" title="Keluar" aria-label="Keluar">
            <LogOut size={18} />
          </button>
        </div>
      </div>
    </aside>
  );
}
