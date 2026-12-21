# Free Hosting, APK & Google Play Store Guide — WhatsApp Order Confirmation

Everything in this repository is pre-configured and ready to deploy cleanly:
- **PWA Manifest & Icons:** `manifest.webmanifest`, `favicon.ico`, `icon.svg`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`, `apple-touch-icon.png`
- **Google Play Feature Graphic:** `public/play-store-feature-1024x500.png` (exact `1024×500`)
- **Public Privacy Policy:** `/privacy.html`
- **TWA Verification File:** `public/.well-known/assetlinks.json`
- **Free Hosting Configs:** `vercel.json`, `netlify.toml`, `firebase.json`, `.firebaserc` (`nice-lexicon-q3x0l`), `.npmrc`

---

## Why `pwabuilder.com` Rejected the AI Studio `ais-pre-...` Link
AI Studio's shared preview link (`ais-pre-...run.app`) sits behind an automatic `/__cookie_check.html` redirect, so automated scanners like **PWABuilder** cannot read `/manifest.webmanifest` or `/sw.js`.

Deploying once to **Vercel**, **Netlify**, or **Firebase Hosting** (all **$0 free**) removes that cookie-check redirect completely and gives you a fast, permanent HTTPS URL.

---

## Step 1: Deploy Free ($0) — Pick One Option

### Option A: Vercel (Easiest, ~2 minutes)
1. Push this project to your free **GitHub** account using the **GitHub** button in AI Studio.
2. Sign in at [https://vercel.com](https://vercel.com) with GitHub → **Add New Project** → select this repo → click **Deploy**.
3. `vercel.json` and `.npmrc` are already configured — you get a clean permanent link like `https://your-app.vercel.app`.

### Option B: Netlify (Also ~2 minutes)
1. Push this project to **GitHub**.
2. Sign in at [https://app.netlify.com](https://app.netlify.com) → **Add new site** → **Import from Git** → select this repo → **Deploy**.
3. `netlify.toml` and `.npmrc` are already configured.

### Option C: Firebase Hosting (`nice-lexicon-q3x0l.web.app`)
Run locally in the project folder:
```bash
npm install
npm run build
npx firebase-tools login
npx firebase-tools deploy --only hosting
```

---

## Step 2: Enable Google Sign-In on Your New Domain (Mandatory)
1. Open [Firebase Console](https://console.firebase.google.com/project/nice-lexicon-q3x0l/authentication/settings).
2. Go to **Authentication → Settings → Authorized domains → Add domain**.
3. Add your new hosting domain (e.g., `your-app.vercel.app` or `your-app.netlify.app` — without `https://`).
   *(If you use Firebase Hosting, `nice-lexicon-q3x0l.web.app` is already authorized automatically.)*

---

## Step 3: Get Your Free Android `.apk` (or Play Store `.aab`)
1. Go to [https://www.pwabuilder.com](https://www.pwabuilder.com).
2. Paste your **new** direct HTTPS URL (from Vercel, Netlify, or Firebase Hosting) and click **Start**.
3. Click **Package for stores → Android → Generate Package**.
4. Fill in:
   - **Package ID:** e.g. `com.yourbrand.orderconfirm`
   - **App name:** `WhatsApp Order Confirmation`
   - **Short name:** `OrderConfirm`
   - **Signing key:** Generate new (save the `.keystore` file and passwords safely!).
5. Download the ZIP:
   - For **free sharing ($0):** Share the `.apk` file via WhatsApp / Google Drive, or upload it to a free Android store (such as Indus Appstore), OR simply share your live HTTPS link and let users tap **Install App** on Chrome/Safari.
   - For **Google Play Store ($25 one-time fee):** Open [Play Console](https://play.google.com/console), upload the `.aab` file, Privacy Policy URL (`https://YOUR-DOMAIN/privacy.html`), icon (`public/pwa-512x512.png`), feature graphic (`public/play-store-feature-1024x500.png`), and 4–6 phone screenshots. Copy your Play Store SHA-256 fingerprint into `public/.well-known/assetlinks.json` and redeploy to hide the browser bar.
