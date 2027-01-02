import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const path = fileURLToPath(new URL("../public/sp-monitor.js", import.meta.url));
const ENDPOINT = "https://status.example.com/api/ingest";

/** Runs the client as a browser script against a stubbed window. */
function browser() {
  const sent: any[] = [];
  const listeners: Record<string, (e: any) => void> = {};
  const original = async (input: string) => {
    if (input.includes("offline")) throw new TypeError("Failed to fetch");
    return { status: input.includes("broken") ? 503 : input.includes("missing") ? 404 : 200 };
  };

  class Xhr {
    status = 0;
    handlers: Record<string, () => void> = {};
    open() {}
    send() {}
    addEventListener(name: string, fn: () => void) {
      this.handlers[name] = fn;
    }
  }

  const window: Record<string, any> = {
    URL,
    TextEncoder,
    setTimeout,
    clearTimeout,
    location: { href: "https://app.example.com/cart?user=1" },
    document: {
      currentScript: {
        src: "https://status.example.com/sp-monitor.js",
        getAttribute: (name: string) => (name === "data-key" ? "spm_test" : null),
      },
      addEventListener() {},
      removeEventListener() {},
    },
    addEventListener: (name: string, fn: (e: any) => void) => (listeners[name] = fn),
    removeEventListener() {},
    XMLHttpRequest: Xhr,
    fetch: async (input: string, options?: { body: string }) => {
      if (input === ENDPOINT) {
        sent.push(JSON.parse(options!.body));
        return { status: 202 };
      }
      return original(input);
    },
  };
  const untouched = window.fetch;
  vm.runInNewContext(readFileSync(path, "utf8"), window);
  return { window, sent, listeners, Xhr, untouched };
}

test("captures errors and failed requests without changing results", async () => {
  const { window, sent, listeners, Xhr, untouched } = browser();

  assert.equal((await window.fetch("/ok")).status, 200);
  assert.equal((await window.fetch("/missing")).status, 404);
  assert.equal((await window.fetch("/broken?token=abc")).status, 503);
  await window.fetch("/broken?token=def");
  await assert.rejects(window.fetch("/offline"), /Failed to fetch/);
  await window.fetch(ENDPOINT, { body: "{}" }); // own traffic
  sent.length = 0;

  const xhr = new Xhr() as any;
  xhr.open("POST", "/xhr");
  xhr.send();
  xhr.status = 500;
  xhr.handlers.loadend();

  listeners.error({ error: new RangeError("boom") });
  listeners.unhandledrejection({ reason: "nope" });
  await window.StatusMonitor.flush();

  assert.equal(sent.length, 1);
  assert.equal(sent[0].key, "spm_test");
  assert.equal(sent[0].requests.total, 6);
  const events = sent[0].events;
  assert.deepEqual(
    events.map((e: any) => [e.type, e.statusCode, e.count]),
    [
      ["request", 503, 2],
      ["request", undefined, 1],
      ["request", 500, 1],
      ["error", undefined, 1],
      ["error", undefined, 1],
    ]
  );
  assert.equal(events[0].url, "https://app.example.com/broken");
  assert.equal(events[3].message, "RangeError: boom");
  assert.equal(events[3].url, "https://app.example.com/cart");

  window.StatusMonitor.close();
  assert.equal(window.fetch, untouched);
});

test("aborts with a reason are not failures, timeouts are", async () => {
  const { window, sent } = browser();
  const reject = (signal: AbortSignal) => window.fetch("/offline", { signal }).catch(() => {});
  const cancelled = new AbortController();
  cancelled.abort("user-cancelled");
  await reject(cancelled.signal);
  const timedOut = new AbortController();
  timedOut.abort(new DOMException("slow", "TimeoutError"));
  await reject(timedOut.signal);
  await window.StatusMonitor.flush();
  assert.equal(sent[0].events.length, 1);
  assert.equal(sent[0].events[0].count, 1);
  window.StatusMonitor.close();
});

test("in-flight keepalive bodies stay within the browser quota", async () => {
  const { window } = browser();
  let bytes = 0;
  let requests = 0;
  // The client captured fetch at init, so start it again with a recording one.
  window.StatusMonitor.close();
  window.fetch = async (_: string, options: { body: string; keepalive?: boolean }) => {
    requests++;
    if (options.keepalive) bytes += Buffer.byteLength(options.body);
    return { status: 202 };
  };
  window.StatusMonitor.init({ key: "spm_test", endpoint: ENDPOINT });
  for (let i = 0; i < 40; i++) {
    const error = new Error(`failure ${i}`);
    error.stack = "x".repeat(4000);
    window.StatusMonitor.captureError(error);
  }
  await window.StatusMonitor.flush();
  assert.ok(requests > 1);
  assert.ok(bytes <= 64 * 1024, String(bytes));
  window.StatusMonitor.close();
});

test("a refused beacon falls back to a request without keepalive", async () => {
  const { window, listeners } = browser();
  window.StatusMonitor.close();
  let beacons = 0;
  const keepalive: boolean[] = [];
  window.navigator = { sendBeacon: () => ++beacons === 1 };
  window.fetch = async (_: string, options: { keepalive?: boolean }) => {
    keepalive.push(!!options.keepalive);
    return { status: 202 };
  };
  window.StatusMonitor.init({ key: "spm_test", endpoint: ENDPOINT });
  for (let i = 0; i < 40; i++) {
    const error = new Error(`failure ${i}`);
    error.stack = "x".repeat(4000);
    window.StatusMonitor.captureError(error);
  }
  listeners.pagehide({});
  assert.ok(keepalive.length > 0);
  assert.ok(keepalive.every((used) => !used));
  window.StatusMonitor.close();
});

test("beforeSend can edit or drop events and never sends them unedited", async () => {
  const { window, sent } = browser();
  window.StatusMonitor.close();
  window.StatusMonitor.init({
    key: "spm_test",
    endpoint: ENDPOINT,
    beforeSend: (event: any) => {
      const what = event.message;
      if (what.includes("drop")) return null;
      if (what.includes("forgot")) return undefined;
      if (what.includes("async")) return Promise.reject(new Error("no"));
      if (what.includes("circular")) return Object.assign(event, { self: event });
      if (what.includes("throws")) {
        event.message = "half edited FAKE-SECRET";
        throw new Error("hook failed");
      }
      window.StatusMonitor.captureError("from inside the hook FAKE-SECRET");
      delete event.stack;
      event.message = what.replace("FAKE-SECRET", "***");
      return event;
    },
  });
  for (const kind of ["drop", "forgot", "async", "circular", "throws", "keep", "keep"]) {
    assert.doesNotThrow(() => window.StatusMonitor.captureError(new Error(`${kind} FAKE-SECRET`)));
  }
  await window.fetch("/broken");
  await window.StatusMonitor.flush();

  assert.ok(!JSON.stringify(sent).includes("FAKE-SECRET"), JSON.stringify(sent));
  assert.deepEqual(
    sent[0].events.map((e: any) => [e.type, e.count, "stack" in e]),
    [
      ["error", 2, false],
      ["request", 1, false],
    ]
  );
  assert.equal(sent[0].events[0].message, "Error: keep ***");
  window.StatusMonitor.close();
});

test("never throws into the host app", async () => {
  const { window } = browser();
  const hostile = {
    get message(): string {
      throw new Error("getter");
    },
  };
  assert.doesNotThrow(() => window.StatusMonitor.captureError(hostile));
  assert.doesNotThrow(() => window.StatusMonitor.init(null));
  await window.StatusMonitor.flush();
  window.StatusMonitor.close();
});

test("large queues are split into bodies under the server limit", async () => {
  const { window, sent } = browser();
  for (let i = 0; i < 40; i++) {
    const error = new Error(`failure ${i}`);
    error.stack = "é".repeat(4000);
    window.StatusMonitor.captureError(error);
  }
  await window.StatusMonitor.flush();
  await window.StatusMonitor.flush(); // one flush sends at most four bodies
  assert.equal(sent.reduce((n, body) => n + body.events.length, 0), 40);
  for (const body of sent) {
    assert.ok(body.events.length <= 30);
    assert.ok(Buffer.byteLength(JSON.stringify(body)) <= 64 * 1024);
  }
  window.StatusMonitor.close();
});

test("Node still crashes on uncaught errors and the crash is reported", async () => {
  const bodies: string[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      bodies.push(body);
      res.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };

  for (const crash of ["throw new Error('sync crash')", "Promise.reject(new Error('async crash'))"]) {
    const script = `require(${JSON.stringify(path)}).init({key:"spm_test",endpoint:"http://127.0.0.1:${port}/api/ingest"});${crash};`;
    const code = await new Promise((resolve) => {
      spawn(process.execPath, ["-e", script], { stdio: "ignore" }).on("exit", resolve);
    });
    assert.equal(code, 1);
  }
  server.close();

  const messages = bodies.map((b) => JSON.parse(b).events[0]);
  assert.deepEqual(
    messages.map((e) => [e.message, e.level]),
    [
      ["Error: sync crash", "fatal"],
      ["Error: async crash", "fatal"],
    ]
  );
});
