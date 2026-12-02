## AI Agency Office

Project ID: `<project-id>`  
Project name: `<project-name>`

If the AI Agency Office MCP tools are available, the Orchestrator reports workflow activity to the Office. This is a required step of every workflow run, not an optional default.

0. The tools may be deferred and absent from the initial tool list. Before deciding they are unavailable, load them: in Claude Code, call ToolSearch with `select:mcp__agency_office__office_register_project,mcp__agency_office__office_report_agent_status`. Treat them as unavailable only if that load returns nothing. Record in the run record whether Office reporting is on or why it is off.
1. At workflow start or resume, call `office_register_project` with the project ID, name, and roster. Use the stable role IDs below for roles in the project. Registration can be repeated and keeps the existing floor.
2. Before a role starts planning, implementation, review, or QA, call `office_report_agent_status` with the project ID, the role’s agent ID, `status: "working"`, and a unique `activityId` for that assignment. The ID can combine the run ID, role, and attempt. Use the same ID to renew a long-running assignment at a natural checkpoint.
3. When the assignment finishes, stops, blocks, or waits for a human decision, report `status: "idle"` with that same activity ID. Use a new activity ID when starting a new assignment. If the same role has concurrent workers, give each worker a distinct agent ID and supply the role label when it first reports.
4. If an Office call fails or the tools are unavailable, continue the workflow. A failure mid-run (for example, the Office container restarted) does not turn reporting off for the rest of the run: tell the user once to reconnect `agency_office` in `/mcp`, note it in the run record, and try again at the next status transition. Publish only short summaries suitable for the local dashboard. Omit code, credentials, ticket URLs, and private details.

| Agent ID | Role |
| --- | --- |
| `orchestrator` | Orchestrator |
| `planner` | Planner |
| `backend` | Backend Engineer |
| `frontend` | Frontend Engineer |
| `qa` | QA Engineer |
| `devops` | DevOps |
| `code-reviewer` | Code Reviewer |
| `security-audit` | Security Audit |
| `technical-writer` | Technical Writer |
