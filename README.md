# Strength 5x5

Offline-first PWA (Vue 3 + Vite) for logging and analysing 5x5 strength training on iPhone.
All data stays on the device (IndexedDB); export/import JSON backups in Settings.

## Develop

```sh
npm install
npm run dev          # http://localhost:5173
npm run dev -- --host  # open from your iPhone on the same Wi-Fi (no service worker over plain http)
npm test             # unit, data-layer and component render tests (Vitest)
npm run test:e2e     # Playwright UI tests on the production build (iPhone WebKit + Android Chromium)
npm run test:e2e:ui  # same, in Playwright's interactive UI
npm run build        # type-check + production build into dist/
npm run icons        # regenerate public/icons
```

## Deploy (Firebase Hosting)

Hosted on Firebase Hosting (free Spark plan). Only static hosting is used: no backend, no database.
The project ID is in `.firebaserc`, and caching and security headers are in `firebase.json`.

```sh
npx firebase login       # once, opens the browser
npm run deploy           # unit tests + build + deploy to https://<project-id>.web.app
npm run deploy:preview   # temporary preview URL (7 days), to try on the phone before going live
npm run test:e2e:live    # run the Playwright suite against the live site
```

**Install on iPhone:** open the URL in Safari → Share → **Add to Home Screen**, then start it from the home screen.
It works offline after the first load.

**Updates:** the service worker auto-updates. After a deploy, the installed app loads the new version the
next time it's opened (occasionally it takes a second launch).

**Your data isn't synced:** it lives only on the phone. Deleting the app or clearing Safari data erases it,
so use Settings → Export backup regularly. Backups include the food log, foods, recipes and weigh-ins (backup
version 2). Importing an older version 1 file restores training data and keeps the current food data.

`dist/` is a plain static site with relative paths, so any other HTTPS host works too.

## Monitoring & alerts

The project is on Firebase's free **Spark plan**, which **can't create costs**. The only risk is unusual
traffic using up the 10 GB/month transfer quota. Hosting then stops serving until next month, though installed
apps keep working offline. Two Google Cloud Monitoring alert policies email you early:

| Policy | Fires when | File |
|---|---|---|
| Traffic spike | > 25 MB served within 1 hour | `monitoring/hosting-traffic-spike.json` |
| Monthly transfer | > 1 GB served this month (10% of quota) | `monitoring/hosting-monthly-transfer.json` |

Normal personal use is about 1 MB per fresh install and a few MB per month. Each alert email explains what to do.

```sh
gcloud auth login        # once (in a normal terminal), same Google account as Firebase
npm run alerts:setup     # create/update the email channel + all policies in monitoring/ (idempotent)
ALERT_EMAIL=other@example.com npm run alerts:setup   # notify a different address
```

To change a threshold, edit `thresholdValue` (in bytes) in the JSON and re-run `npm run alerts:setup`.
To see active alerts, go to Google Cloud console → Monitoring → Alerting (project `strength-5x5-8t7i`).

## How it works

- **Progression** (`src/domain/progression.ts`): all sets completed → +increment (2.5 kg, deadlift 5 kg);
  missed reps → repeat weight; 3 failed sessions in a row → −10%. Based on the weight actually lifted,
  so manual changes carry forward.
- **Mesocycles** (`src/domain/mesocycle.ts`): default 6 weeks, the last one a deload week (−10% weight, 3 sets).
- **Readiness** (`src/domain/fatigue.ts`): acute:chronic workload ratio, recent failures, RPE, rest days.
- **Recommendations** (`src/domain/recommendations.ts`): next workout, weights with reasons, stall/deload advice.
- **Nutrition** (`src/domain/nutrition.ts`, Food tab): log foods by weight, saved recipes (the cooked weight
  turns raw ingredient totals into per-100 g values of the finished dish), quick-add kcal, copy a meal from
  yesterday, and daily weigh-ins. Each entry stores a snapshot of its nutrients, so editing a food never rewrites history.
- **Food data**: your own foods plus Open Food Facts (barcode scan and name search, online). A product is saved
  locally the first time you use it, so it works offline afterwards. iOS Safari has no `BarcodeDetector`, so the
  zxing-wasm ponyfill is lazy-loaded; its `.wasm` is bundled and precached, not fetched from a CDN.
- **Calorie target**: the weight trend is a daily exponential moving average of weigh-ins plus the bodyweight
  logged after workouts. Maintenance starts from Mifflin-St Jeor × activity. After 7+ logged days it blends in
  the measured value: average intake − trend slope × 7700 kcal/kg over the last 4 weeks, fully trusted after
  21 days and clamped to ±30% of the formula. Target = maintenance − planned loss (capped at 1% of bodyweight
  per week), never below BMR or 1,200/1,500 kcal. Protein is set per kg, fat as a share of calories, carbs fill the rest.
- **Rest timer**: timestamp-based and stored with the session, so it stays correct after locking the phone or killing the app.
