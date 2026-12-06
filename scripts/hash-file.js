// hash-file.js — Keccak-256 of the EXACT bytes of the encrypted file (ethers v6).
// Usage: node hash-file.js [file.enc]
const fs = require("fs");
const { keccak256 } = require("ethers");

const file = process.argv[2] || "./candidate-dossier.enc";
const encryptedFile = fs.readFileSync(file);
const portfolioHash = keccak256(encryptedFile);
console.log("Portfolio hash:", portfolioHash);
