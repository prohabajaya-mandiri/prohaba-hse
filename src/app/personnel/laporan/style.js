// Gaya khusus lembar laporan (A4 mendatar). Warnanya tetap, tidak ikut mode gelap, karena untuk dicetak.
// Ditulis di halaman, bukan di globals.css, agar ukuran kertasnya tidak terbawa ke halaman cetak lain.
export const REPORT_CSS = `
@page { size: A4 landscape; margin: 11mm 12mm 14mm; @bottom-left { content: "E-HSE PT Prohaba Jaya Mandiri"; font: 8pt sans-serif; color: #646d79; } @bottom-right { content: "Halaman " counter(page) " dari " counter(pages); font: 8pt sans-serif; color: #646d79; } }
.lap { min-height: 100vh; background: #e9efec; color: #262c36; }
.lap-bar { position: sticky; top: 0; left: 0; z-index: 2; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 12px 20px; background: #fff; border-bottom: 1px solid #dfe5e2; color: #4d5663; font-size: 14px; }
.lap-bar span { flex: 1 1 240px; }
.lap-scroll-hint { display: none; }
.lap-sheet { width: 1080px; margin: 24px auto; padding: 36px; background: #fff; border-radius: 12px; font-size: 12.5px; line-height: 1.4; font-variant-numeric: tabular-nums; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
.lap h1, .lap h2, .lap p { margin: 0; }
.lap-head { display: flex; align-items: center; gap: 16px; padding: 12px 18px; border-radius: 10px; background: #086840; color: #fff; }
.lap-head img { height: 50px; width: auto; padding: 5px 8px; border-radius: 7px; background: #fff; }
.lap-head h1 { font-size: 24px; line-height: 1.2; font-weight: 700; color: #fff; }
.lap-head p { color: #d4ecdd; }
.lap-period { margin-left: auto; text-align: right; }
.lap-period b { font-size: 16px; }
.lap-kpi { display: flex; gap: 10px; margin: 14px 0; }
.lap-kpi div { flex: 1; padding: 9px 14px; border: 1px solid #dfe5e2; border-radius: 9px; }
.lap-kpi b { display: block; font-size: 27px; line-height: 1.15; color: #064a2e; }
.lap-kpi span { color: #4d5663; }
.lap h2 { margin-bottom: 8px; font-size: 16px; font-weight: 700; color: #064a2e; break-after: avoid; }
.lap h2 small { margin-left: 9px; font-size: 12px; font-weight: 400; color: #646d79; }
.lap table { width: 100%; border-collapse: collapse; background: none; font-size: 12.5px; }
.lap th { position: static; padding: 7px 9px; border: 0; background: #064a2e; color: #fff; font-size: 12px; font-weight: 600; letter-spacing: 0; text-align: left; text-transform: none; white-space: nowrap; }
.lap td { padding: 5.5px 9px; border: 0; border-bottom: 1px solid #e3e6eb; background: none; color: #262c36; }
.lap .d { white-space: nowrap; }
.lap tr { break-inside: avoid; }
.lap tbody tr:hover td { background: none; }
.lap .warn { color: #b4520a; }
.lap .late { color: #b42a22; }
.lap .dim { color: #6b7480; }
.lap .staff { background: #086840; }
.lap .manpower { background: #f59a55; }
.lap-sites th:not(:first-child), .lap-sites td:not(:first-child) { text-align: center; }
.lap-sites th.bar, .lap-sites td.bar { width: 24%; text-align: left; }
.lap-sites .bar span { display: flex; height: 10px; border-radius: 3px; overflow: hidden; }
.lap tfoot td { font-weight: 700; color: #064a2e; background: #edf7f1; border: 0; }
.lap-legend { float: right; font-size: 12px; font-weight: 400; color: #4d5663; }
.lap-legend i { display: inline-block; width: 10px; height: 10px; margin: 0 5px 0 14px; border-radius: 2px; }
.lap-two { display: grid; grid-template-columns: 1.25fr 1fr; gap: 22px; margin-top: 16px; }
.lap .lap-light th { background: #edf7f1; color: #064a2e; }
.lap-more { margin-top: 6px !important; color: #4d5663; }
.lap .tag { display: inline-block; padding: 1px 9px; border-radius: 9px; font-size: 11.5px; font-weight: 600; white-space: nowrap; }
.lap .tag.ok { background: #edf8f1; color: #116a33; }
.lap .tag.wait { background: #fef4eb; color: #b4520a; }
.lap-names { margin-top: 34px; }
.lap .n { width: 36px; text-align: right; }
.lap td.n { color: #646d79; }
.lap .site td { background: #edf7f1 !important; color: #064a2e; font-weight: 700; break-after: avoid; }
.lap .site span { margin-left: 9px; font-weight: 400; color: #4d5663; }
@media (max-width: 1120px) { .lap { overflow-x: auto; } .lap-bar { width: 100%; } .lap-sheet { margin: 12px; } }
@media print {
  html { zoom: 1 !important; }
  .lap { min-height: 0; overflow: visible; background: #fff; }
  .lap-bar { display: none; }
  .lap-sheet { width: auto; margin: 0; padding: 0; border-radius: 0; font-size: 9.5pt; }
  .lap table { font-size: 8.5pt; }
  .lap td { padding: 4.5px 8px; }
  .lap th { padding: 6px 8px; font-size: 8.5pt; }
  .lap-two { margin-top: 12px; }
  .lap thead { display: table-header-group; }
  .lap tfoot { display: table-row-group; }
  .lap-names { margin: 0; break-before: page; }
}
`;
