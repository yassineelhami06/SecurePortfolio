# SecurePortfolio

Plateforme décentralisée et sécurisée de gestion des portfolios professionnels pour le recrutement.
Atelier 1 · Module **Technologie Blockchain** · ENIAD · Filière Ingénierie réseaux et sécurité informatique · Pr. Mohamed Fartitchou.

Le candidat chiffre son dossier (JSON + PDF) avec **AES-256-GCM**, le stocke sur **IPFS (Pinata)** et enregistre le **CID** et l’empreinte **Keccak-256** sur **zkSync Era Sepolia**. Il autorise ou révoque ensuite des recruteurs grâce à un smart contract. Le recruteur vérifie l’intégrité du fichier avant de le déchiffrer.

## Problème résolu

- falsification des CV, diplômes et certifications ;
- dépendance à un stockage centralisé ;
- accès non autorisé aux données personnelles ;
- absence de gestion transparente des autorisations d’accès.

## Architecture

```
Candidat                                                    Recruteur
   │  1. ZIP du dossier (JSON + PDF)                           │
   │  2. Chiffrement AES-256-GCM (navigateur / Node.js)        │
   │  3. Upload du .enc sur IPFS (Pinata) ──► CID              │
   │  4. Keccak-256 du .enc ──► hash                           │
   │  5. createPortfolio(CID, hash) ──► zkSync Era Sepolia     │
   │  6. authorizeRecruiter(adresse) ───────────────────────►  │
   │                                  7. getPortfolio(candidat) (autorisé)
   │                                  8. Téléchargement du .enc depuis IPFS
   │                                  9. Keccak-256 == hash on-chain ?  (intégrité)
   │                                 10. Déchiffrement avec la clé AES reçue hors chaîne
   │  11. revokeRecruiter(adresse) ─► accès refusé ("Recruiter not authorized")
```

**Principe de sécurité :** la blockchain ne contient que des métadonnées (CID, hash, version, autorisations). Les documents restent chiffrés sur IPFS. La clé AES n’est jamais enregistrée sur la blockchain, sur IPFS ni sur GitHub.

## Technologies

| Technologie | Rôle |
|---|---|
| Solidity 0.8.x | Smart contract |
| Remix IDE | Compilation et déploiement |
| MetaMask | Wallets et signature des transactions |
| zkSync Era Sepolia (chain ID 300) | Réseau de déploiement |
| IPFS / Pinata | Stockage décentralisé des fichiers chiffrés |
| AES-256-GCM | Chiffrement et authenticité des documents |
| Keccak-256 | Vérification de l’intégrité |
| HTML, CSS, JavaScript + Ethers.js v6 | Interface DApp |

## Structure du dépôt

```
SecurePortfolio/
├── contracts/SecurePortfolio.sol   # Smart contract
├── scripts/
│   ├── encrypt.js                  # AES-256-GCM : .zip -> .enc + clé
│   ├── hash-file.js                # Keccak-256 du fichier chiffré
│   └── decrypt.js                  # Déchiffrement (côté recruteur)
├── frontend/                       # DApp (HTML/CSS/JS, sans build)
│   ├── index.html  style.css  app.js  crypto.js  abi.js
├── sample/Candidate_Dossier/       # Dossier de démonstration (données fictives)
├── docs/screenshots/               # Captures d’écran du rapport
├── package.json
└── .gitignore
```

## Smart contract

| Fonction | Rôle |
|---|---|
| `createPortfolio(cid, hash)` | Le candidat enregistre son portfolio (version 1) |
| `updatePortfolio(cid, hash)` | Nouvelle version (l’historique est conservé) |
| `authorizeRecruiter(addr)` / `revokeRecruiter(addr)` | Gestion des accès |
| `isRecruiterAuthorized(candidat, recruteur)` | Lecture de l’autorisation |
| `getPortfolio(candidat)` / `getPortfolioHistory(candidat)` | Lecture réservée au candidat et aux recruteurs autorisés |
| `isPortfolioHashValid(candidat, hash)` | Vérification d’intégrité gratuite (`view`) |
| `verifyPortfolio(candidat, hash)` | Vérification journalisée dans un événement |
| `setPaused(bool)` | Rôle d’administrateur (mise en pause) |

Événements : `PortfolioCreated`, `PortfolioUpdated`, `RecruiterAuthorized`, `RecruiterRevoked`, `PortfolioVerified`, `PausedChanged`.

### Déploiement testé

| Élément | Valeur |
|---|---|
| Réseau | zkSync Era Sepolia (chain ID 300) |
| Adresse du contrat | `0xeE812cB1C0222f6D1A726c3c74F3Cb54276a330e` |
| Explorateur | https://sepolia.explorer.zksync.io/address/0xeE812cB1C0222f6D1A726c3c74F3Cb54276a330e |
| Wallet du candidat | `0xD321C62b771891Ec646993e833359F5b304367f9` |
| Hash de la transaction de déploiement | `0xdd8df7b93f0d653109102d397b208af3c370cf78152f3684bdd124021832479d` |

## Utilisation

### 1. Déployer le contrat (Remix)

1. Ouvrir https://remix.ethereum.org et créer `SecurePortfolio.sol` avec le contenu de `contracts/`.
2. Compiler avec Solidity 0.8.20 ou plus.
3. Dans **Deploy & Run**, choisir **Injected Provider - MetaMask** (réseau zkSync Era Sepolia) puis **Deploy**.
4. Reporter l’adresse du contrat dans `CONFIG.contractAddress` (`frontend/app.js`).

### 2. Chiffrer le dossier et calculer le hash (Node.js)

```bash
npm install
# placer candidate-dossier.zip à la racine du dépôt
npm run encrypt   # -> candidate-dossier.enc + candidate-key.hex
npm run hash      # -> Portfolio hash: 0x...
```

Mettre `candidate-dossier.enc` sur Pinata (réseau **Public**), noter le CID, puis appeler `createPortfolio(CID, hash)`.

### 3. Lancer la DApp

```bash
npm start         # sert le dossier frontend/ (ou ouvrir frontend/index.html via un serveur statique)
```

La DApp a trois espaces :
- **Candidat** : chiffrement, calcul du hash, enregistrement, autorisation et révocation des recruteurs ;
- **Recruteur** : consultation du portfolio, téléchargement IPFS, vérification d’intégrité, déchiffrement ;
- **Vérification publique** : comparer n’importe quel fichier avec le hash on-chain, sans wallet.

Le frontend est statique : il se déploie tel quel sur Vercel ou Netlify (dossier `frontend/`).

### 4. Côté recruteur en ligne de commande

```bash
npm run hash -- recruiter_side/downloaded.enc        # doit égaler le hash on-chain
npm run decrypt -- recruiter_side/downloaded.enc candidate-key.hex recruiter_side/dossier.zip
```

## Scénario de démonstration

| Étape | Acteur | Action | Résultat |
|---|---|---|---|
| 1-2 | Candidat | Créer le JSON et ajouter les PDF | Dossier complet |
| 3 | Candidat | Chiffrer le dossier | `candidate-dossier.enc` |
| 4 | Candidat | Upload sur IPFS | CID obtenu |
| 5 | Candidat | `createPortfolio` | Transaction confirmée |
| 6 | Candidat | `authorizeRecruiter` | `true` |
| 7 | Recruteur | `getPortfolio` | Accès autorisé |
| 8 | Recruteur | Vérification du hash | Intégrité confirmée |
| 9 | Candidat | `revokeRecruiter` | `false` |
| 10 | Recruteur | `getPortfolio` | « Recruiter not authorized » |

Test d’altération : modifier un octet du fichier `.enc` donne un hash différent (`isPortfolioHashValid` renvoie `false`) et le déchiffrement échoue (balise d’authentification GCM invalide).

## Sécurité et limites

- La clé AES est générée localement et ne doit être transmise au recruteur que par un canal sécurisé (hors blockchain et hors IPFS).
- Un fichier **chiffré** peut être public sur IPFS ; sans la clé il est illisible. Ne jamais publier un fichier non chiffré.
- Les contrôles d’accès du contrat protègent les métadonnées, pas le fichier IPFS : la confidentialité repose sur le chiffrement.
- Une fois la clé transmise, la révocation ne peut pas retirer au recruteur ce qu’il a déjà déchiffré. Pour couper l’accès aux futures versions, il faut chiffrer avec une nouvelle clé et appeler `updatePortfolio`.
- Projet pédagogique sur un réseau de test : pas d’audit de sécurité.
- Les données du dossier d’exemple sont fictives.

## Auteur

Yassine El Hami - Walid Zehraoui - Yahya Ouarak · ENIAD · Technologie Blockchain
