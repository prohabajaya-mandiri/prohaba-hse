import { randomBytes, randomInt } from 'node:crypto';

/**
 * Kata sandi awal yang mudah diingat untuk HSE Site: kata pertama nama site + 4 angka acak, mis. tabang4827.
 * Angkanya wajib acak per orang: pola yang sama untuk semua membuat rekan satu site bisa masuk ke akun lain.
 */
export function sitePassword(siteName) {
  const word = siteName?.toLowerCase().match(/[a-z]+/)?.[0] ?? 'prohaba';
  return word + randomInt(1000, 10000);
}

/** Untuk peran yang melihat semua site (HO HSE, HRD, Direksi) dan lintas site: acak penuh. */
export const randomPassword = () => randomBytes(9).toString('base64url');
