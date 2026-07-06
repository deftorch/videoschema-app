import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

/**
 * AES-256-GCM. Secret diambil dari KEY_ENCRYPTION_SECRET (base64, 32 byte).
 * Kunci mentah TIDAK PERNAH dikirim ke frontend — frontend hanya menerima
 * label + status (lihat app/api/keys/route.ts).
 */

function getSecretKey(): Buffer {
  const secret = process.env.KEY_ENCRYPTION_SECRET;
  if (!secret) throw new Error("KEY_ENCRYPTION_SECRET belum diset.");
  const buf = Buffer.from(secret, "base64");
  if (buf.length !== 32) {
    throw new Error("KEY_ENCRYPTION_SECRET harus 32 byte setelah decode base64 (openssl rand -base64 32).");
  }
  return buf;
}

/** Format tersimpan: base64(iv):base64(authTag):base64(ciphertext) */
export function encryptApiKey(plaintext: string): string {
  const key = getSecretKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("base64"), authTag.toString("base64"), ciphertext.toString("base64")].join(":");
}

export function decryptApiKey(stored: string): string {
  const key = getSecretKey();
  const [ivB64, authTagB64, ciphertextB64] = stored.split(":");
  if (!ivB64 || !authTagB64 || !ciphertextB64) throw new Error("Format encrypted_key tidak valid.");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(authTagB64, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(ciphertextB64, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

/** Untuk ditampilkan di UI — hanya beberapa karakter terakhir. */
export function maskKeyLabel(label: string, keyTail: string): string {
  return `${label} (••••${keyTail.slice(-4)})`;
}
