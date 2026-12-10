# Secret Santa 🎄

A mobile-first Christmas Secret Santa web app with gentle falling snow, guaranteed fair matching (nobody gets their own name and no name is given twice), and private reveal links with a 3D flip card.

**100% stateless — zero database, zero backend, zero login.** Links work permanently across iMessage, WhatsApp, SMS, and any browser.

## How It Works

1. Choose the number of participants (`2–30`) with the slider.
2. Enter everyone's names and tap **Draft & Create Links**.
3. Copy or share each person's private reveal link — matches stay hidden on the organizer's screen so nobody gets spoiled.
4. Each recipient opens their link and taps their face-down Christmas card to flip and reveal who they're gifting to.

## Run Locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

To run tests and verify the production build:

```bash
npm test
npm run lint
npm run build
```

## Deploy to Vercel via GitHub

No database, storage, or environment variables needed:

1. Push to GitHub and import the repo at [vercel.com/new](https://vercel.com/new).
2. Click **Deploy** (Next.js is auto-detected).
3. In Vercel **Settings → Deployment Protection**, ensure **Vercel Authentication** is **OFF** so recipients can open reveal links without logging into Vercel.
