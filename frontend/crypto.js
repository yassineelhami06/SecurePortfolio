// crypto.js — AES-256-GCM (WebCrypto) compatible with scripts/encrypt.js and scripts/decrypt.js.
// File layout: [ IV (12 bytes) | Auth Tag (16 bytes) | ciphertext ]
// WebCrypto expects "ciphertext || tag", so we reorder when encrypting and decrypting.
(function (root) {
  const cryptoApi = root.crypto || require("node:crypto").webcrypto;
  const subtle = cryptoApi.subtle;

  function bytesToHex(bytes) {
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }

  function hexToBytes(hex) {
    const clean = hex.trim().replace(/^0x/, "");
    if (!/^[0-9a-fA-F]{64}$/.test(clean)) {
      throw new Error("The AES key must be 64 hexadecimal characters (256 bits).");
    }
    const out = new Uint8Array(32);
    for (let i = 0; i < 32; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    return out;
  }

  async function encryptBytes(plain) {
    const key = cryptoApi.getRandomValues(new Uint8Array(32));
    const iv = cryptoApi.getRandomValues(new Uint8Array(12));
    const cryptoKey = await subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]);
    const sealed = new Uint8Array(
      await subtle.encrypt({ name: "AES-GCM", iv, tagLength: 128 }, cryptoKey, plain)
    );
    const ciphertext = sealed.slice(0, sealed.length - 16);
    const tag = sealed.slice(sealed.length - 16);
    const file = new Uint8Array(28 + ciphertext.length);
    file.set(iv, 0);
    file.set(tag, 12);
    file.set(ciphertext, 28);
    return { file, keyHex: bytesToHex(key), ivHex: bytesToHex(iv), tagHex: bytesToHex(tag) };
  }

  async function decryptBytes(file, keyHex) {
    if (file.length < 29) throw new Error("File too short to be a valid .enc file.");
    const key = hexToBytes(keyHex);
    const iv = file.slice(0, 12);
    const tag = file.slice(12, 28);
    const ciphertext = file.slice(28);
    const sealed = new Uint8Array(ciphertext.length + 16);
    sealed.set(ciphertext, 0);
    sealed.set(tag, ciphertext.length);
    const cryptoKey = await subtle.importKey("raw", key, "AES-GCM", false, ["decrypt"]);
    try {
      return new Uint8Array(await subtle.decrypt({ name: "AES-GCM", iv, tagLength: 128 }, cryptoKey, sealed));
    } catch (e) {
      throw new Error("Decryption failed: wrong key or file modified.");
    }
  }

  const api = { encryptBytes, decryptBytes, bytesToHex, hexToBytes };
  root.PortfolioCrypto = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
