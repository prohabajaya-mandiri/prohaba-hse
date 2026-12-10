import {
  LifeBuoy, LayoutDashboard, Bell, CheckSquare, Users, ArrowLeftRight, CalendarDays, Plane, HeartPulse, BadgeCheck, GraduationCap, Activity, FileText, Siren, FolderLock, Wallet, MapPin, UserCog, SlidersHorizontal, History, UserPlus, ClipboardCheck, FileCheck2, TriangleAlert, ClipboardList, ListChecks, UserCheck, ToggleRight,
} from 'lucide-react';

// Susunan menu: dipakai sidebar dan halaman Atur Menu.
export const NAV_ITEMS = [
  {
    section: 'Utama',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { href: '/notifications', label: 'Notifikasi', icon: Bell },
      { href: '/approvals', label: 'Persetujuan', icon: CheckSquare },
      { href: '/help', label: 'Pusat Bantuan & Komunikasi', icon: LifeBuoy },
    ],
  },
  {
    section: 'Personel',
    items: [
      { href: '/personnel', label: 'Master Data Karyawan', icon: Users },
      { href: '/registrations', label: 'Pendaftaran Baru', icon: UserPlus },
      { href: '/placements', label: 'Penempatan & Mutasi', icon: ArrowLeftRight },
      { href: '/roster', label: 'Roster & Cuti', icon: CalendarDays },
      { href: '/mobilization', label: 'Mobilisasi', icon: Plane },
    ],
  },
  {
    section: 'Kesehatan & Izin',
    items: [
      { href: '/mcu', label: 'Medical Check Up', icon: HeartPulse },
      { href: '/permits', label: 'Permit to Work', icon: BadgeCheck },
      { href: '/training', label: 'Training & Kompetensi', icon: GraduationCap },
    ],
  },
  {
    section: 'HSE',
    items: [
      { href: '/performance', label: 'HSE Performance', icon: Activity },
      { href: '/reports', label: 'Laporan HSE Site', icon: FileText },
      { href: '/fit-to-work', label: 'Fit to Work (P5M)', icon: UserCheck },
      { href: '/hazards', label: 'Hazard Report', icon: TriangleAlert },
      { href: '/inspections', label: 'Inspeksi & P2H', icon: ClipboardList },
      { href: '/actions', label: 'Tindakan Korektif', icon: ListChecks },
      { href: '/incidents', label: 'Insiden', icon: Siren },
      { href: '/documents', label: 'Dokumen HSE', icon: FolderLock },
      { href: '/csms', label: 'CSMS', icon: ClipboardCheck },
      { href: '/work-permits', label: 'Izin Kerja Khusus', icon: FileCheck2 },
    ],
  },
  {
    section: 'Manajemen',
    items: [{ href: '/hrd', label: 'Monitoring HRD', icon: Wallet }],
  },
  {
    section: 'Sistem',
    support: true,
    items: [
      { href: '/sites', label: 'Site & Proyek', icon: MapPin },
      { href: '/users', label: 'Pengguna', icon: UserCog },
      { href: '/menus', label: 'Atur Menu', icon: ToggleRight },
      { href: '/settings', label: 'Parameter', icon: SlidersHorizontal },
      { href: '/audit-log', label: 'Audit Log', icon: History },
    ],
  },
];
