/**
 * Kernel session — connects the mobile shell to a real receipts backend.
 *
 * Before this module, the app's receipts were explicitly "simulated":
 * the log existed so the UI never lied, but nothing real was wired up.
 * KernelSession boots a session against a receipts API
 * (Ed25519-signed, hash-chained: signatures, not blockchain)
 * and issues/verified real receipts for consequential actions.
 *
 * Honest limits: the session needs a reachable backend (baseUrl) and an API
 * key. Without them, the app keeps working with simulated receipts and says
 * so — it never claims a receipt is signed when it isn't.
 */

export interface KernelSessionConfig {
  baseUrl: string; // e.g. https://receipts.example.com  (no trailing slash)
  apiKey: string;
  actor?: string; // who the receipts attribute actions to
}

export interface KernelReceipt {
  id: string;
  kind: string;
  actor: string;
  action: string;
  payload: Record<string, unknown>;
  ts: string;
  prevHash: string | null;
  hash: string;
  sig: string;
  pubkey: string;
}

export class KernelSessionError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "KernelSessionError";
    this.status = status;
  }
}

let sessionCounter = 0;

export class KernelSession {
  readonly sessionId: string;
  readonly bootedAt: number;
  private baseUrl: string;
  private apiKey: string;
  private actor: string;
  private serverPubkey: string | null = null;

  private constructor(cfg: KernelSessionConfig) {
    this.baseUrl = cfg.baseUrl.replace(/\/+$/, "");
    this.apiKey = cfg.apiKey;
    this.actor = cfg.actor || "appless-mobile";
    this.sessionId = `ksess_${Date.now()}_${++sessionCounter}`;
    this.bootedAt = Date.now();
  }

  /** Boot: verifies the backend is reachable and fetches its public key. */
  static async boot(cfg: KernelSessionConfig): Promise<KernelSession> {
    if (!cfg.baseUrl || !cfg.apiKey) {
      throw new KernelSessionError("baseUrl and apiKey are required to boot a kernel session");
    }
    const s = new KernelSession(cfg);
    const res = await fetch(`${s.baseUrl}/v1/pubkey`);
    if (!res.ok) {
      throw new KernelSessionError(`backend unreachable (GET /v1/pubkey -> ${res.status})`, res.status);
    }
    const body = (await res.json()) as { pubkey?: string };
    if (!body.pubkey) throw new KernelSessionError("backend did not return a public key");
    s.serverPubkey = body.pubkey;
    return s;
  }

  get pubkey(): string | null {
    return this.serverPubkey;
  }

  private async authed(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });
    if (res.status === 401) throw new KernelSessionError("unauthorized: bad or revoked API key", 401);
    return res;
  }

  /** Issue a real signed receipt for a consequential action. */
  async issueReceipt(args: {
    kind: string;
    action: string;
    payload?: Record<string, unknown>;
    actor?: string;
  }): Promise<KernelReceipt> {
    const res = await this.authed("/v1/receipts", {
      method: "POST",
      body: JSON.stringify({
        kind: args.kind,
        actor: args.actor || this.actor,
        action: args.action,
        payload: args.payload || {},
      }),
    });
    if (res.status !== 201) {
      throw new KernelSessionError(`issue failed (-> ${res.status})`, res.status);
    }
    return (await res.json()) as KernelReceipt;
  }

  /** Verify a receipt against the backend (signature + chain link). */
  async verifyReceipt(receipt: KernelReceipt): Promise<{ valid: boolean; reason?: string }> {
    const res = await this.authed("/v1/receipts/verify", {
      method: "POST",
      body: JSON.stringify({ receipt }),
    });
    if (!res.ok) throw new KernelSessionError(`verify failed (-> ${res.status})`, res.status);
    return (await res.json()) as { valid: boolean; reason?: string };
  }

  /** Fetch a receipt previously issued in this or any session. */
  async fetchReceipt(id: string): Promise<KernelReceipt | null> {
    const res = await this.authed(`/v1/receipts/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new KernelSessionError(`fetch failed (-> ${res.status})`, res.status);
    return (await res.json()) as KernelReceipt;
  }
}
