import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const id = { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,63}$' };
const shortText = { type: 'string', minLength: 1, maxLength: 80 };
const schema = (properties, required) => ({
  type: 'object', properties, required, additionalProperties: false,
});

export const tools = [
  {
    name: 'office_register_project',
    description: 'Register a project as one office floor and add or refresh its agent roster. Safe to repeat before each Agency workflow run.',
    inputSchema: schema({
      projectId: id,
      name: shortText,
      agents: {
        type: 'array', maxItems: 32,
        items: schema({ agentId: id, role: shortText }, ['agentId', 'role']),
      },
    }, ['projectId', 'name']),
  },
  {
    name: 'office_report_agent_status',
    description: 'Report an agent working or going idle. Reuse the same activity ID for renewals and completion. For simultaneous assignments of the same role, give each concurrently active worker its own agent ID.',
    inputSchema: schema({
      projectId: id,
      agentId: id,
      role: shortText,
      status: { type: 'string', enum: ['working', 'idle'] },
      activityId: id,
      summary: { type: 'string', minLength: 1, maxLength: 140, description: 'Optional short activity label approved for the local dashboard.' },
    }, ['projectId', 'agentId', 'status', 'activityId']),
  },
];

class OfficeInputError extends Error {}

function validate(value, definition, label) {
  if (definition.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new OfficeInputError(label + ' must be an object.');
    for (const key of definition.required) {
      if (!Object.hasOwn(value, key)) throw new OfficeInputError(label + '.' + key + ' is required.');
    }
    for (const [key, field] of Object.entries(value)) {
      if (!Object.hasOwn(definition.properties, key)) throw new OfficeInputError(label + ' contains an unknown field.');
      validate(field, definition.properties[key], label + '.' + key);
    }
    return;
  }
  if (definition.type === 'array') {
    if (!Array.isArray(value) || value.length > definition.maxItems) throw new OfficeInputError(label + ' must be an array with at most ' + definition.maxItems + ' items.');
    value.forEach((item, index) => validate(item, definition.items, label + '[' + index + ']'));
    return;
  }
  if (typeof value !== 'string' || !value.trim() || value.length > (definition.maxLength ?? 64) ||
      /[\u0000-\u001f\u007f]/.test(value) ||
      (definition.pattern && !new RegExp(definition.pattern).test(value)) ||
      (definition.enum && !definition.enum.includes(value))) {
    throw new OfficeInputError(label + ' is invalid.');
  }
}

export function createOffice(directory, { staleMs = 30 * 60_000, now = Date.now } = {}) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const path = join(directory, 'office.json');
  let data = { projects: [], events: [] };
  try {
    data = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(data.projects) || !Array.isArray(data.events)) throw new Error('Invalid office data file.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  function record(draft, event) {
    draft.events.unshift({ id: randomUUID(), at: now(), ...event });
    draft.events.length = Math.min(draft.events.length, 120);
  }

  function register(draft, args) {
    const roster = args.agents ?? [];
    if (new Set(roster.map(agent => agent.agentId)).size !== roster.length) throw new OfficeInputError('Agent IDs must be unique within the roster.');
    let project = draft.projects.find(project => project.id === args.projectId);
    if (!project) {
      project = { id: args.projectId, name: args.name.trim(), floor: draft.projects.length + 1, agents: [] };
      draft.projects.push(project);
      record(draft, { projectId: project.id, kind: 'registered' });
    }
    let changed = project.name !== args.name.trim();
    project.name = args.name.trim();
    for (const info of roster) {
      const agent = project.agents.find(agent => agent.id === info.agentId);
      const role = info.role.trim();
      if (!agent) {
        if (project.agents.length >= 32) throw new OfficeInputError('A project supports up to 32 agents.');
        project.agents.push({ id: info.agentId, role, status: 'idle' });
        changed = true;
      } else if (agent.role !== role) {
        agent.role = role;
        changed = true;
      }
    }
    return { changed: changed || draft.projects.length !== data.projects.length, projectId: project.id, floor: project.floor };
  }

  function report(draft, args) {
    const project = draft.projects.find(project => project.id === args.projectId);
    if (!project) throw new OfficeInputError('Register the project first.');
    let agent = project.agents.find(agent => agent.id === args.agentId);
    if (!agent) {
      if (args.status === 'idle') throw new OfficeInputError('This agent has no recorded activity.');
      if (!args.role) throw new OfficeInputError('Provide a role for a new agent.');
      if (project.agents.length >= 32) throw new OfficeInputError('A project supports up to 32 agents.');
      agent = { id: args.agentId, role: args.role.trim(), status: 'idle' };
      project.agents.push(agent);
    }
    const sameActivity = agent.activityId === args.activityId;
    if ((args.status === 'idle' && (!sameActivity || agent.status === 'idle')) ||
        agent.previousActivities?.includes(args.activityId) ||
        (args.status === 'working' && sameActivity && agent.status === 'idle')) {
      return { changed: false, ignored: true, projectId: project.id, agentId: agent.id };
    }
    const summary = args.summary?.trim() ?? (sameActivity ? agent.summary : undefined);
    if (agent.activityId && !sameActivity) {
      agent.previousActivities = [agent.activityId, ...(agent.previousActivities ?? [])].slice(0, 12);
    }
    if (!sameActivity || agent.status !== args.status || (args.status === 'working' && agent.summary !== summary)) {
      record(draft, { projectId: project.id, agentId: agent.id, role: agent.role, kind: args.status, summary });
    }
    agent.status = args.status;
    agent.activityId = args.activityId;
    agent.summary = args.status === 'working' ? summary : undefined;
    agent.expiresAt = args.status === 'working' ? now() + staleMs : undefined;
    return { changed: true, projectId: project.id, agentId: agent.id, status: agent.status };
  }

  return {
    snapshot() {
      return {
        projects: data.projects.map(project => ({
          ...project,
          agents: project.agents.map(({ activityId, previousActivities, ...agent }) => {
            if (agent.status !== 'working' || agent.expiresAt > now()) return agent;
            return { id: agent.id, role: agent.role, status: 'idle' };
          }),
        })),
        events: data.events,
      };
    },
    call(name, args) {
      const tool = tools.find(tool => tool.name === name);
      if (!tool) throw new OfficeInputError('Unknown office tool.');
      validate(args, tool.inputSchema, 'arguments');
      const draft = structuredClone(data);
      const result = name === 'office_register_project' ? register(draft, args) : report(draft, args);
      if (result.changed) {
        writeFileSync(path + '.tmp', JSON.stringify(draft), { mode: 0o600 });
        renameSync(path + '.tmp', path);
        data = draft;
      }
      return result;
    },
  };
}

export function isInputError(error) {
  return error instanceof OfficeInputError;
}
