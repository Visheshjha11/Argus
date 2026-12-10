import { FormEvent, ReactNode, useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { login, verifySession } from "../api";

interface Props {
  /** Shown above the form, for example "Dataset". */
  section: string;
  children: ReactNode;
}

/** Holds a section back until the visitor has entered the password. The server enforces it too. */
export function AuthGate({ section, children }: Props) {
  const [state, setState] = useState<"checking" | "locked" | "open">("checking");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    void verifySession()
      .then((ok) => live && setState(ok ? "open" : "locked"))
      .catch(() => live && setState("locked"));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const lock = () => setState("locked");
    window.addEventListener("argus:auth-expired", lock);
    return () => window.removeEventListener("argus:auth-expired", lock);
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(password);
      setState("open");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
      setPassword("");
    } finally {
      setBusy(false);
    }
  };

  if (state === "open") return <>{children}</>;
  if (state === "checking") return <div className="gate" aria-busy="true" />;

  return (
    <section className="gate" aria-label={`${section} is password protected`}>
      <form className="gate-card" onSubmit={submit}>
        <Lock size={20} aria-hidden="true" />
        <h2 className="gate-title">{section}</h2>
        <p className="gate-copy">This section is protected. Enter the password to continue.</p>
        <label className="sr-only" htmlFor="gate-password">
          Password
        </label>
        <input
          id="gate-password"
          type="password"
          className="gate-input"
          placeholder="Password"
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "gate-error" : undefined}
        />
        {error && (
          <p id="gate-error" className="gate-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="gate-btn" disabled={!password || busy}>
          {busy ? "Checking" : "Unlock"}
        </button>
      </form>
    </section>
  );
}
