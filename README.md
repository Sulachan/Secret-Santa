# Secret Santa 🎄

A mobile-first Christmas Secret Santa web app with falling snow, QR code joining, guaranteed derangement matching (nobody gets their own name and no name is given twice), and interactive 3D flip reveal cards.

**Zero database required** — rooms are hosted directly on the host's phone browser using peer-to-peer WebRTC (**PeerJS**).

## Features

- **Phone-First Christmas Experience**: Optimized for iOS Safari & Android Chrome (`100dvh`, safe-area padding, large touch targets, animated snowfall canvas).
- **Zero-Database Hosting**: The host's phone manages the room locally and connects directly to guests' phones over WebRTC.
- **Simple Flow**:
  1. Tap **Host** on the home screen.
  2. Drag the slider to choose the number of participants (`2–30`) and optionally include yourself.
  3. Show the generated **QR code** — friends scan it on their phones to enter their name and tap **Confirm**.
  4. Once everyone joins, the host screen automatically transitions to the **Draft** screen.
  5. Tap **Draft** — every phone immediately receives a face-down Christmas card and taps to flip and reveal their match privately.
- **Mathematically Guaranteed Fair Draw**: Cryptographically randomized derangement ensures every participant gives to someone else, all names are attributed, and no name is ever assigned twice.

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

No database, Redis, or environment variables needed:

1. Push to GitHub and import the repository at [vercel.com/new](https://vercel.com/new).
2. Click **Deploy** (Next.js is detected automatically).
3. In Vercel **Settings → Deployment Protection**, ensure **Vercel Authentication** is **OFF** so guests scanning the QR code aren't asked to log into Vercel.
