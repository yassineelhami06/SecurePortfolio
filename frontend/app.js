// app.js — SecurePortfolio DApp (Ethers.js v6 + MetaMask + AES-256-GCM + IPFS)
// The smart contract only stores metadata (CID, hash, version, permissions).
// Documents are encrypted in the browser BEFORE upload; the AES key never leaves the user.

const CONFIG = {
  contractAddress: "0xeE812cB1C0222f6D1A726c3c74F3Cb54276a330e",
  chainId: 300, // zkSync Era Sepolia
  chainName: "ZKsync Era Sepolia Testnet",
  rpc: "https://sepolia.era.zksync.dev",
  explorer: "https://sepolia.explorer.zksync.io",
  gateway: "https://tan-petite-gazelle-779.mypinata.cloud/ipfs/", // replace with your Pinata gateway
};

const state = {
  provider: null,
  signer: null,
  account: null,
  contract: null, // signer-connected (transactions + authorized reads)
  readContract: null, // public read-only (no wallet needed)
  enc: null, // { file, keyHex, ivHex, tagHex, hash }
  downloaded: null, // Uint8Array of the encrypted file fetched from IPFS
  downloadedHash: null,
};

const $ = (id) => document.getElementById(id);

// ------------------------------------------------------------------ helpers
function errorText(e) {
  return e.reason || e.shortMessage || (e.info && e.info.error && e.info.error.message) || e.message || String(e);
}

function render(el, lines, kind) {
  el.textContent = "";
  (Array.isArray(lines) ? lines : [lines]).forEach((l) => {
    const div = document.createElement("div");
    div.className = "line";
    if (Array.isArray(l)) {
      const k = document.createElement("span");
      k.className = "key";
      k.textContent = l[0] + " ";
      const v = document.createElement("span");
      v.className = "mono";
      v.textContent = l[1];
      div.append(k, v);
    } else {
      if (kind) div.classList.add(kind);
      div.textContent = l;
    }
    el.appendChild(div);
  });
}

function status(el, text, ok) {
  el.textContent = "";
  const span = document.createElement("span");
  span.className = ok ? "ok" : "ko";
  span.textContent = text;
  el.appendChild(span);
}

function txLink(el, label, hash) {
  const div = document.createElement("div");
  div.className = "line";
  div.append(label + " ");
  const a = document.createElement("a");
  a.href = `${CONFIG.explorer}/tx/${hash}`;
  a.target = "_blank";
  a.rel = "noopener";
  a.className = "mono";
  a.textContent = hash;
  div.appendChild(a);
  el.appendChild(div);
}

function download(bytesOrText, filename, mime) {
  const blob = new Blob([bytesOrText], { type: mime || "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fmtDate = (ts) => new Date(Number(ts) * 1000).toLocaleString();
const readFileBytes = async (file) => new Uint8Array(await file.arrayBuffer());

function requireAddress(value, what) {
  const v = value.trim();
  if (!ethers.isAddress(v)) throw new Error(`${what} : adresse invalide.`);
  return v;
}

function requireWallet() {
  if (!state.contract) throw new Error("Connectez d’abord MetaMask.");
}

// ------------------------------------------------------------------ wallet
async function ensureNetwork() {
  const net = await state.provider.getNetwork();
  if (Number(net.chainId) === CONFIG.chainId) return;
  const hexId = "0x" + CONFIG.chainId.toString(16);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hexId }] });
  } catch (e) {
    if (e.code === 4902 || (e.data && e.data.originalError && e.data.originalError.code === 4902)) {
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: hexId,
          chainName: CONFIG.chainName,
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          rpcUrls: [CONFIG.rpc],
          blockExplorerUrls: [CONFIG.explorer],
        }],
      });
    } else {
      throw e;
    }
  }
  // Ethers v6 requires a fresh provider after a network change
  state.provider = new ethers.BrowserProvider(window.ethereum);
}

async function connect() {
  if (!window.ethereum) {
    alert("MetaMask n’est pas installé.");
    return;
  }
  try {
    state.provider = new ethers.BrowserProvider(window.ethereum);
    await state.provider.send("eth_requestAccounts", []);
    await ensureNetwork();
    state.signer = await state.provider.getSigner();
    state.account = await state.signer.getAddress();
    state.contract = new ethers.Contract(CONFIG.contractAddress, window.SECURE_PORTFOLIO_ABI, state.signer);
    $("st-account").textContent = state.account;
    const net = await state.provider.getNetwork();
    $("st-network").textContent = `${CONFIG.chainName} (chain ID ${net.chainId})`;
    $("btn-connect").textContent = "Connecté";
    if (!$("in-candidate").value) $("in-candidate").value = state.account;
    if (!$("in-v-candidate").value) $("in-v-candidate").value = state.account;
  } catch (e) {
    alert("Connexion impossible : " + errorText(e));
  }
}

// ------------------------------------------------------------------ candidate
async function encryptDossier() {
  const out = $("out-encrypt");
  try {
    const file = $("in-zip").files[0];
    if (!file) throw new Error("Choisissez d’abord l’archive ZIP du dossier.");
    const plain = await readFileBytes(file);
    const enc = await PortfolioCrypto.encryptBytes(plain);
    enc.hash = ethers.keccak256(enc.file);
    state.enc = enc;
    $("in-hash").value = enc.hash;
    render(out, [
      ["Fichier chiffré", `${enc.file.length} octets`],
      ["IV", enc.ivHex],
      ["Auth Tag", enc.tagHex],
      ["Keccak-256", enc.hash],
    ]);
    $("btn-dl-enc").disabled = false;
    $("btn-dl-key").disabled = false;
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

async function registerPortfolio() {
  const out = $("out-register");
  try {
    requireWallet();
    const cid = $("in-cid").value.trim();
    const hash = $("in-hash").value.trim();
    if (!cid) throw new Error("Saisissez le CID IPFS.");
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new Error("Le hash doit faire 66 caractères (0x + 64 hexadécimaux).");

    let exists = true;
    try {
      await state.contract.getPortfolio(state.account);
    } catch (e) {
      exists = false;
    }
    render(out, exists ? "Portfolio existant : envoi d’une nouvelle version…" : "Création du portfolio…");
    const tx = exists ? await state.contract.updatePortfolio(cid, hash) : await state.contract.createPortfolio(cid, hash);
    txLink(out, "Transaction envoyée :", tx.hash);
    await tx.wait();
    const done = document.createElement("div");
    done.className = "line ok";
    done.textContent = exists ? "Nouvelle version enregistrée." : "Portfolio créé (événement PortfolioCreated).";
    out.appendChild(done);
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

async function accessAction(kind) {
  const out = $("out-access");
  try {
    requireWallet();
    const recruiter = requireAddress($("in-recruiter").value, "Recruteur");
    if (kind === "check") {
      const ok = await state.contract.isRecruiterAuthorized(state.account, recruiter);
      status(out, ok ? "Recruteur autorisé : true" : "Recruteur non autorisé : false", ok);
      return;
    }
    render(out, kind === "authorize" ? "Autorisation en cours…" : "Révocation en cours…");
    const tx = kind === "authorize" ? await state.contract.authorizeRecruiter(recruiter) : await state.contract.revokeRecruiter(recruiter);
    txLink(out, "Transaction envoyée :", tx.hash);
    await tx.wait();
    const done = document.createElement("div");
    done.className = "line ok";
    done.textContent = kind === "authorize" ? "Accès accordé." : "Accès révoqué.";
    out.appendChild(done);
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

function portfolioLines(p) {
  return [
    ["CID", p[0]],
    ["Hash", p[1]],
    ["Créé le", fmtDate(p[2])],
    ["Mis à jour le", fmtDate(p[3])],
    ["Version", p[4].toString()],
  ];
}

async function showMine() {
  const out = $("out-mine");
  try {
    requireWallet();
    render(out, portfolioLines(await state.contract.getPortfolio(state.account)));
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

// ------------------------------------------------------------------ recruiter
async function loadPortfolio() {
  const out = $("out-load");
  try {
    requireWallet();
    const candidate = requireAddress($("in-candidate").value, "Candidat");
    const p = await state.contract.getPortfolio(candidate);
    const history = await state.contract.getPortfolioHistory(candidate);
    const lines = portfolioLines(p);
    history.forEach((h) => lines.push([`Version ${h[3]}`, `${fmtDate(h[2])} · ${h[0]}`]));
    render(out, lines);
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

async function checkIntegrity(bytes) {
  const out = $("out-integrity");
  const candidate = requireAddress($("in-candidate").value, "Candidat");
  const hash = ethers.keccak256(bytes);
  const valid = await (state.contract || state.readContract).isPortfolioHashValid(candidate, hash);
  state.downloaded = bytes;
  state.downloadedHash = hash;
  out.textContent = "";
  const l1 = document.createElement("div");
  l1.className = "line";
  l1.textContent = `Hash calculé : ${hash}`;
  out.appendChild(l1);
  status(out.appendChild(document.createElement("div")), valid ? "Intégrité confirmée : le hash correspond à la blockchain." : "Intégrité NON confirmée : le fichier a été modifié.", valid);
  $("btn-decrypt").disabled = !valid;
  $("btn-verify-tx").disabled = !state.contract;
}

async function fetchFromIpfs() {
  const out = $("out-integrity");
  try {
    requireWallet();
    const candidate = requireAddress($("in-candidate").value, "Candidat");
    const p = await state.contract.getPortfolio(candidate);
    const base = $("in-gateway").value.trim().replace(/\/?$/, "/");
    render(out, `Téléchargement de ${p[0]}…`);
    const res = await fetch(base + p[0]);
    if (!res.ok) throw new Error(`La passerelle a répondu ${res.status}. Le fichier doit être épinglé en Public sur Pinata.`);
    await checkIntegrity(new Uint8Array(await res.arrayBuffer()));
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

async function useLocalEnc() {
  const out = $("out-integrity");
  try {
    const f = $("in-enc-file").files[0];
    if (!f) return;
    await checkIntegrity(await readFileBytes(f));
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

async function logVerification() {
  const out = $("out-integrity");
  try {
    requireWallet();
    const candidate = requireAddress($("in-candidate").value, "Candidat");
    const tx = await state.contract.verifyPortfolio(candidate, state.downloadedHash);
    txLink(out, "Vérification enregistrée :", tx.hash);
    await tx.wait();
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

async function decryptDossier() {
  const out = $("out-decrypt");
  try {
    if (!state.downloaded) throw new Error("Récupérez d’abord le fichier chiffré.");
    const keyHex = $("in-key").value;
    const plain = await PortfolioCrypto.decryptBytes(state.downloaded, keyHex);
    download(plain, "candidate-dossier-decrypted.zip", "application/zip");
    status(out, "Déchiffrement réussi : candidate-dossier-decrypted.zip téléchargé.", true);
  } catch (e) {
    status(out, errorText(e), false);
  }
}

// ------------------------------------------------------------------ public verification
async function publicVerify() {
  const out = $("out-v");
  try {
    const candidate = requireAddress($("in-v-candidate").value, "Candidat");
    const f = $("in-v-file").files[0];
    if (!f) throw new Error("Choisissez le fichier à vérifier.");
    const hash = ethers.keccak256(await readFileBytes(f));
    const valid = await state.readContract.isPortfolioHashValid(candidate, hash);
    out.textContent = "";
    const l = document.createElement("div");
    l.className = "line";
    l.textContent = `Hash du fichier : ${hash}`;
    out.appendChild(l);
    status(out.appendChild(document.createElement("div")), valid ? "Fichier authentique : hash identique à celui de la blockchain." : "Fichier différent de celui enregistré.", valid);
  } catch (e) {
    render(out, errorText(e), "ko");
  }
}

// ------------------------------------------------------------------ wiring
function init() {
  state.readContract = new ethers.Contract(
    CONFIG.contractAddress,
    window.SECURE_PORTFOLIO_ABI,
    new ethers.JsonRpcProvider(CONFIG.rpc)
  );
  $("st-contract").textContent = CONFIG.contractAddress;
  $("st-contract").href = `${CONFIG.explorer}/address/${CONFIG.contractAddress}`;
  $("in-gateway").value = CONFIG.gateway;

  document.querySelectorAll(".tab").forEach((t) =>
    t.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
      document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + t.dataset.tab));
    })
  );

  $("btn-connect").addEventListener("click", connect);
  $("btn-encrypt").addEventListener("click", encryptDossier);
  $("btn-dl-enc").addEventListener("click", () => state.enc && download(state.enc.file, "candidate-dossier.enc"));
  $("btn-dl-key").addEventListener("click", () => state.enc && download(state.enc.keyHex, "candidate-key.hex", "text/plain"));
  $("btn-register").addEventListener("click", registerPortfolio);
  $("btn-authorize").addEventListener("click", () => accessAction("authorize"));
  $("btn-revoke").addEventListener("click", () => accessAction("revoke"));
  $("btn-check").addEventListener("click", () => accessAction("check"));
  $("btn-mine").addEventListener("click", showMine);
  $("btn-load").addEventListener("click", loadPortfolio);
  $("btn-fetch").addEventListener("click", fetchFromIpfs);
  $("in-enc-file").addEventListener("change", useLocalEnc);
  $("btn-verify-tx").addEventListener("click", logVerification);
  $("btn-decrypt").addEventListener("click", decryptDossier);
  $("in-key-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (f) $("in-key").value = (await f.text()).trim();
  });
  $("btn-v-check").addEventListener("click", publicVerify);

  if (window.ethereum) {
    window.ethereum.on("accountsChanged", () => location.reload());
    window.ethereum.on("chainChanged", () => location.reload());
  }
}

window.addEventListener("DOMContentLoaded", init);
