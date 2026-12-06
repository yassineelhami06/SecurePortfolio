// decrypt.js — decrypts candidate-dossier.enc with the AES key received securely.
// Usage: node decrypt.js [input.enc] [key.hex] [output.zip]
const crypto = require("crypto");
const fs = require("fs");

const input = process.argv[2] || "candidate-dossier.enc";
const keyFile = process.argv[3] || "candidate-key.hex";
const output = process.argv[4] || "candidate-dossier-decrypted.zip";

const key = Buffer.from(fs.readFileSync(keyFile, "utf8").trim(), "hex");
const data = fs.readFileSync(input);

const iv = data.subarray(0, 12);
const authTag = data.subarray(12, 28);
const ciphertext = data.subarray(28);

try {
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  fs.writeFileSync(output, plaintext);
  console.log("Decryption OK ->", output);
} catch (err) {
  // GCM fails here if the file was modified or the key is wrong
  console.error("Decryption FAILED: wrong key or file modified.");
  process.exit(1);
}
