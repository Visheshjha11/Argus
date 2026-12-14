# Deploying `web/` on Vercel (no separate backend)

Vercel project settings: **Root Directory = `web`**, Framework Preset = Other
(`vercel.json` provides install/build/output/routing).

Environment variables: `NASA_API_KEY` (required for the live feed), `ARGUS_PASSWORD`
(password for Dataset/Model tabs), optional `ARGUS_AUTH_SECRET` (random string for signing logins).

`api/index.py` serves every `/api/*` route; the model, dataset and `argus_core.py` it needs are
copied into `backend/` because a Vercel function can only read files inside the Root Directory.
After re-collecting data run `npm run sync:backend`; after retraining also run
`python scripts/make_portable_bundle.py ../argus_model.pkl backend/argus_model.pkl`.
Check `https://<your-app>.vercel.app/api/health` returns `"ok": true`.
