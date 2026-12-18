import { ExternalLink } from 'lucide-react';
import { MONITOR_LINKS } from '@/lib/domain/permit-monitor';

/** Tautan pantauan site Tabang (diatur di Setting), ditambah tombol lain di belakangnya. */
export default function MonitorLinks({ links, children }) {
  const list = MONITOR_LINKS.filter(([k]) => links?.[k]);
  if (!list.length && !children) return null;
  return (
    <div className="row-actions" style={{ justifyContent: 'flex-start' }} aria-label="Tautan pantauan">
      {list.length > 0 && <span className="muted">Cek manual:</span>}
      {list.map(([k, label]) => <a key={k} className="btn btn-outline btn-sm" href={links[k]} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> {label}</a>)}
      {children}
    </div>
  );
}
