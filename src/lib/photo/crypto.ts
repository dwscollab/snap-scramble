// Per-game photo key (AES-256-GCM, WebCrypto). Photos are encrypted on the phone
// before upload, so a leaked bucket alone shows nothing; deleting a game's key
// makes its photos unreadable. Format: 12-byte IV followed by ciphertext.

export function cryptoAvailable(): boolean {
	return typeof crypto !== 'undefined' && !!crypto.subtle;
}

export function b64encode(bytes: ArrayBuffer | Uint8Array): string {
	const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
	let s = '';
	for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
	return btoa(s);
}

export function b64decode(b64: string): Uint8Array {
	const s = atob(b64);
	const out = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
	return out;
}

export async function newGameKey(): Promise<string> {
	const raw = crypto.getRandomValues(new Uint8Array(32));
	return b64encode(raw);
}

const keyCache = new Map<string, Promise<CryptoKey>>();
function importKey(b64: string): Promise<CryptoKey> {
	let k = keyCache.get(b64);
	if (!k) {
		k = crypto.subtle.importKey('raw', b64decode(b64) as BufferSource, 'AES-GCM', false, ['encrypt', 'decrypt']);
		keyCache.set(b64, k);
	}
	return k;
}

export async function encryptBlob(blob: Blob, keyB64: string): Promise<Blob> {
	const key = await importKey(keyB64);
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const data = await blob.arrayBuffer();
	const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data);
	return new Blob([iv, ct], { type: 'application/octet-stream' });
}

export async function decryptBlob(blob: Blob, keyB64: string, type = 'image/webp'): Promise<Blob> {
	const key = await importKey(keyB64);
	const buf = new Uint8Array(await blob.arrayBuffer());
	const iv = buf.slice(0, 12);
	const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, buf.slice(12));
	return new Blob([pt], { type });
}

/** Sniff the image type of decrypted bytes (WebP or JPEG fallback on older Safari). */
export async function sniffType(blob: Blob): Promise<string> {
	const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
	if (head[0] === 0xff && head[1] === 0xd8) return 'image/jpeg';
	if (head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50) return 'image/webp';
	if (head[0] === 0x89 && head[1] === 0x50) return 'image/png';
	return 'image/webp';
}
