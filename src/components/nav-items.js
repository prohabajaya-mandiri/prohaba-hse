import {
  LifeBuoy, LayoutDashboard, Bell, CheckSquare, Users, ArrowLeftRight, CalendarDays, Plane, HeartPulse, BadgeCheck, GraduationCap, Activity, FileText, Siren, FolderLock, Wallet, MapPin, UserCog, SlidersHorizontal, History, UserPlus, ClipboardCheck, FileCheck2, TriangleAlert, ClipboardList, ListChecks, UserCheck, ToggleRight, Inbox, HardHat, Settings,
} from 'lucide-react';

// Susunan menu: dipakai sidebar dan halaman Atur Menu. Setiap halaman berada di satu menu saja.
// `demo`: menu masih dikembangkan, halamannya tertutup peringatan (lihat DemoGate). Hapus tandanya bila sudah siap.
export const NAV_ITEMS = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    key: 'tugas', label: 'Tugas Saya', icon: Inbox,
    items: [
      { href: '/approvals', label: 'Persetujuan', icon: CheckSquare },
      { href: '/notifications', label: 'Notifikasi', icon: Bell },
    ],
  },
  {
    key: 'karyawan', label: 'Karyawan', icon: Users,
    items: [
      { href: '/personnel', label: 'Master Data Karyawan', icon: Users },
      { href: '/registrations', label: 'Pendaftaran Baru', icon: UserPlus },
      { href: '/placements', label: 'Penempatan & Mutasi', icon: ArrowLeftRight },
    ],
  },
  {
    key: 'kesehatan', label: 'MCU & Permit', icon: HeartPulse,
    items: [
      { href: '/mcu', label: 'Medical Check Up', icon: HeartPulse },
      { href: '/permits', label: 'Permit to Work', icon: BadgeCheck },
    ],
  },
  {
    key: 'roster', label: 'Roster & Perjalanan', icon: CalendarDays,
    items: [
      { href: '/roster', label: 'Roster & Cuti', icon: CalendarDays },
      { href: '/mobilization', label: 'Mobilisasi', icon: Plane },
    ],
  },
  { key: 'training', label: 'Training', icon: GraduationCap, items: [{ href: '/training', label: 'Training & Kompetensi', icon: GraduationCap }] },
  {
    key: 'lapangan', demo: true, label: 'Lapangan', icon: HardHat,
    items: [
      { href: '/fit-to-work', label: 'Fit to Work (P5M)', icon: UserCheck },
      { href: '/hazards', label: 'Hazard Report', icon: TriangleAlert },
      { href: '/inspections', label: 'Inspeksi & P2H', icon: ClipboardList },
    ],
  },
  {
    key: 'insiden', demo: true, label: 'Insiden & Tindakan', icon: Siren,
    items: [
      { href: '/incidents', label: 'Insiden', icon: Siren },
      { href: '/actions', label: 'Tindakan Korektif', icon: ListChecks },
    ],
  },
  {
    key: 'kinerja', demo: true, label: 'Kinerja & Laporan', icon: Activity,
    items: [
      { href: '/performance', label: 'HSE Performance', icon: Activity },
      { href: '/reports', label: 'Laporan HSE Site', icon: FileText },
    ],
  },
  {
    key: 'csms', demo: true, label: 'CSMS & Dokumen', icon: ClipboardCheck,
    items: [
      { href: '/csms', label: 'CSMS', icon: ClipboardCheck },
      { href: '/documents', label: 'Dokumen HSE', icon: FolderLock },
      { href: '/work-permits', label: 'Izin Kerja Khusus', icon: FileCheck2 },
    ],
  },
  { key: 'hrd', demo: true, label: 'Monitoring HRD', icon: Wallet, items: [{ href: '/hrd', label: 'Monitoring HRD', icon: Wallet }] },
  {
    key: 'pengaturan', label: 'Pengaturan', icon: Settings,
    items: [
      { href: '/sites', label: 'Site & Proyek', icon: MapPin },
      { href: '/users', label: 'Pengguna', icon: UserCog },
      { href: '/menus', label: 'Atur Menu', icon: ToggleRight },
      { href: '/settings', label: 'Parameter', icon: SlidersHorizontal },
      { href: '/audit-log', label: 'Audit Log', icon: History },
      { href: '/help', label: 'Pusat Bantuan & Komunikasi', icon: LifeBuoy },
    ],
  },
];
