// encrypt.js — AES-256-GCM encryption of the candidate dossier (ZIP) before IPFS.
// Usage: node encrypt.js [input.zip] [output.enc]
// Output file layout: [ IV (12 bytes) | Auth Tag (16 bytes) | ciphertext ]
// The AES key is saved ONLY in candidate-key.hex (never on-chain, never on IPFS).
const crypto = require("crypto");
const fs = require("fs");

const input = process.argv[2] || "candidate-dossier.zip";
const output = process.argv[3] || "candidate-dossier.enc";

if (!fs.existsSync(input)) {
  console.error(`Input file not found: ${input}`);
  process.exit(1);
}

const plaintext = fs.readFileSync(input);
const key = crypto.randomBytes(32); // 256-bit key
const iv = crypto.randomBytes(12);  // 96-bit IV, recommended size for GCM

const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
const authTag = cipher.getAuthTag(); // 16 bytes

fs.writeFileSync(output, Buffer.concat([iv, authTag, ciphertext]));
fs.writeFileSync("candidate-key.hex", key.toString("hex"), { mode: 0o600 });

console.log("Encrypted file :", output, `(${ciphertext.length + 28} bytes)`);
console.log("Key file       : candidate-key.hex (KEEP SECRET, never commit it)");
console.log("IV (hex)       :", iv.toString("hex"));
console.log("Auth Tag (hex) :", authTag.toString("hex"));
