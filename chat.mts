import { getStore } from "@netlify/blobs";
import type { Config } from "@netlify/functions";

type Msg = { id: string; user: string; text: string; ts: number };
type Typing = Record<string, number>;

const TYPING_WINDOW_MS = 4000;

function cleanRoom(value: string | null): string {
  return (value || "main").slice(0, 40).replace(/[^a-zA-Z0-9_-]/g, "") || "main";
}

export default async (req: Request) => {
  const store = getStore({ name: "chat-rooms", consistency: "strong" });
  const url = new URL(req.url);
  const room = cleanRoom(url.searchParams.get("room"));
  const msgKey = `messages-${room}`;
  const typingKey = `typing-${room}`;

  if (req.method === "GET") {
    const since = Number(url.searchParams.get("since") || 0);
    const me = (url.searchParams.get("user") || "").trim().slice(0, 24);

    const all = ((await store.get(msgKey, { type: "json" })) as Msg[] | null) || [];
    const typingMap = ((await store.get(typingKey, { type: "json" })) as Typing | null) || {};
    const now = Date.now();
    const typing = Object.entries(typingMap)
      .filter(([name, ts]) => name !== me && now - ts < TYPING_WINDOW_MS)
      .map(([name]) => name);

    return Response.json({
      messages: all.filter((m) => m.ts > since),
      typing,
      now,
    });
  }

  if (req.method === "POST") {
    let body: any;
    try {
      body = await req.json();
    } catch {
      return new Response("Bad request", { status: 400 });
    }

    const user = String(body.user || "").trim().slice(0, 24);
    if (!user) return new Response("Bad request", { status: 400 });

    if (body.typing === true) {
      const typingMap = ((await store.get(typingKey, { type: "json" })) as Typing | null) || {};
      typingMap[user] = Date.now();
      await store.setJSON(typingKey, typingMap);
      return Response.json({ ok: true });
    }

    const text = String(body.text || "").trim().slice(0, 500);
    if (!text) return new Response("Bad request", { status: 400 });

    const all = ((await store.get(msgKey, { type: "json" })) as Msg[] | null) || [];
    const msg: Msg = { id: crypto.randomUUID(), user, text, ts: Date.now() };
    all.push(msg);
    await store.setJSON(msgKey, all.slice(-200));

    const typingMap = ((await store.get(typingKey, { type: "json" })) as Typing | null) || {};
    delete typingMap[user];
    await store.setJSON(typingKey, typingMap);

    return Response.json(msg);
  }

  return new Response("Method not allowed", { status: 405 });
};

export const config: Config = { path: "/api/chat" };
