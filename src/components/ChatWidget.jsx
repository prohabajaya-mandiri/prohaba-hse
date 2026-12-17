'use client';

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Bell, BellOff, ImagePlus, MessagesSquare, Send, Trash2, Users, X } from 'lucide-react';
import { compressImage } from './ui';
import { useDialog } from './DialogProvider';
import UserAvatar from './UserAvatar';
import { ROLE_LABELS } from '@/lib/access';
import { chatStore, playChime, unlockSound } from '@/lib/chat-store';
import { apiFetch } from '@/lib/client-api';
import { canDeleteMessage, CHAT_MAX_LENGTH } from '@/lib/domain/chat';

const clock = (d) => new Date(d).toLocaleString('id-ID', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const seen = (m) => {
  if (m.active) return 'Sedang membuka aplikasi';
  if (m.seenMinutes === null) return 'Belum terlihat';
  if (m.seenMinutes < 60) return `Terakhir aktif ${Math.max(1, m.seenMinutes)} menit lalu`;
  if (m.seenMinutes < 1440) return `Terakhir aktif ${Math.floor(m.seenMinutes / 60)} jam lalu`;
  return `Terakhir aktif ${Math.floor(m.seenMinutes / 1440)} hari lalu`;
};
const pollDelay = () => (document.hidden ? 60_000 : chatStore.get().open ? 5_000 : 20_000);

async function refresh(userId) {
  const { version } = chatStore.get();
  const query = new URLSearchParams({ ...(version ? { version } : {}), ...(document.hidden ? {} : { visible: '1' }) });
  const data = await (await apiFetch('/api/chat?' + query)).json();
  const before = chatStore.get();
  if (before.userId !== userId) return;
  if (!data.messages) return chatStore.set({ members: data.members });
  const known = new Set(before.messages.map((m) => m.id));
  // Muatan pertama tidak berbunyi: itu pesan lama, bukan pesan yang baru masuk.
  const incoming = before.version !== null && data.messages.some((m) => m.authorId !== userId && !known.has(m.id));
  chatStore.set(data);
  if (incoming && !before.muted) playChime();
  if (before.open && !document.hidden) chatStore.markRead();
}

export default function ChatWidget({ user }) {
  const chat = useSyncExternalStore(chatStore.subscribe, chatStore.get, chatStore.server);
  const { showAlert, showConfirm } = useDialog();
  const [view, setView] = useState('chat');
  const [photo, setPhoto] = useState(null);
  const [sending, setSending] = useState(false);
  const logRef = useRef(null);
  const tick = useRef(() => {});
  const userId = user.id;
  const { open, messages, members } = chat;

  useEffect(() => {
    chatStore.start(userId);
    let timer;
    let stopped = false;
    const run = async () => {
      clearTimeout(timer);
      try {
        await refresh(userId);
      } catch (e) {
        // Sesi habis atau akses dicabut: berhenti bertanya. Gangguan sinyal dicoba lagi.
        if (e.status === 401 || e.status === 403) stopped = true;
      }
      clearTimeout(timer);
      if (!stopped) timer = setTimeout(run, pollDelay());
    };
    tick.current = run;
    const onVisible = () => { if (!document.hidden && !stopped) run(); };
    run();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pointerdown', unlockSound);
    window.addEventListener('keydown', unlockSound);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pointerdown', unlockSound);
      window.removeEventListener('keydown', unlockSound);
    };
  }, [userId]);

  const close = useCallback(() => chatStore.set({ open: false }), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('.modal') && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  // Selalu tampilkan pesan terbaru saat dibuka atau saat ada pesan masuk.
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    if (open && view === 'chat' && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [open, view, lastId]);

  const show = () => {
    chatStore.set({ open: true });
    chatStore.markRead();
    tick.current();
  };

  const pick = async (file) => {
    if (!file) return;
    try {
      const small = await compressImage(file, 1280, 0.75);
      setPhoto({ file: small, url: URL.createObjectURL(small) });
    } catch {
      await showAlert('Foto tidak dapat dibaca. Gunakan JPG, PNG, atau WEBP.', 'Gagal');
    }
  };
  const dropPhoto = () => {
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto(null);
  };

  const send = async (e) => {
    e?.preventDefault();
    if (sending || (!chat.draft.trim() && !photo)) return;
    setSending(true);
    try {
      const form = new FormData();
      form.set('body', chat.draft);
      if (photo) form.set('photo', photo.file);
      await apiFetch('/api/chat', { method: 'POST', body: form });
      chatStore.set({ draft: '' });
      dropPhoto();
      tick.current();
    } catch (err) {
      await showAlert(err.message, 'Pesan belum terkirim');
    } finally {
      setSending(false);
    }
  };

  const remove = async (m) => {
    if (!(await showConfirm(`Hapus pesan ${m.authorId === userId ? 'ini' : m.authorName} untuk semua orang?`, 'Hapus pesan'))) return;
    try {
      await apiFetch(`/api/chat/${m.id}`, { method: 'DELETE' });
      tick.current();
    } catch (err) {
      await showAlert(err.message, 'Gagal');
    }
  };

  const unread = messages.filter((m) => m.authorId !== userId && m.createdAt > chat.lastRead).length;
  const active = members.filter((m) => m.active).length;
  const people = Object.fromEntries(members.map((m) => [m.id, m]));

  if (!open) {
    return (
      <button type="button" className="chat-fab no-print" onClick={show} aria-label={unread ? `Buka Chat HSE, ${unread} pesan baru` : 'Buka Chat HSE'}>
        <MessagesSquare size={22} /> <span className="chat-fab-label">Chat HSE</span>
        {unread > 0 && <span className="chat-fab-count">{unread > 99 ? '99+' : unread}</span>}
      </button>
    );
  }

  return (
    <section className="chat-panel no-print" aria-label="Chat HSE">
      <header className="chat-head">
        <div>
          <strong>Chat HSE</strong>
          <span>{active} orang sedang aktif</span>
        </div>
        <button type="button" className="icon-btn" aria-pressed={view === 'people'} aria-label="Lihat siapa yang aktif" title="Siapa yang aktif" onClick={() => setView(view === 'people' ? 'chat' : 'people')}><Users size={19} /></button>
        <button type="button" className="icon-btn" aria-pressed={chat.muted} aria-label={chat.muted ? 'Nyalakan suara' : 'Matikan suara'} title={chat.muted ? 'Nyalakan suara' : 'Matikan suara'} onClick={() => chatStore.toggleMuted()}>{chat.muted ? <BellOff size={19} /> : <Bell size={19} />}</button>
        <button type="button" className="icon-btn" aria-label="Tutup chat" onClick={close}><X size={20} /></button>
      </header>

      {view === 'people' ? (
        <ul className="chat-people">
          {members.map((m) => (
            <li key={m.id}>
              <span className={`chat-avatar ${m.active ? 'active' : ''}`}><UserAvatar name={m.name} fileId={m.avatarFileId} /></span>
              <div>
                <strong>{m.name}</strong>
                <span>{m.sites.join(', ') || ROLE_LABELS[m.role]}</span>
                <span className={m.active ? 'chat-on' : ''}>{seen(m)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="chat-log" ref={logRef} role="log" aria-live="polite" tabIndex={0}>
            <p className="chat-note">Pesan dan foto dihapus otomatis tiap Senin. Bahaya dan insiden tetap dilaporkan lewat menunya.</p>
            {messages.length === 0 && <p className="chat-note">{chat.version === null ? 'Memuat…' : 'Belum ada pesan minggu ini.'}</p>}
            {messages.map((m) => {
              const mine = m.authorId === userId;
              const site = people[m.authorId]?.sites.join(', ') || ROLE_LABELS[people[m.authorId]?.role];
              return (
                <article key={m.id} className={`chat-msg ${mine ? 'mine' : ''}`}>
                  {!mine && <div className="chat-author"><strong>{m.authorName}</strong>{site && <span> · {site}</span>}</div>}
                  <div className="chat-bubble">
                    {m.photoId && <a href={`/api/files/${m.photoId}?inline=1`} target="_blank" rel="noreferrer"><img src={`/api/files/${m.photoId}?inline=1`} alt={`Foto dari ${m.authorName}`} /></a>}
                    {m.body && <p>{m.body}</p>}
                  </div>
                  <div className="chat-meta">
                    <time dateTime={m.createdAt}>{clock(m.createdAt)}</time>
                    {canDeleteMessage(user, m) && <button type="button" aria-label="Hapus pesan" title="Hapus pesan" onClick={() => remove(m)}><Trash2 size={14} /></button>}
                  </div>
                </article>
              );
            })}
          </div>
          <form className="chat-form" onSubmit={send}>
            {photo && <div className="support-thumbs"><span><img src={photo.url} alt="Foto yang akan dikirim" /><button type="button" aria-label="Batalkan foto" onClick={dropPhoto}><X size={13} /></button></span></div>}
            <div className="chat-compose">
              <label className="icon-btn" title="Kirim foto">
                <ImagePlus size={21} /><span className="sr-only">Pilih foto</span>
                <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
              </label>
              <textarea className="form-input" rows={1} value={chat.draft} maxLength={CHAT_MAX_LENGTH} placeholder="Tulis pesan" aria-label="Tulis pesan"
                onChange={(e) => chatStore.set({ draft: e.target.value })}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) send(e); }} />
              <button className="btn btn-primary chat-send" aria-label="Kirim" disabled={sending || (!chat.draft.trim() && !photo)}><Send size={18} /></button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
