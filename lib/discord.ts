// Thin Discord REST client. No gateway, no database: the bot's DM channel
// with the coach *is* the inbox, and a ✅ reaction from the bot means "handled".

const API = process.env.DISCORD_API_BASE || "https://discord.com/api/v10";
export const HANDLED_EMOJI = "✅";

export type DiscordMessage = {
  id: string;
  timestamp: string;
  content: string;
  author: { id: string; bot?: boolean };
  message_snapshots?: {
    message: {
      content?: string;
      timestamp?: string;
      attachments?: { filename: string }[];
      embeds?: { title?: string; description?: string }[];
    };
  }[];
  reactions?: { emoji: { name: string | null }; me: boolean }[];
};

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var ${name}`);
  return v;
}

async function discord(path: string, init: RequestInit = {}, attempt = 0): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bot ${env("DISCORD_BOT_TOKEN")}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (res.status === 429 && attempt < 3) {
    const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
    await new Promise((r) => setTimeout(r, Math.ceil((body.retry_after ?? 1) * 1000)));
    return discord(path, init, attempt + 1);
  }
  if (!res.ok) {
    throw new Error(`Discord ${init.method || "GET"} ${path} failed: ${res.status} ${await res.text()}`);
  }
  return res;
}

let cachedChannelId: string | null = null;

/** The DM channel between the bot and the coach (opening it is idempotent). */
export async function getDmChannelId(): Promise<string> {
  if (process.env.DISCORD_DM_CHANNEL_ID) return process.env.DISCORD_DM_CHANNEL_ID;
  if (cachedChannelId) return cachedChannelId;
  const res = await discord("/users/@me/channels", {
    method: "POST",
    body: JSON.stringify({ recipient_id: env("COACH_DISCORD_USER_ID") }),
  });
  cachedChannelId = ((await res.json()) as { id: string }).id;
  return cachedChannelId;
}

/** All messages in the DM channel newer than `since`, newest first. */
export async function fetchMessagesSince(since: Date): Promise<DiscordMessage[]> {
  const channel = await getDmChannelId();
  const out: DiscordMessage[] = [];
  let before: string | undefined;
  for (let page = 0; page < 20; page++) {
    const qs = new URLSearchParams({ limit: "100" });
    if (before) qs.set("before", before);
    const batch = (await (await discord(`/channels/${channel}/messages?${qs}`)).json()) as DiscordMessage[];
    if (batch.length === 0) break;
    for (const m of batch) {
      if (new Date(m.timestamp) < since) return out;
      out.push(m);
    }
    before = batch[batch.length - 1].id;
    if (batch.length < 100) break;
  }
  return out;
}

export async function addHandledReaction(messageId: string): Promise<void> {
  const channel = await getDmChannelId();
  await discord(
    `/channels/${channel}/messages/${messageId}/reactions/${encodeURIComponent(HANDLED_EMOJI)}/@me`,
    { method: "PUT" },
  );
}
