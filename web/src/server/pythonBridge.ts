import { ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(__dirname, "../..");
const WORKER_SCRIPT = path.resolve(WEB_ROOT, "python/argus_worker.py");
const ARGUS_ROOT = path.resolve(WEB_ROOT, "..");

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export class PythonInferenceBridge {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingRequest>();
  private nextId = 1;
  private pythonCmd: string;

  constructor(pythonCmd = process.env.ARGUS_PYTHON || "python") {
    this.pythonCmd = pythonCmd;
  }

  private ensureStarted(): Promise<void> {
    if (this.readyPromise) {
      return this.readyPromise;
    }

    this.readyPromise = new Promise<void>((resolve, reject) => {
      const child = spawn(this.pythonCmd, ["-u", WORKER_SCRIPT], {
        cwd: ARGUS_ROOT,
        stdio: ["pipe", "pipe", "pipe"],
      });
      this.proc = child;

      let settledReady = false;
      const stderrChunks: string[] = [];

      const startupTimer = setTimeout(() => {
        if (!settledReady) {
          settledReady = true;
          this.resetWorker(new Error("Timed out starting Argus Python worker."));
          reject(new Error("Timed out starting Argus Python worker."));
        }
      }, 45_000);

      const rl = readline.createInterface({ input: child.stdout });

      rl.on("line", (line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        let msg: { event?: string; id?: string; ok?: boolean; data?: unknown; error?: string };
        try {
          msg = JSON.parse(trimmed);
        } catch {
          return;
        }

        if (msg.event === "ready") {
          if (!settledReady) {
            settledReady = true;
            clearTimeout(startupTimer);
            resolve();
          }
          return;
        }

        if (msg.id && this.pending.has(msg.id)) {
          const req = this.pending.get(msg.id)!;
          this.pending.delete(msg.id);
          clearTimeout(req.timer);
          if (msg.ok) {
            req.resolve(msg.data);
          } else {
            req.reject(new Error(msg.error || "Python worker error"));
          }
        }
      });

      child.stderr.on("data", (chunk: Buffer) => {
        const text = chunk.toString("utf8");
        stderrChunks.push(text);
        if (stderrChunks.length > 25) stderrChunks.shift();
      });

      child.on("exit", (code, signal) => {
        clearTimeout(startupTimer);
        const detail = stderrChunks.join("").trim();
        const err = new Error(
          `Argus Python worker exited (code=${code}, signal=${signal})${detail ? `: ${detail}` : ""}`
        );
        if (!settledReady) {
          settledReady = true;
          reject(err);
        }
        this.resetWorker(err);
      });

      child.on("error", (err) => {
        clearTimeout(startupTimer);
        if (!settledReady) {
          settledReady = true;
          reject(err);
        }
        this.resetWorker(err);
      });
    });

    return this.readyPromise;
  }

  private resetWorker(err: Error): void {
    this.proc = null;
    this.readyPromise = null;
    for (const [id, req] of this.pending.entries()) {
      clearTimeout(req.timer);
      req.reject(err);
      this.pending.delete(id);
    }
  }

  async call<T>(action: string, payload: Record<string, unknown> = {}, timeoutMs = 30_000): Promise<T> {
    await this.ensureStarted();
    if (!this.proc || !this.proc.stdin.writable) {
      throw new Error("Python worker is not writable.");
    }

    const id = String(this.nextId++);
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Python worker timed out on action "${action}".`));
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (val) => resolve(val as T),
        reject,
        timer,
      });

      const line = JSON.stringify({ id, action, payload }) + "\n";
      this.proc!.stdin.write(line, "utf8");
    });
  }

  dispose(): void {
    if (this.proc) {
      this.proc.kill();
      this.proc = null;
    }
    this.readyPromise = null;
  }
}
