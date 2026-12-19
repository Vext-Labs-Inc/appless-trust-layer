/**
 * KernelSession tests: boot handshake, real receipt issuance, verification,
 * auth failure, and fetch. fetch is mocked — no network.
 */
import { KernelSession, KernelSessionError } from "../src/genos/kernel/session";

const PUBKEY = "-----BEGIN PUBLIC KEY-----\nMOCK\n-----END PUBLIC KEY-----";

const RECEIPT = {
  id: "rct_abc123",
  kind: "action",
  actor: "appless-mobile",
  action: "note.captured",
  payload: { text: "hi" },
  ts: "2026-09-10T00:00:00.000Z",
  prevHash: null,
  hash: "deadbeef",
  sig: "sig",
  pubkey: PUBKEY,
};

function mockFetch(handler: (url: string, init?: RequestInit) => unknown) {
  const g = globalThis as unknown as { fetch: unknown };
  const orig = g.fetch;
  g.fetch = (async (url: string, init?: RequestInit) => handler(url, init)) as unknown;
  return () => {
    g.fetch = orig;
  };
}

function jsonResponse(status: number, body: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

test("boot fetches the server public key", async () => {
  const restore = mockFetch((url) => {
    expect(url).toContain("/v1/pubkey");
    return jsonResponse(200, { pubkey: PUBKEY, alg: "Ed25519" });
  });
  try {
    const s = await KernelSession.boot({ baseUrl: "https://receipts.example.com", apiKey: "k" });
    expect(s.pubkey).toBe(PUBKEY);
    expect(s.sessionId).toMatch(/^ksess_/);
  } finally {
    restore();
  }
});

test("boot fails when baseUrl or apiKey missing", async () => {
  await expect(KernelSession.boot({ baseUrl: "", apiKey: "k" })).rejects.toThrow(KernelSessionError);
});

test("boot fails on unreachable backend", async () => {
  const restore = mockFetch(() => jsonResponse(503, {}));
  try {
    await expect(KernelSession.boot({ baseUrl: "https://receipts.example.com", apiKey: "k" })).rejects.toThrow(
      /unreachable/
    );
  } finally {
    restore();
  }
});

test("issueReceipt sends bearer auth and returns the receipt", async () => {
  const seen: { url: string; auth?: string; body?: string }[] = [];
  const restore = mockFetch((url, init) => {
    seen.push({
      url: url as string,
      auth: (init?.headers as Record<string, string>)?.Authorization,
      body: init?.body as string,
    });
    if ((url as string).endsWith("/v1/pubkey")) return jsonResponse(200, { pubkey: PUBKEY });
    return jsonResponse(201, RECEIPT);
  });
  try {
    const s = await KernelSession.boot({ baseUrl: "https://receipts.example.com/", apiKey: "secret" });
    const r = await s.issueReceipt({ kind: "action", action: "note.captured", payload: { text: "hi" } });
    expect(r.id).toBe("rct_abc123");
    const issue = seen.find((x) => x.url.endsWith("/v1/receipts"));
    expect(issue?.auth).toBe("Bearer secret");
    expect(JSON.parse(issue!.body!).action).toBe("note.captured");
  } finally {
    restore();
  }
});

test("verifyReceipt returns backend verdict", async () => {
  const restore = mockFetch((url) => {
    if ((url as string).endsWith("/v1/pubkey")) return jsonResponse(200, { pubkey: PUBKEY });
    return jsonResponse(200, { valid: true });
  });
  try {
    const s = await KernelSession.boot({ baseUrl: "https://receipts.example.com", apiKey: "k" });
    const v = await s.verifyReceipt(RECEIPT as never);
    expect(v).toEqual({ valid: true });
  } finally {
    restore();
  }
});

test("401 surfaces as unauthorized", async () => {
  const restore = mockFetch((url) => {
    if ((url as string).endsWith("/v1/pubkey")) return jsonResponse(200, { pubkey: PUBKEY });
    return jsonResponse(401, { error: "unauthorized" });
  });
  try {
    const s = await KernelSession.boot({ baseUrl: "https://receipts.example.com", apiKey: "bad" });
    await expect(s.issueReceipt({ kind: "x", action: "y" })).rejects.toThrow(/unauthorized/);
  } finally {
    restore();
  }
});

test("fetchReceipt returns null on 404", async () => {
  const restore = mockFetch((url) => {
    if ((url as string).endsWith("/v1/pubkey")) return jsonResponse(200, { pubkey: PUBKEY });
    return jsonResponse(404, { error: "not-found" });
  });
  try {
    const s = await KernelSession.boot({ baseUrl: "https://receipts.example.com", apiKey: "k" });
    expect(await s.fetchReceipt("rct_nope")).toBeNull();
  } finally {
    restore();
  }
});
