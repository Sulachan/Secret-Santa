# Secret Santa 🎄

A mobile-first Christmas Secret Santa web app with gentle falling snow, QR code room joining, atomic participant management, guaranteed derangement matching (nobody gets their own name and no name is given twice), and interactive 3D flip reveal cards.

Built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Upstash Redis** (with automatic local fallback for zero-setup development).

## Features

- **Phone-First Christmas Experience**: Optimized for iOS Safari & Android Chrome (`100dvh`, safe-area padding, large touch targets, animated snowfall canvas).
- **Simple Host Flow**:
  1. Tap **Host** on the home screen.
  2. Drag the slider to choose the number of participants (`2–30`) and optionally include yourself.
  3. Share the generated **QR code** — participants scan it on their phones to enter their name and confirm.
  4. Once everyone joins, the host screen automatically transitions to the **Draft** screen.
  5. Tap **Draft** — every participant immediately receives a face-down Christmas card on their phone and taps to flip and reveal their match privately.
- **Mathematically Guaranteed Fair Draw**: Cryptographically randomized derangement ensures every participant gives to someone else, all names are attributed, and no name is ever assigned twice.
- **Private Per-Device Tokens**: Each phone receives only its own assignment from the server.

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

To run tests and verify the production build:

```bash
npm test
npm run lint
npm run build
```

## Deploy to Vercel via GitHub

1. **Push this repository to GitHub**:
   ```bash
   git add .
   git commit -m "Initial Secret Santa app"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. **Import into Vercel**:
   - Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
   - Framework Preset is automatically detected as **Next.js** — no build overrides needed.
   - Click **Deploy**.
3. **Connect Upstash Redis (Required for Multi-Phone Production)**:
   - Because Vercel serverless functions are stateless, attach a free Redis store so all phones share the same live room state.
   - In your Vercel project dashboard, open **Storage → Create Database → Upstash for Redis** (free tier).
   - Connect it to your project (Vercel automatically adds `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_URL` & `KV_REST_API_TOKEN`).
   - Trigger a **Redeploy** from the Deployments tab, and you're ready to host!
