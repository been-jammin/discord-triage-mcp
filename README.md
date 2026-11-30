# discord-triage-inbox (Vercel MCP)

Forward an athlete's Discord DM to your bot, type the athlete's name in the
"optional message" box, and it shows up in Claude's coaching triage.
No bot process, no database: the bot's DM channel is the inbox, and a ✅
reaction from the bot marks an item handled.

## Env vars (Vercel → Project → Settings → Environment Variables)
- DISCORD_BOT_TOKEN       your existing bot's token
- COACH_DISCORD_USER_ID   your own Discord user ID (Developer Mode → right-click yourself → Copy User ID)
- MCP_SECRET              long random string (24+ chars), e.g. `openssl rand -base64 32 | tr -d '/+='`

## Deploy
Push to GitHub and import in Vercel (or `vercel deploy --prod`).

## Connector URL
https://<your-project>.vercel.app/mcp/<MCP_SECRET>

Anyone with that full URL can read the forwarded DMs, so treat it like a password.
Rotate MCP_SECRET (and update the connector) if it leaks.

## Tools
- get_forwarded_dms(days=14, include_handled=false)
- mark_forwarded_dms_handled(message_ids)
