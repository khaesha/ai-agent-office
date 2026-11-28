## AI Agency Office

Project ID: `<project-id>`  
Project name: `<project-name>`

If the AI Agency Office MCP tools are available, the Orchestrator reports workflow activity to the Office.

1. At workflow start or resume, call `office_register_project` with the project ID, name, and roster. Use the stable role IDs below for roles in the project. Registration can be repeated and keeps the existing floor.
2. Before a role starts planning, implementation, review, or QA, call `office_report_agent_status` with the project ID, the role’s agent ID, `status: "working"`, and a unique `activityId` for that assignment. The ID can combine the run ID, role, and attempt. Use the same ID to renew a long-running assignment at a natural checkpoint.
3. When the assignment finishes, stops, blocks, or waits for a human decision, report `status: "idle"` with that same activity ID. Use a new activity ID when starting a new assignment. If the same role has concurrent workers, give each worker a distinct agent ID and supply the role label when it first reports.
4. If an Office call fails or the tools are unavailable, continue the workflow. Publish only short summaries suitable for the local dashboard. Omit code, credentials, ticket URLs, and private details.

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
