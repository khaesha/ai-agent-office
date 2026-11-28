# AI Agency Office

A browser-based 3D office for AI Agency. A single Office accepts MCP connections from multiple projects. Each project ID gets a persistent floor, and agents animate as they work or idle. The browser updates over Server-Sent Events. The scene renders locally using WebGL depth testing, with a Canvas 2D fallback. It requires no npm dependencies, external fonts, or downloaded models.

## Run with Docker

Run from `ai-agency-office`.

```sh
docker compose up -d --build
```

Open [http://localhost:4173](http://localhost:4173). If no project has registered, the building runs in **Demo mode**. Select a floor to view its agents and timeline. You can rotate, zoom, reset, or pause the animation. To choose Demo or Live manually, use **Connect project**.

Compose publishes the UI and MCP server on loopback. Changing `OFFICE_PORT` changes the host port. The `office-data` named volume holds registered floors, agent state, and the latest 120 activity entries. The dashboard is readable by other processes that can reach the local port. Each project supports up to 32 agents.

To run from source, use Node.js 22+ and `npm start`. It binds to `127.0.0.1:4173` by default and saves to `./data`. Run `npm test` to check the MCP handler, status broadcasts, and persistence.

## Connect an installed AI Agency project

### 1. Create and load `OFFICE_TOKEN`

`OFFICE_TOKEN` is a password you create for your Office. The Office and each AI client use the same value. You can reuse one token across projects connected to the same Office. The browser demo works without it.

From the `ai-agency-office` directory, run this once if your `.env` file does not already contain `OFFICE_TOKEN`.

```sh
(umask 077; office_token="$(openssl rand -hex 32)" &&
  printf '\nOFFICE_TOKEN=%s\n' "$office_token" >> .env)
```

Load the saved value in your terminal and start the Office.

```sh
export OFFICE_TOKEN="$(sed -n 's/^OFFICE_TOKEN=//p' .env)"
docker compose up -d --build
```

If you run the Office directly, use `npm start` in the terminal where you exported the token. To use Claude Code or Codex CLI, change to your project directory in a terminal with the token exported, then launch the client. Export it again when using a new terminal. Keep the token private.

### 2. Configure your AI client

Choose the client you use. These examples connect over Streamable HTTP at `http://127.0.0.1:4173/mcp`. If you changed `OFFICE_PORT`, use that port in the URL.

#### Claude Code

Add the following to `.mcp.json` in the root of your project. If the file already has an `mcpServers` object, add only the `agency_office` entry inside it.

```json
{
  "mcpServers": {
    "agency_office": {
      "type": "http",
      "url": "http://127.0.0.1:4173/mcp",
      "headers": {
        "Authorization": "Bearer ${OFFICE_TOKEN}"
      }
    }
  }
}
```

Keep `${OFFICE_TOKEN}` as written. Open Claude Code in the project, approve the project MCP server if prompted, and check `/mcp`. [Claude Code MCP docs](https://code.claude.com/docs/en/mcp#environment-variable-expansion-in-mcpjson)

#### Codex CLI

Register the server once, then start a Codex session from your project directory.

```sh
codex mcp add agency_office --url http://127.0.0.1:4173/mcp --bearer-token-env-var OFFICE_TOKEN
```

The command saves the following in `~/.codex/config.toml`. If you already configured the server there, use the existing entry.

```toml
[mcp_servers.agency_office]
url = "http://127.0.0.1:4173/mcp"
bearer_token_env_var = "OFFICE_TOKEN"
```

Check `/mcp` in the Codex session. [Codex MCP docs](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)

#### Gemini CLI

Add the following to your personal `~/.gemini/settings.json`. If the file already has an `mcpServers` object, add only the `agency_office` entry inside it.

```json
{
  "mcpServers": {
    "agency_office": {
      "type": "http",
      "url": "http://127.0.0.1:4173/mcp",
      "headers": {
        "Authorization": "Bearer <your_office_token>"
      }
    }
  }
}
```

Replace `<your_office_token>` with the value after `OFFICE_TOKEN=` in the Office's `.env` file. Keep the `Bearer ` prefix. Open Gemini CLI in your project and choose **Trust folder** if prompted for a project you trust. Check `/mcp list`. [Gemini CLI MCP docs](https://geminicli.com/docs/tools/mcp-server/)

### 3. Register your project

Add the [Office integration block](integration/AGENCY-OFFICE.md) to your project's `agency/PROJECT.md`. Fill in the display name and a stable project ID. Use a different ID for each project that needs its own floor.

Start an Agency run or ask your AI client to call `office_register_project` and then `office_report_agent_status`. Open the Office in your browser to see the project floor and its agent activity.

## MCP tools

The endpoint supports the MCP Streamable HTTP handshake versions `2025-11-25`, `2025-06-18`, and `2025-03-26`.

| Tool | Inputs | Result |
| --- | --- | --- |
| `office_register_project` | `projectId`, `name`, optional `agents` array of `{ agentId, role }` | Creates or updates a floor and its roster. Registered agents start idle. |
| `office_report_agent_status` | `projectId`, `agentId`, `status` (`working` or `idle`), `activityId`, optional `role` and `summary` | Updates one agent. Provide `role` when reporting a new working agent absent from the roster. |

IDs use lowercase letters, digits, and hyphens and start with a letter or digit. Keep the same activity ID from start through completion. Renew the working status with the same ID when an assignment needs longer than the expiry window. The default is 30 minutes, configurable through `OFFICE_STALE_MINUTES`. If a client exits or stops reporting, its active agent returns to idle after expiry. Supply distinct agent IDs for workers handling overlapping assignments.

### Example calls for one project

Replace `<project_id>` with your stable project ID and `<project_name>` with the name to show in the Office.

Register the project with `office_register_project`.

```json
{
  "projectId": "<project_id>",
  "name": "<project_name>",
  "agents": [{ "agentId": "backend", "role": "Backend Engineer" }]
}
```

Report an agent starting work with `office_report_agent_status`.

```json
{
  "projectId": "<project_id>",
  "agentId": "backend",
  "status": "working",
  "activityId": "gh-42-backend-1",
  "summary": "Implementing booking validation"
}
```

To finish, call `office_report_agent_status` with the same IDs and `"status": "idle"`.
