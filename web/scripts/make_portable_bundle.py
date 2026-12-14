"""
Re-save argus_model.pkl so it loads WITHOUT pyarrow.

The shipped bundle's `background` DataFrame uses pandas' pyarrow-backed `str` dtype for its
column labels, so unpickling it needs pyarrow (~170 MB), which does not fit in a Vercel
function next to scikit-learn. The trained model is not touched: only the column labels of
`background` are converted to a plain object Index.

Run once, in an environment that HAS pyarrow (the one you trained in):
    python scripts/make_portable_bundle.py [in.pkl] [out.pkl]
"""
import sys

import joblib
import pandas as pd

src = sys.argv[1] if len(sys.argv) > 1 else "argus_model.pkl"
dst = sys.argv[2] if len(sys.argv) > 2 else src

bundle = joblib.load(src)
bg = bundle["background"]
bundle["background"] = pd.DataFrame(
    bg.to_numpy(), columns=pd.Index([str(c) for c in bg.columns], dtype=object)
)
joblib.dump(bundle, dst, compress=3)
print(f"wrote {dst}: background columns now {bundle['background'].columns.dtype}")
