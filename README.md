# INTERCOOLER & SERVICE

BNB Smart Chain (BSC Mainnet) trading studio, BEP-20 marketplace, task earning platform, and multi-role account dashboard built with **Astro 5**, **React 19**, **Tailwind CSS**, **Firebase Auth**, **Reown WalletConnect**, and **Cloudflare Pages**.

---

## Tech Stack
- **Framework**: Astro 5 (`output: 'server'`) + React 19 (`client:only="react"` islands)
- **Adapter**: `@astrojs/cloudflare` (`dist/` build output)
- **Web3 & Wallet**: MetaMask (EIP-6963 / `window.ethereum`) + Reown WalletConnect (`VITE_WALLET_CONNECT_PROJECT_ID`) on BNB Smart Chain Mainnet (Chain ID 56)
- **Authentication**: Firebase Auth
- **Media & Location**: Cloudinary signed uploads & Google Maps Platform Geocoding / Maps JS API

---

## Environment Variables
Configure the following variables in Cloudflare Pages (**Settings -> Environment variables**):

### Required Public Client Variables (Text)
- `VITE_WALLET_CONNECT_PROJECT_ID` — Reown WalletConnect Project ID (domain allowlist must include `intercooler-service.pages.dev` at `cloud.reown.com`)
- `PUBLIC_BNB_CHAIN_ID` — `56`
- `PUBLIC_BNB_RECEIVING_WALLET` — Treasury BSC receiving wallet address (`0x...`)
- `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`
- `VITE_GOOGLE_MAPS_API_KEY`

### Server Configuration
- `BNB_RPC_URL` — `https://bsc-dataseed.binance.org/`
- `ADMIN_EMAILS` — Admin account email(s)
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`

---

## Build & Local Development
```bash
npm install
npm run dev     # Starts local Astro + SQLite dev server on http://localhost:3000
npm run build   # Builds production Astro + Cloudflare Pages output into ./dist
```
