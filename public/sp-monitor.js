/*!
 * sp-monitor: error and failed-request reporting for your status page.
 * Browser: <script src="https://STATUS_HOST/sp-monitor.js" data-key="spm_..."></script>
 * Node 18+: require("./sp-monitor.js").init({ key: "spm_...", endpoint: "https://STATUS_HOST/api/ingest" })
 * init() also takes beforeSend(event): change and return the event, or return null to drop it.
 * No dependencies. It must never throw into, or change the behavior of, the host app.
 */
(function (root) {
  "use strict";

  var MAX_QUEUE = 100;
  var MAX_BATCH = 30;
  var MAX_BYTES = 60000;
  // Browsers allow 64 KiB of keepalive bodies in flight, shared with the host app.
  var KEEPALIVE_BYTES = 32000;
  var KEEPALIVE_UNLOAD_BYTES = 60000;
  var SEND_DELAY = 10000;
  var TOTALS_DELAY = 30000;

  var script = root.document && root.document.currentScript;
  var isNode = !root.document && !!(root.process && root.process.versions && root.process.versions.node);
  var state = null;

  function safe(fn) {
    return function () {
      try {
        return fn.apply(this, arguments);
      } catch (e) {
        /* monitoring must never break the host app */
      }
    };
  }

  function text(value, max) {
    return String(value === undefined || value === null ? "" : value).slice(0, max);
  }

  function absoluteUrl(url) {
    try {
      return new root.URL(String(url), root.location && root.location.href).href;
    } catch (e) {
      return String(url);
    }
  }

  function bareUrl(url) {
    return text(url, 1000).split(/[?#]/)[0].replace(/\/\/[^/@]*@/, "//").slice(0, 500);
  }

  function isOwn(url) {
    return bareUrl(absoluteUrl(url)) === state.ownUrl;
  }

  function byteLength(value) {
    return root.TextEncoder ? new root.TextEncoder().encode(value).length : value.length * 3;
  }

  /**
   * Lets the app edit or drop an event. Anything but a plain, serializable result
   * drops it, so a broken hook never sends unedited data.
   */
  function applyBeforeSend(event) {
    var hook = state.beforeSend;
    if (hook === undefined) return event;
    if (state.inHook) return null; // an error captured by the hook itself
    state.inHook = true;
    var current = state;
    try {
      var result = hook(event);
      if (result && typeof result.then === "function") {
        result.then(function () {}, function () {}); // async hooks are not supported
        return null;
      }
      return result && typeof result === "object" ? JSON.parse(JSON.stringify(result)) : null;
    } catch (e) {
      return null;
    } finally {
      current.inHook = false;
    }
  }

  function enqueue(event) {
    event = applyBeforeSend(event);
    if (!event || !state) return;
    event.timestamp = Date.now();
    var signature = [event.type, event.message, event.method, event.statusCode, event.url, event.stack].join("|");
    for (var i = 0; i < state.queue.length; i++) {
      if (state.queue[i].signature === signature) {
        state.queue[i].event.count += 1;
        return;
      }
    }
    if (state.queue.length >= MAX_QUEUE) return;
    event.count = 1;
    state.queue.push({ signature: signature, event: event });
    schedule(SEND_DELAY);
  }

  function schedule(delay) {
    if (!state) return;
    var due = Date.now() + delay;
    if (state.timer !== null) {
      if (state.due <= due) return;
      root.clearTimeout(state.timer);
    }
    state.due = due;
    state.timer = root.setTimeout(safe(flush), delay);
    if (state.timer && state.timer.unref) state.timer.unref();
  }

  /** Removes one request body's worth of data from the queue. */
  function takeBatch() {
    if (!state.queue.length && !state.total) return null;
    var payload = {
      key: state.key,
      environment: state.environment,
      release: state.release,
      events: [],
      requests: { total: state.total }
    };
    state.total = 0;
    var size = byteLength(JSON.stringify(payload));
    while (state.queue.length && payload.events.length < MAX_BATCH) {
      var next = state.queue[0].event;
      var length = byteLength(JSON.stringify(next)) + 1;
      if (size + length > MAX_BYTES && payload.events.length) break;
      state.queue.shift();
      payload.events.push(next);
      size += length;
    }
    return JSON.stringify(payload);
  }

  /** Sends what is queued. Failed sends are dropped so errors cannot pile up. */
  function flush() {
    if (!state) return Promise.resolve();
    if (state.timer !== null) {
      root.clearTimeout(state.timer);
      state.timer = null;
    }
    var sends = [];
    var body;
    while (sends.length < 4 && (body = takeBatch())) sends.push(send(body));
    if (state.queue.length) schedule(SEND_DELAY); // the rest goes out next time
    return Promise.all(sends).then(function () {});
  }

  /** A keepaliveLimit of 0 sends without keepalive. */
  function send(body, keepaliveLimit) {
    var ignore = function () {};
    try {
      // text/plain keeps this a simple request, with no CORS preflight.
      var options = {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: body,
        credentials: "omit"
      };
      var current = state;
      var size = byteLength(body);
      // Over the limit the request still goes out, it just cannot outlive the page.
      if (!isNode && current.inFlight + size <= (keepaliveLimit === undefined ? KEEPALIVE_BYTES : keepaliveLimit)) {
        options.keepalive = true;
        current.inFlight += size;
        ignore = function () {
          current.inFlight -= size;
        };
      }
      if (root.AbortSignal && root.AbortSignal.timeout) options.signal = root.AbortSignal.timeout(5000);
      return state.fetch.call(root, state.endpoint, options).then(ignore, ignore);
    } catch (e) {
      ignore();
      return Promise.resolve();
    }
  }

  function flushOnHide() {
    if (!state) return;
    var body;
    var tries = 0;
    var limit = KEEPALIVE_UNLOAD_BYTES;
    while (tries++ < 4 && (body = takeBatch())) {
      if (root.navigator && root.navigator.sendBeacon) {
        if (root.navigator.sendBeacon(state.endpoint, body)) continue;
        // Refused means the quota is used up, so keepalive would be rejected too.
        // The page is usually only hidden, and an ordinary request still arrives.
        limit = 0;
      }
      send(body, limit);
    }
  }

  /** A crashing Node process cannot finish async work, so send from a child process. */
  function flushBeforeCrash() {
    var load = root.process.getBuiltinModule || (typeof require === "function" ? require : null);
    if (!load) return;
    var childProcess = load("node:child_process");
    var body = takeBatch();
    if (!body) return;
    var code =
      "let b='';process.stdin.on('data',d=>b+=d).on('end',()=>" +
      "fetch(process.argv[1],{method:'POST',headers:{'Content-Type':'text/plain'},body:b," +
      "signal:AbortSignal.timeout(2000)}).catch(()=>{}))";
    childProcess.spawnSync(root.process.execPath, ["-e", code, state.endpoint], {
      input: body,
      timeout: 3000,
      stdio: ["pipe", "ignore", "ignore"],
      windowsHide: true
    });
  }

  function errorEvent(error, extra) {
    var isError = error && typeof error === "object";
    var name = isError && error.name ? error.name + ": " : "";
    var event = {
      type: "error",
      level: "error",
      message: text(name + (isError && error.message !== undefined ? error.message : error), 500),
      stack: text(isError && error.stack, 4000),
      url: root.location ? bareUrl(root.location.href) : ""
    };
    for (var key in extra || {}) event[key] = extra[key];
    return event;
  }

  function recordRequest(method, url, status, error) {
    if (!state) return;
    state.total += 1;
    var failed = error !== undefined || status === 0 || status >= 500 || (state.include4xx && status >= 400);
    if (!failed) {
      schedule(TOTALS_DELAY);
      return;
    }
    var target = bareUrl(absoluteUrl(url));
    var verb = text(method || "GET", 10).toUpperCase();
    enqueue({
      type: "request",
      level: "error",
      method: verb,
      url: target,
      statusCode: status || undefined,
      message: text(verb + " " + target + (status ? " returned " + status : " failed (network error)"), 500)
    });
  }

  function patchFetch() {
    var original = root.fetch;
    if (typeof original !== "function") return;
    var wrapped = function (input, init) {
      var context = this === undefined ? root : this;
      var request = null;
      var signal = null;
      try {
        signal = (init && init.signal) || (input && input.signal);
        var url = typeof input === "string" || !input.url ? String(input) : input.url;
        if (state && !isOwn(url)) {
          request = { url: url, method: (init && init.method) || (input && input.method) || "GET" };
        }
      } catch (e) {
        request = null;
      }
      var result;
      // A fetch polyfill built on Node's http must not have its request counted twice.
      var current = request && state;
      if (current) current.inFetch += 1;
      try {
        result = original.apply(context, arguments);
      } finally {
        if (current) current.inFetch -= 1;
      }
      if (!request) return result;
      return result.then(
        function (response) {
          safe(recordRequest)(request.method, request.url, response.status);
          return response;
        },
        function (error) {
          // Cancelled by the app itself: not a failure.
          // abort(reason) rejects with the reason, so ask the signal too. Timeouts still count.
          var timedOut =
            (error && error.name === "TimeoutError") ||
            (signal && signal.reason && signal.reason.name === "TimeoutError");
          var cancelled = (error && error.name === "AbortError") || (signal && signal.aborted && !timedOut);
          if (!cancelled) safe(recordRequest)(request.method, request.url, 0, error);
          throw error;
        }
      );
    };
    root.fetch = wrapped;
    state.undo.push(function () {
      if (root.fetch === wrapped) root.fetch = original;
    });
  }

  function patchXhr() {
    var proto = root.XMLHttpRequest && root.XMLHttpRequest.prototype;
    if (!proto) return;
    var open = proto.open;
    var send_ = proto.send;
    var wrappedOpen = function (method, url) {
      try {
        this.__spm = { method: method, url: String(url), aborted: false, listening: this.__spm && this.__spm.listening };
      } catch (e) {
        /* ignore */
      }
      return open.apply(this, arguments);
    };
    var wrappedSend = function () {
      try {
        var xhr = this;
        if (state && xhr.__spm && !xhr.__spm.listening && !isOwn(xhr.__spm.url)) {
          xhr.__spm.listening = true;
          xhr.addEventListener("abort", function () {
            xhr.__spm.aborted = true;
          });
          xhr.addEventListener(
            "loadend",
            safe(function () {
              if (state && !xhr.__spm.aborted && !isOwn(xhr.__spm.url)) {
                recordRequest(xhr.__spm.method, xhr.__spm.url, xhr.status);
              }
            })
          );
        }
      } catch (e) {
        /* ignore */
      }
      return send_.apply(this, arguments);
    };
    proto.open = wrappedOpen;
    proto.send = wrappedSend;
    state.undo.push(function () {
      if (proto.open === wrappedOpen) proto.open = open;
      if (proto.send === wrappedSend) proto.send = send_;
    });
  }

  function listen(target, name, handler) {
    var wrapped = safe(handler);
    target.addEventListener(name, wrapped);
    state.undo.push(function () {
      target.removeEventListener(name, wrapped);
    });
  }

  function watchBrowser() {
    if (!root.addEventListener) return;
    listen(root, "error", function (e) {
      if (!e.error && !e.message) return;
      enqueue(errorEvent(e.error || e.message));
    });
    listen(root, "unhandledrejection", function (e) {
      enqueue(errorEvent(e.reason, { message: text("Unhandled rejection: " + ((e.reason && e.reason.message) || e.reason), 500) }));
    });
    listen(root, "pagehide", flushOnHide);
    if (root.document && root.document.addEventListener) {
      listen(root.document, "visibilitychange", function () {
        if (root.document.visibilityState === "hidden") flushOnHide();
      });
    }
  }

  /** The URL a ClientRequest is sending to. */
  function clientUrl(req) {
    var path = String(req.path);
    if (/^https?:\/\//i.test(path)) return absoluteUrl(path); // sent through a proxy
    var host = req.getHeader("host");
    if (!host) host = String(req.host).indexOf(":") < 0 ? req.host : "[" + req.host + "]";
    return absoluteUrl(req.protocol + "//" + host + (path.charAt(0) === "/" ? path : "/" + path));
  }

  /**
   * Watches a request through its emit method. Adding listeners instead would change
   * behavior: unread responses would stall and unhandled errors would be swallowed.
   */
  function observeRequest(req) {
    var url = clientUrl(req);
    if (isOwn(url)) return;
    var done = false;
    var cancelled = false;
    var timedOut = false;
    var emit = req.emit;
    var destroy = req.destroy;

    function record(status, error) {
      if (done) return;
      done = true;
      recordRequest(req.method, url, status, error);
    }

    var observe = safe(function (name, value) {
      if (name === "response" || name === "connect") record(value.statusCode);
      else if (name === "upgrade") record(101);
      else if (name === "timeout") timedOut = true;
      else if (name === "error") {
        var timeout =
          timedOut || (value && (value.name === "TimeoutError" || (value.cause && value.cause.name === "TimeoutError")));
        if (timeout || !(cancelled || (value && value.name === "AbortError"))) record(0, value);
        else done = true;
      } else if (name === "close" && timedOut) record(0, true);
    });

    req.emit = function (name, value) {
      observe(name, value);
      return emit.apply(this, arguments);
    };
    // abort() and destroy() without an error are cancellations. With an error, such as
    // from the app's own timeout timer, it is a failure unless the error says cancelled.
    // An AbortSignal arrives as an AbortError, which the error handler above skips.
    req.destroy = function (error) {
      if (!error || error.name === "CanceledError" || error.code === "ERR_CANCELED") cancelled = true;
      return destroy.apply(this, arguments);
    };
  }

  /** Covers Node's http and https modules. Built-in fetch does not go through them. */
  function patchHttp() {
    var load = root.process.getBuiltinModule || (typeof require === "function" ? require : null);
    if (!load) return;
    var owner = state;
    var sync = function () {
      load("node:module").syncBuiltinESMExports(); // for `import { get } from "node:http"`
    };

    function patch(target, name) {
      var original = target[name];
      var wrapped = function () {
        var req = original.apply(this, arguments);
        if (state === owner && !owner.inFetch) safe(observeRequest)(req);
        return req;
      };
      Object.getOwnPropertySymbols(original).forEach(function (symbol) {
        wrapped[symbol] = original[symbol]; // such as util.promisify.custom
      });
      target[name] = wrapped;
      owner.undo.push(function () {
        if (target[name] === wrapped) target[name] = original;
        sync();
      });
    }

    ["node:http", "node:https"].forEach(function (id) {
      var target = load(id);
      patch(target, "request");
      patch(target, "get");
    });
    sync();
  }

  function watchNode() {
    safe(patchHttp)();
    var process = root.process;
    // The monitor event only observes: Node still crashes, or calls your handler, as before.
    var onException = safe(function (error) {
      enqueue(errorEvent(error, { level: "fatal" }));
      if (process.listenerCount("uncaughtException") === 0) flushBeforeCrash();
      else flush();
    });
    var onBeforeExit = safe(function () {
      if (state && (state.queue.length || state.total)) flush();
    });
    process.on("uncaughtExceptionMonitor", onException);
    process.on("beforeExit", onBeforeExit);
    state.undo.push(function () {
      process.removeListener("uncaughtExceptionMonitor", onException);
      process.removeListener("beforeExit", onBeforeExit);
    });
  }

  var api = {
    init: safe(function (options) {
      if (state || !options || !options.key || typeof root.fetch !== "function") return;
      var endpoint = options.endpoint;
      if (!endpoint && script && script.src) endpoint = new root.URL("/api/ingest", script.src).href;
      if (!endpoint) return;
      state = {
        key: options.key,
        endpoint: absoluteUrl(endpoint),
        environment: options.environment,
        release: options.release,
        include4xx: !!options.include4xx,
        beforeSend: options.beforeSend,
        inHook: false,
        inFetch: 0,
        fetch: root.fetch,
        queue: [],
        total: 0,
        inFlight: 0,
        timer: null,
        due: 0,
        undo: []
      };
      state.ownUrl = bareUrl(state.endpoint);
      safe(patchFetch)();
      safe(patchXhr)();
      safe(isNode ? watchNode : watchBrowser)();
    }),
    captureError: safe(function (error, extra) {
      if (state) enqueue(errorEvent(error, extra));
    }),
    flush: function () {
      try {
        return flush();
      } catch (e) {
        return Promise.resolve();
      }
    },
    close: safe(function () {
      if (!state) return;
      if (state.timer !== null) root.clearTimeout(state.timer);
      state.undo.forEach(function (undo) {
        safe(undo)();
      });
      state = null;
    })
  };

  root.StatusMonitor = api;
  if (typeof module === "object" && module && module.exports) module.exports = api;

  if (script && script.getAttribute("data-key")) {
    api.init({
      key: script.getAttribute("data-key"),
      endpoint: script.getAttribute("data-endpoint"),
      environment: script.getAttribute("data-environment") || undefined,
      release: script.getAttribute("data-release") || undefined,
      include4xx: script.getAttribute("data-include-4xx") === "true"
    });
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
