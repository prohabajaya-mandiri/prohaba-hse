// Keadaan Chat HSE di luar komponen: AppLayout dipasang ulang tiap pindah halaman, sedangkan pesan,
// draf, dan panel yang terbuka harus bertahan.
const EMPTY = { userId: null, version: null, messages: [], members: [], open: false, draft: '', lastRead: '', muted: false };
let state = EMPTY;
const listeners = new Set();

const saved = (key) => {
  try { return localStorage.getItem(key) ?? ''; } catch { return ''; }
};
const save = (key, value) => {
  try { localStorage.setItem(key, value); } catch {}
};

export const chatStore = {
  get: () => state,
  server: () => EMPTY,
  subscribe(cb) {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  set(patch) {
    state = { ...state, ...patch };
    listeners.forEach((cb) => cb());
  },
  /** Mulai untuk pengguna ini; data pengguna sebelumnya di tab yang sama dibuang. */
  start(userId) {
    if (state.userId !== userId) this.set({ ...EMPTY, userId, lastRead: saved('chat-read-' + userId), muted: saved('chat-muted') === '1' });
  },
  markRead() {
    const last = state.messages.at(-1)?.createdAt;
    if (!last || last <= state.lastRead) return;
    save('chat-read-' + state.userId, last);
    this.set({ lastRead: last });
  },
  toggleMuted() {
    save('chat-muted', state.muted ? '' : '1');
    this.set({ muted: !state.muted });
  },
};

// Peramban baru mengizinkan suara setelah pengguna menyentuh halaman.
let audio;
export function unlockSound() {
  const Context = window.AudioContext ?? window.webkitAudioContext;
  if (!Context) return;
  audio ??= new Context();
  if (audio.state !== 'running') audio.resume().catch(() => {});
}

/** Dua nada pendek, dibuat langsung tanpa file suara. */
export function playChime() {
  if (audio?.state !== 'running') return;
  for (const [delay, frequency] of [[0, 880], [0.14, 1175]]) {
    const at = audio.currentTime + delay;
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.3);
    tone.connect(gain).connect(audio.destination);
    tone.start(at);
    tone.stop(at + 0.32);
  }
}
