// Browser stand-in for `node:crypto`, used by next.config.mjs for the client bundle only.
//
// The skeleton hashes the approval summary with `createHash("sha256").update(text).digest("hex")`
// (see canonical-json.ts in the skeleton package). Browsers have no `node:crypto`, and WebCrypto is async, so
// this is a small synchronous SHA-256 with the same call shape. It supports exactly that call
// and nothing else. test/web-sha256.test.ts compares it with Node's own implementation.

function primes(count: number): number[] {
  const found: number[] = [];
  for (let n = 2; found.length < count; n++) {
    if (found.every((p) => n % p !== 0)) found.push(n);
  }
  return found;
}

/** First 32 bits of the fractional part, as the SHA-256 specification defines its constants. */
const word = (x: number): number => Math.floor((x - Math.floor(x)) * 2 ** 32);

/** Round constants: cube roots of the first 64 primes. */
const K: readonly number[] = primes(64).map((p) => word(Math.cbrt(p)));
/** Initial state: square roots of the first 8 primes. */
const H0: readonly number[] = primes(8).map((p) => word(Math.sqrt(p)));

const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
const at = (list: ArrayLike<number>, i: number): number => list[i] as number;

/** SHA-256 of the UTF-8 bytes of `text`, as 64 lower-case hex characters. */
export function sha256Hex(text: string): string {
  const data = new TextEncoder().encode(text);
  const bitLength = data.length * 8;

  // Message, one 0x80 byte, zero padding, then the length in bits as a 64-bit big-endian number.
  const padded = new Uint8Array(((data.length + 9 + 63) >> 6) << 6);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padded.length - 8, Math.floor(bitLength / 2 ** 32));
  view.setUint32(padded.length - 4, bitLength >>> 0);

  const state = Uint32Array.from(H0);
  const w = new Uint32Array(64);

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = at(w, i - 15);
      const y = at(w, i - 2);
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
      const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
      w[i] = at(w, i - 16) + s0 + at(w, i - 7) + s1; // a Uint32Array store wraps modulo 2^32
    }

    let a = at(state, 0);
    let b = at(state, 1);
    let c = at(state, 2);
    let d = at(state, 3);
    let e = at(state, 4);
    let f = at(state, 5);
    let g = at(state, 6);
    let h = at(state, 7);

    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + at(K, i) + at(w, i)) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = s0 + maj;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }

    const next = [a, b, c, d, e, f, g, h];
    for (let i = 0; i < 8; i++) state[i] = at(state, i) + at(next, i);
  }

  return Array.from(state, (v) => v.toString(16).padStart(8, "0")).join("");
}

export interface Sha256Hash {
  update(chunk: string): Sha256Hash;
  digest(encoding: "hex"): string;
}

/** The slice of `node:crypto` the skeleton uses. */
export function createHash(algorithm: string): Sha256Hash {
  if (algorithm !== "sha256") throw new Error("createHash: only sha256 is available in the browser");
  let text = "";
  const hash: Sha256Hash = {
    update(chunk) {
      text += chunk;
      return hash;
    },
    digest(encoding) {
      if (encoding !== "hex") throw new Error("digest: only hex is available in the browser");
      return sha256Hex(text);
    },
  };
  return hash;
}
