# CYBERINTELLIGENCE X

Evidence-centric cybercrime investigation intelligence platform (synthetic demo environment) featuring a frosted-glass interface and a sequential **5-level security barrier**.

## Security Architecture (5-Level Barrier)
1. **Level 1 — Identity & Credentials**: Salted `scrypt` password hashing with progressive lockout after repeated failures.
2. **Level 2 — 2FA / Recovery**: RFC 6238 6-digit TOTP authenticator verification or single-use recovery codes (`CIX-XXXX-XXXX`).
3. **Level 3 — Device Trust**: Browser cryptographic challenge-response (`SHA-256` nonce proof) and trusted workstation tracking.
4. **Level 4 — Clearance PIN**: Independent `scrypt`-hashed 4–6 digit PIN with step-up re-verification for privileged actions.
5. **Level 5 — Policy Attestation**: Final synthetic-data attestation before minting a device-bound signed Bearer session token.

## Local Development

Requirements: **Node.js 22+** and **npm**.

```bash
npm install
cp .env.example .env
# Generate a SESSION_SECRET and paste it into .env:
# openssl rand -hex 32
npm run dev
```

Open `http://localhost:3000`. The first account registered receives **Workspace Admin** permissions.

### Scripts
- `npm run dev` — Start Express API + Vite dev server on port 3000
- `npm run lint` — Type-check with TypeScript (`tsc --noEmit`)
- `npm test` — Run unit tests (`src/lib/forensics.test.ts`)
- `npm run build` — Build frontend bundle into `dist/`

## GitHub Setup & CI

This repository includes `.github/workflows/ci.yml`, which automatically runs type-checking, unit tests, and the production build on every push or pull request to `main` / `master`.

```bash
git init
git add .
git commit -m "Initial commit: CYBERINTELLIGENCE X"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

## Deploying to Vercel

This repository is pre-configured for Vercel with:
- `vercel.json` — Builds the Vite frontend to `dist/`, routes `/api/*` to the serverless function, serves static `/assets/*` directly, and sends SPA routes to `index.html`.
- `api/index.ts` — Serverless Express entrypoint wrapping `server/app.ts` (zero Vite dev dependency).

Steps:
1. Import your GitHub repository in **Vercel** (`Add New... -> Project`).
2. Keep the default Framework Preset (**Vite**), Build Command (`npm run build`), and Output Directory (`dist`).
3. Add Environment Variables in **Project Settings -> Environment Variables**:
   - `SESSION_SECRET`: a random 64-character hex string (`openssl rand -hex 32`)
   - `GEMINI_API_KEY`: optional, only if you add server-side AI API calls later
   - `APP_URL`: your Vercel production URL (e.g., `https://your-project.vercel.app`)
4. Click **Deploy**.

> **Important note on serverless storage:** On local or persistent Node hosts, accounts and case data persist to `.data/store.json`. On Vercel's read-only serverless filesystem, the demo store writes to temporary `/tmp` storage, which resets across cold starts and isn't shared across concurrent serverless instances. For durable multi-user production data on Vercel, connect a hosted database (e.g., PostgreSQL or Firestore).
