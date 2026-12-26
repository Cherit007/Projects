# Video editing with Eddie AI and ChatCut

This repo registers two hosted MCP servers so an agent in this workspace can edit video:

| Server | Endpoint | What it is for |
| --- | --- | --- |
| Eddie AI | `https://mcp.heyeddie.ai/api/mcp` | Transcript-based cuts, captions, music, b-roll, reframes, and exports from Eddie projects |
| ChatCut | `https://api.chatcut.io/api/external-mcp/mcp` | ChatCut Web timelines: import media, cut, caption, motion graphics, and export |

No API keys belong in these files. Both servers sign you in with OAuth.

## Config files

- Cursor / Grok Build: `.cursor/mcp.json`
- Claude Code: `.mcp.json`
- Codex: `.codex/config.toml` (loaded after you trust the project)

## Connect

1. Open this folder in your editor or agent.
2. Enable `eddie` and `chatcut` if the client asks.
3. Sign in when prompted. Use the same Eddie or ChatCut account you use in the web app.
4. Start a new chat so the tools load.

Example prompts:

- `In Eddie, list my projects.`
- `In Eddie, cut a 60-second teaser from my latest interview, add captions, and send the share link.`
- `In ChatCut, create a project, import this video, remove filler words, and add captions.`

Eddie edits footage that is already in an Eddie project. Import local files in the Eddie app first, or paste a Google Drive or Dropbox link in chat. ChatCut Web works from hosted projects; local desktop footage needs ChatCut Desktop on your computer.

Cloud agent chats do not automatically pick up these project files. Add the same two URLs in the cloud MCP settings, then sign in there.
