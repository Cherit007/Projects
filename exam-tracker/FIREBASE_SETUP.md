# ExamPulse cloud login (Firebase — free Spark plan)

Personalized sync: each Google account gets its own favorites, syllabus ticks, mocks, deprioritized list, docs checklist, and reminders flag.

## 1. Create project (5 minutes)

1. Open [Firebase Console](https://console.firebase.google.com/) → **Add project** (name e.g. `exampulse`).
2. Disable Google Analytics if you want (optional).
3. **Build → Authentication → Get started → Sign-in method → Google → Enable** → save.
4. **Build → Firestore Database → Create database** → Production mode → pick a region (e.g. `asia-south1`).
5. **Firestore → Rules** → paste contents of `firestore.rules` → **Publish**.
   The file uses `match /{document=**}` under each user so **notes, pdfDocs,
   notebooks, questions, attempts** all sync. If you only allow the parent
   `users/{userId}` document, mobile shows “Missing or insufficient permissions”
   on notes.
6. **Project settings → Your apps → Web (`</>`)** → register app `ExamPulse`.
7. Copy the `firebaseConfig` values.

## 2. Authorized domains

Authentication → Settings → Authorized domains — ensure:

- `localhost`
- `cherit007.github.io`

## 3. Local env

```bash
cd exam-tracker
cp .env.example .env.local
# paste VITE_FIREBASE_* values
npm run dev
```

Click **Sign in with Google** in the top bar.

## 4. GitHub Pages deploy secrets

Repo → Settings → Secrets and variables → Actions — add:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

Then re-run the **Deploy ExamPulse to GitHub Pages** workflow (or push a change under `exam-tracker/`).

## How sync works

- Logged out: data stays on-device only (`localStorage` + IndexedDB).
- Sign in: merges then pushes:
  - **Progress + YouTube library / watch % / queues** → `users/{uid}.app`
  - **PDF meta + ink/bookmarks/stickies** → `users/{uid}/pdfDocs/*` (Firestore); **PDF binaries** → Google Drive `ExamPulse/` folder (`drive.file`; Appwrite/Firebase fallback for older docs)
  - **Notes text + YouTube/PDF links** → `users/{uid}/notes/{noteId}`; **note screenshots** → Google Drive `ExamPulse/` (legacy Appwrite paths still download)
  - **YouTube library / watch % / queues** → `users/{uid}.app` (unchanged)
  - **Notebooks** → `users/{uid}/notebooks/{id}`
  - **Practice questions + attempts** → `users/{uid}/questions|attempts` + Storage `qbank/`
  - **Shared Gagan qbank (read-only)** → `catalog/gaganQbank/questions/*` (seeded by Admin script; Practice pulls into IndexedDB when signed in)
- Prep Lab → **Sync all cloud data now** forces a full reconcile (includes catalog pull).
- Re-publish **`firestore.rules`** and **`storage.rules`** after pulling this update (required).
- Sign out: last state remains on this device; other devices keep their last cloud pull until you sign in again.

## 5. Seed the shared Gagan question bank (Admin)

Pack TypeScript under `src/data/gagan*Pack.ts` is **authoring input only**. The website does **not** load those files at runtime.

1. Publish updated `firestore.rules` (catalog read for signed-in users).
2. Create a Firebase service account key (Console → Project settings → Service accounts).
3. From `exam-tracker/`:

```bash
npm install              # installs tsx + firebase-admin (required once after pull)
export FIREBASE_SERVICE_ACCOUNT_PATH=/path/to/serviceAccount.json
npm run seed:qbank:dry   # counts only
npm run seed:qbank       # upserts catalog/gaganQbank/questions
```

4. Sign in on the site → Practice → **Pull bank** (also runs automatically on Practice load / cloud reconcile).
