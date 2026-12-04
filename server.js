// Duo Chat server for Termux. No dependencies, only Node.js built-ins.
const http = require("http");
const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_FILE = path.join(__dirname, "messages.json");
const TYPING_WINDOW_MS = 4000;
const MAX_PER_ROOM = 200;

let rooms = {};
try {
  rooms = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
} catch (e) {
  rooms = {};
}
const typingByRoom = {};

let saveTimer = null;
function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    fs.writeFile(DATA_FILE, JSON.stringify(rooms), () => {});
  }, 500);
}

function cleanRoom(value) {
  return (value || "main").slice(0, 40).replace(/[^a-zA-Z0-9_-]/g, "") || "main";
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 10000) {
        reject(new Error("too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw || "{}"));
      } catch (e) {
        reject(e);
      }
    });
    req.on("error", reject);
  });
}

async function handleApi(req, res, url) {
  const room = cleanRoom(url.searchParams.get("room"));

  if (req.method === "GET") {
    const since = Number(url.searchParams.get("since") || 0);
    const me = (url.searchParams.get("user") || "").trim().slice(0, 24);
    const all = rooms[room] || [];
    const now = Date.now();
    const typingMap = typingByRoom[room] || {};
    const typing = Object.keys(typingMap).filter(
      (name) => name !== me && now - typingMap[name] < TYPING_WINDOW_MS
    );
    return sendJson(res, 200, { messages: all.filter((m) => m.ts > since), typing, now });
  }

  if (req.method === "POST") {
    let body;
    try {
      body = await readBody(req);
    } catch (e) {
      return sendJson(res, 400, { error: "bad request" });
    }
    const user = String(body.user || "").trim().slice(0, 24);
    if (!user) return sendJson(res, 400, { error: "bad request" });

    if (body.typing === true) {
      typingByRoom[room] = typingByRoom[room] || {};
      typingByRoom[room][user] = Date.now();
      return sendJson(res, 200, { ok: true });
    }

    const text = String(body.text || "").trim().slice(0, 500);
    if (!text) return sendJson(res, 400, { error: "bad request" });

    const list = rooms[room] || [];
    let ts = Date.now();
    if (list.length && ts <= list[list.length - 1].ts) ts = list[list.length - 1].ts + 1;
    const msg = { id: crypto.randomUUID(), user, text, ts };
    list.push(msg);
    rooms[room] = list.slice(-MAX_PER_ROOM);
    if (typingByRoom[room]) delete typingByRoom[room][user];
    saveSoon();
    return sendJson(res, 200, msg);
  }

  sendJson(res, 405, { error: "method not allowed" });
}

const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };

function serveStatic(req, res, url) {
  let rel = url.pathname === "/" ? "/index.html" : url.pathname;
  const full = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!full.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  fs.readFile(full, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end("Not found");
    }
    res.writeHead(200, { "Content-Type": TYPES[path.extname(full)] || "application/octet-stream" });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/chat") {
    handleApi(req, res, url).catch(() => sendJson(res, 500, { error: "server error" }));
  } else {
    serveStatic(req, res, url);
  }
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Duo Chat is running.");
  console.log("On this phone:  http://localhost:" + PORT);
  const nets = os.networkInterfaces();
  Object.keys(nets).forEach((name) => {
    (nets[name] || []).forEach((n) => {
      if (n.family === "IPv4" && !n.internal) {
        console.log("Other phone (same Wi-Fi/hotspot):  http://" + n.address + ":" + PORT);
      }
    });
  });
});
