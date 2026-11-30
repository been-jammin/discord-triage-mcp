import { DiscordMessage, HANDLED_EMOJI } from "./discord";

export type ForwardedItem = {
  message_id: string;
  forwarded_at: string;
  original_sent_at: string | null;
  athlete_hint: string | null; // what the coach typed in the "optional message" box
  original_text: string;
  attachments: string[];
  handled: boolean;
};

// The "optional message" arrives as a separate message right next to the forward.
const PAIR_WINDOW_MS = 10_000;

function snapshotText(m: DiscordMessage): { text: string; sentAt: string | null; attachments: string[] } {
  const parts: string[] = [];
  const attachments: string[] = [];
  let sentAt: string | null = null;
  for (const s of m.message_snapshots ?? []) {
    const msg = s.message;
    sentAt = sentAt ?? msg.timestamp ?? null;
    if (msg.content) parts.push(msg.content);
    for (const e of msg.embeds ?? []) {
      const t = [e.title, e.description].filter(Boolean).join(": ");
      if (t) parts.push(`[embed] ${t}`);
    }
    for (const a of msg.attachments ?? []) attachments.push(a.filename);
  }
  const text = parts.join("\n").trim();
  return { text: text || (attachments.length ? "(attachment only)" : "(no text)"), sentAt, attachments };
}

/** Turn raw DM-channel history into forwarded items, each paired with the coach's name note. */
export function buildItems(messages: DiscordMessage[], coachId: string): ForwardedItem[] {
  const mine = messages
    .filter((m) => m.author.id === coachId && !m.author.bot)
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));

  const forwards = mine.filter((m) => (m.message_snapshots?.length ?? 0) > 0);
  const notes = mine.filter((m) => !(m.message_snapshots?.length) && m.content.trim());
  const usedNotes = new Set<string>();

  return forwards.map((f) => {
    const ft = Date.parse(f.timestamp);
    // Closest unused note within the window; on a tie prefer the one sent after the forward.
    let best: DiscordMessage | null = null;
    let bestScore = Infinity;
    for (const n of notes) {
      if (usedNotes.has(n.id)) continue;
      const dt = Date.parse(n.timestamp) - ft;
      if (Math.abs(dt) > PAIR_WINDOW_MS) continue;
      const score = Math.abs(dt) + (dt < 0 ? 1 : 0);
      if (score < bestScore) { best = n; bestScore = score; }
    }
    if (best) usedNotes.add(best.id);
    const snap = snapshotText(f);
    return {
      message_id: f.id,
      forwarded_at: f.timestamp,
      original_sent_at: snap.sentAt,
      athlete_hint: best ? best.content.trim() : null,
      original_text: snap.text,
      attachments: snap.attachments,
      handled: (f.reactions ?? []).some((r) => r.me && r.emoji.name === HANDLED_EMOJI),
    };
  });
}
