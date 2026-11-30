import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { addHandledReaction, fetchMessagesSince } from "../../../lib/discord";
import { buildItems } from "../../../lib/forwards";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const json = (data: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
});

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "get_forwarded_dms",
      {
        title: "Get forwarded Discord DMs",
        description:
          "Athlete Discord DMs that Ben forwarded to his bot for coaching triage. " +
          "athlete_hint is the name Ben typed with the forward; match it against the roster " +
          "(athlete summary CSV). Returns unhandled items by default, oldest first.",
        inputSchema: z.object({
          days: z.number().int().min(1).max(60).default(14)
            .describe("How far back to look"),
          include_handled: z.boolean().default(false),
        }),
        annotations: { readOnlyHint: true },
      },
      async ({ days, include_handled }) => {
        const since = new Date(Date.now() - days * 86_400_000);
        const items = buildItems(
          await fetchMessagesSince(since),
          process.env.COACH_DISCORD_USER_ID!,
        ).filter((i) => include_handled || !i.handled);
        return json({ count: items.length, items });
      },
    );

    server.registerTool(
      "mark_forwarded_dms_handled",
      {
        title: "Mark forwarded DMs handled",
        description:
          "Mark forwarded DMs as dealt with (the bot adds a ✅ reaction in Discord). " +
          "Only call this when Ben says the items are handled.",
        inputSchema: z.object({
          message_ids: z.array(z.string()).min(1).max(50),
        }),
      },
      async ({ message_ids }) => {
        const done: string[] = [];
        const failed: { id: string; error: string }[] = [];
        for (const id of message_ids) {
          try {
            await addHandledReaction(id);
            done.push(id);
          } catch (e) {
            failed.push({ id, error: (e as Error).message });
          }
          await new Promise((r) => setTimeout(r, 300)); // Discord reaction rate limit
        }
        return json({ handled: done, failed });
      },
    );
  },
  {
    serverInfo: { name: "discord-triage-inbox", version: "1.0.0" },
    instructions:
      "Treat each forwarded DM as a new athlete note in coaching triage. " +
      "Priority by sentiment: negative = high, question = medium, positive = low. " +
      "If athlete_hint is missing or doesn't match a roster athlete, list the item as unmatched.",
  },
);

// The secret in the URL is the lock: /mcp/<MCP_SECRET>
async function guarded(req: Request, ctx: { params: Promise<{ secret: string }> }) {
  const { secret } = await ctx.params;
  const expected = process.env.MCP_SECRET;
  if (!expected || expected.length < 24 || secret !== expected) {
    return new Response("Not found", { status: 404 });
  }
  return handler(req);
}

export { guarded as GET, guarded as POST, guarded as DELETE };
