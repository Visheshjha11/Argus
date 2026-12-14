// Copies the backend files that live in the repo root into web/backend/ for the Vercel function.
// Run after re-collecting data or retraining:  npm run sync:backend
// argus_model.pkl is NOT copied: after training, run
//   python scripts/make_portable_bundle.py ../argus_model.pkl backend/argus_model.pkl
// so the bundled model loads without pyarrow.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = join(web, "..");
mkdirSync(join(web, "backend"), { recursive: true });
for (const f of ["argus_core.py", "argus_metrics.json", "argus_tree.png", "nasa_neo_dataset.csv"]) {
  copyFileSync(join(root, f), join(web, "backend", f));
  console.log("copied", f);
}
