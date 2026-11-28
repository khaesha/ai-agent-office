import { createScene } from './scene.js';

const get = id => document.getElementById(id);
const zero = { projects: [], events: [] };
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
let real = zero;
let online = false;
let hasSnapshot = false;
let demoPreference;
let selected = null;
let animating = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let demoStep = 0;
let lastScene = '';
let lastData = '';

function element(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = value;
  return node;
}

function demoModel() {
  const timestamp = Date.now();
  const specs = [
    ['demo-studio', 'Studio Atlas', [['orchestrator', 'Orchestrator'], ['backend', 'Backend Engineer'], ['frontend', 'Frontend Engineer']]],
    ['demo-relay', 'Project Relay', [['planner', 'Planner'], ['qa', 'QA Engineer'], ['devops', 'DevOps']]],
    ['demo-fieldnotes', 'Fieldnotes', [['writer', 'Technical Writer'], ['reviewer', 'Code Reviewer']]],
  ];
  const projects = specs.map(([id, name, roles], index) => ({
    id, name, floor: index + 1,
    agents: roles.map(([id, role], position) => ({ id, role, status: position === (index + demoStep) % roles.length ? 'working' : 'idle' })),
  }));
  const events = [
    { id: 'demo-1', projectId: 'demo-fieldnotes', role: 'Technical Writer', kind: 'working', summary: 'Updating the release notes', at: timestamp - 45_000 },
    { id: 'demo-2', projectId: 'demo-relay', role: 'QA Engineer', kind: 'working', summary: 'Verifying the test plan', at: timestamp - 120_000 },
    { id: 'demo-3', projectId: 'demo-studio', role: 'Backend Engineer', kind: 'idle', summary: 'Reviewed the API contract', at: timestamp - 240_000 },
    { id: 'demo-4', projectId: 'demo-studio', kind: 'registered', at: timestamp - 360_000 },
  ];
  return { projects, events };
}

const demo = demoModel();
const scene = createScene(get('office-canvas'), select);
const demoVisible = () => demoPreference ?? !real.projects.length;

function select(id) {
  selected = id;
  render();
}

function render() {
  const simulated = demoVisible();
  const source = simulated ? demo : real;
  const now = Date.now();
  const projects = source.projects.map(project => ({
    ...project,
    agents: project.agents.map(agent => agent.expiresAt && agent.expiresAt <= now
      ? { id: agent.id, role: agent.role, status: 'idle' }
      : agent),
  }));
  const active = projects.find(project => project.id === selected);
  if (!active) selected = null;
  const visible = active ? [active] : projects;
  const agents = visible.flatMap(project => project.agents.map(agent => ({ ...agent, project })));
  const events = source.events.filter(event => !active || event.projectId === active.id).slice(0, 20);
  const connection = get('connection');
  const state = simulated ? 'demo' : online ? 'live' : 'offline';
  connection.dataset.state = state;
  connection.lastElementChild.textContent = simulated ? 'Demo mode' : online ? 'Live office' : hasSnapshot ? 'Reconnecting' : 'Connecting';
  get('toggle-demo').textContent = simulated ? 'View live office' : 'View demo office';

  const sceneKey = JSON.stringify([selected, visible.map(project => [project.id, project.agents.map(agent => [agent.id, agent.status])])]);
  if (sceneKey !== lastScene) {
    scene.update(visible, Boolean(active));
    lastScene = sceneKey;
  }

  const dataKey = JSON.stringify([selected, simulated, projects.map(project => ({
    ...project, agents: project.agents.map(({ expiresAt, ...agent }) => agent),
  })), events]);
  if (dataKey === lastData) return;
  lastData = dataKey;

  const projectMap = new Map(projects.map(project => [project.id, project]));
  const agentCount = agents.length;
  get('floor-count').textContent = projects.length;
  get('stat-floors').textContent = visible.length;
  get('stat-agents').textContent = agentCount;
  get('team-count').textContent = agentCount;
  get('stat-working').textContent = agents.filter(agent => agent.status === 'working').length;
  get('breadcrumb').textContent = active?.name ?? 'Building overview';
  get('view-label').textContent = active ? 'FLOOR ' + String(active.floor).padStart(2, '0') : 'BUILDING OVERVIEW';
  get('view-title').textContent = active?.name ?? 'The office';
  get('view-description').textContent = active ? 'Explore this project’s workspace and agent activity.' : 'See every project and its agents in one building.';
  get('stage-mode').textContent = active ? 'FLOOR VIEW' : 'BUILDING VIEW';
  get('empty-office').hidden = projects.length > 0;
  get('show-building').setAttribute('aria-pressed', String(!active));
  const floorList = get('floor-list');
  const buttons = new Map([...floorList.children].map(button => [button.dataset.project, button]));
  for (const project of projects.slice().reverse()) {
    let button = buttons.get(project.id);
    if (!button) {
      button = element('button', 'nav-button');
      button.type = 'button';
      button.dataset.project = project.id;
      button.append(element('span', 'nav-icon floor-number'), element('span', 'nav-label'), element('span', 'nav-arrow', '›'));
      button.firstChild.setAttribute('aria-hidden', 'true');
      button.lastChild.setAttribute('aria-hidden', 'true');
      button.addEventListener('click', () => select(project.id));
      const next = [...floorList.children].find(candidate => Number(candidate.dataset.floor) < project.floor);
      floorList.insertBefore(button, next ?? null);
    }
    button.dataset.floor = project.floor;
    button.firstChild.textContent = String(project.floor).padStart(2, '0');
    button.children[1].textContent = project.name;
    button.setAttribute('aria-pressed', String(project.id === selected));
    button.title = project.name;
    buttons.delete(project.id);
  }
  for (const button of buttons.values()) button.remove();

  const team = agents.map(agent => {
    const row = element('div', 'agent');
    const initials = agent.role.split(/[^\p{L}\p{N}]+/u).filter(Boolean).slice(0, 2).map(word => Array.from(word)[0]).join('').toUpperCase() || '·';
    const mark = element('span', 'agent-icon', initials);
    mark.setAttribute('aria-hidden', 'true');
    const info = element('div', 'agent-info');
    const name = element('strong', '', agent.role);
    name.title = agent.role + ' · ' + agent.id;
    const subtitle = element('span', '', agent.summary ?? (active ? agent.id : agent.project.name));
    subtitle.title = subtitle.textContent;
    info.append(name, subtitle);
    const status = element('span', 'agent-status');
    status.append(element('i', 'dot ' + agent.status), agent.status === 'working' ? 'Working' : 'Idle');
    row.append(mark, info, status);
    return row;
  });
  get('team-list').replaceChildren(...(team.length ? team : [element('p', 'note', 'No agents registered yet.')]));
  const timeline = events.map(event => {
    const item = element('li');
    const time = element('time', '', timeFormat.format(event.at));
    time.dateTime = new Date(event.at).toISOString();
    const detail = element('span');
    const project = projectMap.get(event.projectId);
    if (event.kind === 'registered') {
      detail.append(element('strong', '', project?.name ?? event.projectId), ' joined the office.');
    } else {
      detail.append(element('strong', '', event.role), event.kind === 'working' ? ' started work.' : ' went idle.');
      if (event.summary) detail.append(' ' + event.summary);
    }
    item.append(time, detail);
    return item;
  });
  get('activity-list').replaceChildren(...(timeline.length ? timeline : [element('li', '', 'No activity reported yet.')]));
}

get('show-building').addEventListener('click', () => select(null));
get('rotate-left').addEventListener('click', () => scene.rotate(-.24));
get('zoom-in').addEventListener('click', () => scene.zoom(1.2));
get('zoom-out').addEventListener('click', () => scene.zoom(1 / 1.2));
get('reset').addEventListener('click', () => scene.reset());
function updateMotion() {
  const button = get('motion');
  const label = animating ? 'Pause animation' : 'Resume animation';
  button.textContent = animating ? 'Ⅱ' : '▷';
  button.title = label;
  button.setAttribute('aria-label', label);
  scene.setMotion(animating);
}
get('motion').addEventListener('click', () => {
  animating = !animating;
  updateMotion();
});
updateMotion();

const dialog = get('connect-dialog');
const url = location.protocol === 'file:' ? 'http://localhost:4173/mcp' : location.origin + '/mcp';
get('endpoint').textContent = url;
for (const button of document.querySelectorAll('[data-connect]')) {
  button.addEventListener('click', () => {
    get('copy-status').textContent = '';
    dialog.showModal();
  });
}
get('close-dialog').addEventListener('click', () => dialog.close());
get('copy-url').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(url);
    get('copy-status').textContent = 'MCP URL copied.';
  } catch {
    get('copy-status').textContent = 'Select and copy the MCP URL above.';
  }
});
get('toggle-demo').addEventListener('click', () => {
  demoPreference = !demoVisible();
  selected = null;
  dialog.close();
  render();
});

render();
setInterval(() => {
  if (demoVisible()) {
    if (!animating || document.hidden) return;
    demoStep++;
    demo.projects.forEach((project, index) => {
      const agentIndex = (index + demoStep) % project.agents.length;
      project.agents.forEach((agent, position) => { agent.status = position === agentIndex ? 'working' : 'idle'; });
    });
    const project = demo.projects[demoStep % demo.projects.length];
    const agent = project.agents.find(agent => agent.status === 'working');
    demo.events.unshift({ id: 'demo-step-' + demoStep, projectId: project.id, role: agent.role, kind: 'working', at: Date.now() });
    demo.events.length = Math.min(demo.events.length, 30);
  }
  render();
}, 12_000);

if (location.protocol !== 'file:') {
  const stream = new EventSource('./api/events');
  stream.onmessage = event => {
    real = JSON.parse(event.data);
    hasSnapshot = true;
    online = true;
    render();
  };
  stream.onerror = () => {
    online = false;
    render();
  };
}
