import { createDepthRenderer } from './depth.js';

const palette = [
  { accent: '#6c9279', floor: '#dddac5', rug: '#b5c7ae', light: '#edf0dc' },
  { accent: '#5e8c91', floor: '#d8dfd4', rug: '#abc9c9', light: '#e8eddd' },
  { accent: '#a1775b', floor: '#e2d6bf', rug: '#d6b69d', light: '#f3e5cc' },
];
const agentColors = ['#507c67', '#668895', '#b7865c', '#73779e', '#967384', '#688b54'];
const skins = ['#d6a17e', '#e1b491', '#9d6e56', '#c9916c', '#e6bd98'];
const hair = ['#3e3d32', '#55453b', '#362f31', '#534132'];
const baseAngle = 0.69;
const floorSpacing = 4.15;
const width = 13.8;
const depth = 9.5;

function shade(hex, amount) {
  const color = Number.parseInt(hex.slice(1), 16);
  const component = shift => Math.round((color >> shift & 255) * amount).toString(16).padStart(2, '0');
  return '#' + component(16) + component(8) + component(0);
}

const materials = new Map();
function material(color) {
  if (!materials.has(color)) materials.set(color, [shade(color, .78), shade(color, .88), color]);
  return materials.get(color);
}

function box(items, x, y, z, w, h, d, color) {
  items.push({ x, y, z, w, h, d, colors: material(color) });
}

function octagon(items, x, y, z, w, h, d, color, taper = .84) {
  items.push({ x, y, z, w, h, d, colors: material(color), taper });
}

function plant(items, x, z, size = 1) {
  octagon(items, x, 0, z, .42 * size, .36 * size, .42 * size, '#ab8164', 1.1);
  box(items, x, .34 * size, z, .08 * size, .38 * size, .08 * size, '#716c48');
  octagon(items, x - .05 * size, .62 * size, z, .68 * size, .28 * size, .52 * size, '#719970', .76);
  octagon(items, x + .10 * size, .73 * size, z - .11 * size, .51 * size, .32 * size, .47 * size, '#89a975', .65);
  octagon(items, x - .18 * size, .51 * size, z + .08 * size, .46 * size, .31 * size, .42 * size, '#5f8a64', .68);
}

function desk(items, x, z, size, active, time, index) {
  const add = (dx, y, dz, w, h, d, color) => box(items, x + dx * size, y * size, z + dz * size, w * size, h * size, d * size, color);
  add(0, .71, -.24, 1.46, .12, .65, '#c39d74');
  add(-.60, .02, -.23, .12, .71, .51, '#867a5c');
  add(.60, .02, -.23, .12, .71, .51, '#867a5c');
  add(-.09, .83, -.45, .25, .035, .21, '#5b6b62');
  add(-.09, .85, -.45, .06, .15, .06, '#4b5e56');
  add(-.09, .99, -.45, .57, .36, .09, '#314f47');
  add(-.09, 1.034, -.397, .48, .27, .025, active ? '#9bd3a5' : '#73928a');
  const glow = Math.sin(time * 7 + index) > -.2 ? '#e4f4bb' : '#c2dea2';
  add(-.19, 1.20, -.375, .24, .020, .014, active ? glow : '#8da69c');
  add(-.23, 1.14, -.375, .16, .018, .014, active ? '#e1f4bd' : '#8da69c');
  add(-.11, .84, -.16, .44, .02, .15, '#eae5cc');
  add(.50, .85, -.39, .11, .12, .11, '#ebd9b5');
  add(0, .05, .44, .53, .11, .42, '#6e7970');
  add(0, .16, .44, .12, .30, .12, '#65736a');
  add(0, .42, .44, .54, .11, .43, '#788d78');
  add(0, .50, .65, .54, .40, .09, '#8a9f84');
}

function person(items, x, z, size, index, agent, time) {
  if (!agent) return;
  const active = agent.status === 'working';
  const shift = active ? Math.sin(time * 12 + index * 2) * .045 : Math.sin(time * 2.3 + index) * .045;
  const y = active ? Math.sin(time * 8 + index) * .016 : Math.sin(time * 2.1 + index * 2) * .03;
  const shirt = agentColors[index % agentColors.length];
  const skin = skins[index % skins.length];
  const add = (dx, dy, dz, w, h, d, color) => box(items, x + dx * size, dy * size, z + dz * size, w * size, h * size, d * size, color);
  add(-.105, .40, .22, .14, .18, .33, '#56665e');
  add(.105, .40, .22, .14, .18, .33, '#56665e');
  add(shift, .55, .42, .37, .43, .27, shirt);
  add(-.22 + shift, .74 + y, .31, .10, .19, .12, shirt);
  add(.22 + shift, .74 - y, .31, .10, .19, .12, shirt);
  add(-.22 + shift, .755 + y, .12 + (active ? shift : 0), .105, .095, .26, skin);
  add(.22 + shift, .755 - y, .12 - (active ? shift : 0), .105, .095, .26, skin);
  octagon(items, x + shift * size, (1.002 + y) * size, z + .39 * size, .34 * size, .27 * size, .31 * size, skin, .97);
  octagon(items, x + shift * size, (1.205 + y) * size, z + .41 * size, .37 * size, .12 * size, .34 * size, hair[index % hair.length], .86);
}

function shell(theme, hasAgents, focus) {
  const surfaces = [];
  box(surfaces, 0, -.32, 0, width + .34, .32, depth + .34, '#eae7d4');
  box(surfaces, 0, -.40, 0, width + .28, .08, depth + .28, '#778e7f');
  box(surfaces, 0, -.025, 0, width, .025, depth, theme.floor);
  for (let x = -6.4; x < 6.7; x += .8) box(surfaces, x, .001, 0, .012, .002, depth - .16, '#c3beab');
  box(surfaces, -.85, .006, .05, 8.5, .010, 6.7, theme.rug);
  box(surfaces, 4.84, .007, -.05, 2.8, .013, 6.9, theme.light);
  const items = [];
  box(items, 6.53, -.03, 0, .44, .16, depth, theme.accent);
  box(items, 0, -.03, 4.58, width, .16, .25, theme.accent);
  const walls = [];
  box(walls, 0, 0, -4.55, width, .40, .29, '#c5ccbc');
  box(walls, -6.72, 0, 0, .30, .44, depth, '#c5ccbc');
  box(walls, 0, 1.91, -4.55, width, .16, .28, '#e8e8d4');
  box(walls, -6.72, 1.91, 0, .24, .16, depth, '#e8e8d4');
  for (const x of [-6.65, -4.45, -2.24, 0, 2.24, 4.45, 6.65]) {
    box(walls, x, .36, -4.55, .11, 1.59, .11, '#94a89e');
  }
  for (const z of [-4.5, -2.26, 0, 2.25, 4.55]) {
    box(walls, -6.72, .36, z, .11, 1.6, .11, '#94a89e');
  }
  box(walls, 0, .92, -4.57, width, .07, .075, '#9cb0a5');
  box(walls, -6.73, .92, 0, .076, .07, depth, '#9cb0a5');
  box(items, 6.6, 0, -4.53, .33, 2.09, .33, '#b0bfb1');
  box(items, -6.68, 0, 4.51, .31, 2.09, .31, '#b0bfb1');
  box(walls, 0, 1.08, -4.57, 2.1, .61, .14, theme.light);
  box(walls, -.45, 1.42, -4.48, .8, .055, .068, theme.accent);
  box(walls, -.14, 1.27, -4.48, 1.39, .04, .054, '#a1ae95');

  const lounge = (z, color) => {
    box(items, 4.97, .10, z, 1.98, .24, .76, color);
    box(items, 4.97, .30, z + .32, 1.98, .39, .17, color);
    box(items, 4.10, .31, z - .03, .20, .18, .58, color);
    box(items, 5.84, .31, z - .03, .20, .18, .58, color);
    box(items, 4.51, .34, z + .11, .29, .11, .28, '#e4d5b1');
  };
  lounge(-2.14, theme.accent);
  lounge(2.53, theme.accent);
  box(items, 4.94, .05, .14, .82, .25, .73, '#a79773');
  box(items, 4.94, .30, .14, 1.11, .09, .98, '#c4a682');
  box(items, 4.99, .39, .13, .29, .032, .23, '#f1e4c6');
  box(items, -4.77, .04, -3.53, 2.58, .62, .44, '#b18a67');
  box(items, -4.77, .66, -3.53, 2.69, .065, .52, '#dec095');
  box(items, -5.48, .73, -3.48, .23, .27, .19, '#ded4ac');
  plant(items, 5.91, -3.74, 1.09);
  plant(items, 5.93, 3.74, .95);
  plant(items, -5.76, 3.68, .92);
  if (focus && hasAgents) plant(items, 2.97, -3.29, .72);
  return { surfaces, walls, items };
}

function ground() {
  const items = [];
  box(items, 0, -.86, 0, 17.5, .37, 12.8, '#b4c2a4');
  box(items, 0, -.51, -.10, 15.3, .07, 10.4, '#cdd0b8');
  box(items, 0, -.50, 5.69, 17.1, .05, 1.16, '#bfc5ac');
  box(items, 0, -.47, 5.66, 16.8, .026, .80, '#d7d8bf');
  for (let index = 0; index < 9; index++) box(items, -7.4 + index * 1.84, -.44, 5.66, .025, .006, .80, '#bcc4aa');
  box(items, 7.62, -.50, 0, .59, .06, 9.85, '#d9d9c2');
  const plants = [];
  const trees = [[-7.58, -4.75], [-7.46, 2.94], [7.66, -4.57], [7.59, 3.35], [-5.5, 5.67], [5.51, 5.67]];
  for (const [x, z] of trees) {
    plant(plants, x, z, 1.55);
  }
  const back = [], front = [];
  for (const item of plants) {
    const group = item.x < -6 || item.z < 0 ? back : front;
    group.push({ ...item, y: item.y - .45 });
  }
  return { surfaces: items, back, front };
}

function layoutFloor(project, focus, time, lookup, detail) {
  const theme = palette[(project.floor - 1) % palette.length];
  const room = lookup.get(project.id) ?? shell(theme, project.agents.length, focus);
  lookup.set(project.id, room);
  const objects = room.items.slice();
  const surfaces = room.surfaces.slice();
  const markers = [];
  const count = project.agents.length;
  const columns = count > 18 ? 8 : count > 10 ? 6 : count > 4 ? 4 : 3;
  const rows = Math.max(2, Math.ceil(count / columns));
  const scale = Math.min(1.14, 5.6 / (columns * 1.61), 5.8 / (rows * 1.77));
  const seatCount = detail ? columns * rows : count;
  for (let i = 0; i < seatCount; i++) {
    const x = -.86 + (i % columns - (columns - 1) / 2) * Math.min(2.52, 7.1 / columns);
    const z = -.12 + ((rows - 1) / 2 - Math.floor(i / columns)) * Math.min(2.63, 6.08 / rows);
    const agent = project.agents[i];
    if (detail) {
      box(surfaces, x, .006, z + .05 * scale, 1.56 * scale, .012, 1.67 * scale, '#a6b7a2');
      desk(objects, x, z, scale, agent?.status === 'working', time, i);
      person(objects, x, z, scale, i, agent, time);
    } else {
      box(objects, x, .02, z - .24 * scale, 1.42 * scale, .80 * scale, .61 * scale, '#c39d74');
      box(objects, x, .48 * scale, z + .4 * scale, .40 * scale, .63 * scale, .35 * scale, agentColors[i % agentColors.length]);
    }
    if (agent) markers.push({ x, y: 1.65 * scale, z: z + .43 * scale, active: agent.status === 'working' });
  }
  return { surfaces, walls: room.walls, objects, markers };
}

export function createScene(canvas, onFloor) {
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    canvas.replaceWith(Object.assign(document.createElement('p'), { className: 'empty-office', textContent: '3D drawing is unavailable in this browser. Use the project and agent lists to explore the office.' }));
    return { update() {}, zoom() {}, rotate() {}, reset() {}, setMotion() {} };
  }
  const depthRenderer = createDepthRenderer();
  const landscape = ground();
  const cache = new Map();
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let floors = [];
  let selected;
  let angle = baseAngle;
  let zoom = 1;
  let motion = !reduceMotion.matches;
  let drag;
  let hit = [];
  let frame;
  let lastPaint = -Infinity;
  let animationTime = 0;

  function draw(time) {
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const pixelRatio = Math.min(devicePixelRatio || 1, 1.75);
    const w = bounds.width, h = bounds.height;
    const pixelWidth = Math.round(w * pixelRatio), pixelHeight = Math.round(h * pixelRatio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.clearRect(0, 0, w, h);
    hit = [];
    if (!floors.length) return;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const lift = .45;
    const highest = (floors.length - 1) * floorSpacing;
    const baseY = selected ? 0 : -.86;
    const halfWidth = selected ? width / 2 + .5 : 9;
    const halfDepth = selected ? depth / 2 + .5 : 6.6;
    const flatHeight = (halfWidth * sin + halfDepth * cos) * lift;
    const topY = highest + 2.1;
    const fitHeight = flatHeight * 2 + topY - baseY;
    const fitWidth = 2 * (halfWidth * cos + halfDepth * sin) + (selected ? 0 : 2.25);
    const scale = Math.min(w * .94 / fitWidth, (h - 90) / fitHeight) * zoom;
    const originX = w / 2 - (selected ? 0 : scale * .50);
    const originY = h / 2 + (topY + baseY) * scale / 2 - 2;
    const depthRange = halfWidth + halfDepth + lift * (topY + 1);
    const renderer = depthRenderer?.available ? depthRenderer : null;
    renderer?.begin(pixelWidth, pixelHeight);

    function project(x, y, z) {
      const horizontal = sin * x + cos * z;
      // The view ray moves toward the camera along (sin, lift, cos).
      return [
        originX + scale * (cos * x - sin * z),
        originY + scale * (lift * horizontal - y),
        -(horizontal + lift * y) / depthRange,
      ];
    }

    function polygon(points, fill) {
      if (renderer) return renderer.face(points, fill);
      ctx.beginPath();
      ctx.moveTo(points[0][0], points[0][1]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }

    function deck(y, sizeX, sizeZ, x = 0, z = 0) {
      return [
        project(x - sizeX / 2, y, z - sizeZ / 2),
        project(x + sizeX / 2, y, z - sizeZ / 2),
        project(x + sizeX / 2, y, z + sizeZ / 2),
        project(x - sizeX / 2, y, z + sizeZ / 2),
      ];
    }

    function shape(item, level) {
      const { x, y, z, w, h, d, colors, taper } = item;
      const low = y + level, high = low + h;
      if (taper === undefined) {
        const x1 = x - w / 2, x2 = x + w / 2, z1 = z - d / 2, z2 = z + d / 2;
        const a = project(x1, high, z1), b = project(x2, high, z1), c = project(x2, high, z2), e = project(x1, high, z2);
        const lb = project(x2, low, z1), lc = project(x2, low, z2), le = project(x1, low, z2);
        polygon([b, lb, lc, c], colors[0]);
        polygon([c, lc, le, e], colors[1]);
        polygon([a, b, c, e], colors[2]);
        return;
      }
      const upper = [], lower = [];
      for (let i = 0; i < 8; i++) {
        const theta = i * Math.PI / 4 - Math.PI / 8;
        const dx = Math.cos(theta) * w / 2, dz = Math.sin(theta) * d / 2;
        lower.push(project(x + dx, low, z + dz));
        upper.push(project(x + dx * taper, high, z + dz * taper));
      }
      for (let i = 0; i < 8; i++) {
        const normal = i * Math.PI / 4;
        if (!renderer && sin * Math.cos(normal) + cos * Math.sin(normal) <= 0) continue;
        const next = (i + 1) % 8;
        polygon([upper[i], lower[i], lower[next], upper[next]], colors[i % 2]);
      }
      polygon(upper, colors[2]);
    }

    function objects(items, level) {
      if (!renderer) {
        const order = item => sin * item.x + cos * item.z + (item.y + item.h / 2) * lift;
        items = items.slice().sort((a, b) => order(a) - order(b));
      }
      for (const item of items) shape(item, level);
    }

    function marker(x, y, depth, radius, fill) {
      if (renderer) {
        const points = [];
        for (let i = 0; i < 12; i++) {
          const angle = i * Math.PI / 6;
          points.push([x + radius * Math.cos(angle), y + radius * Math.sin(angle), depth]);
        }
        renderer.face(points, fill);
        return;
      }
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
    }

    const sunY = selected ? -.44 : -.9;
    const [shadowX, shadowY] = project(1.2, sunY, 1.65);
    ctx.beginPath();
    ctx.ellipse(shadowX, shadowY, scale * (selected ? 7.8 : 9.4), scale * 2.15, .08, 0, Math.PI * 2);
    ctx.fillStyle = '#4f75652b';
    ctx.fill();
    if (!selected) {
      for (const item of landscape.surfaces) shape(item, 0);
      objects(landscape.back, 0);
    }
    const chips = [];
    for (const [index, floor] of floors.entries()) {
      const level = index * floorSpacing;
      if (index > 0) {
        for (const [x, z] of [[-6.68, -4.5], [-6.68, 4.5], [6.6, -4.5]]) {
          shape({ x, y: level - floorSpacing + 2.05, z, w: .25, h: floorSpacing - 2.05, d: .25, colors: material('#a3b7a8') }, 0);
        }
      }
      const layout = layoutFloor(floor, selected, time, cache, scale > 17);
      for (const item of layout.surfaces) shape(item, level);
      objects(layout.walls, level);
      objects(layout.objects, level);
      if (!selected && index === 0) objects(landscape.front, 0);
      if (scale > 9) {
        for (const { x, y, z, active } of layout.markers) {
          const [px, py, pz] = project(x, y + level, z);
          const radius = Math.max(2.2, Math.min(4, scale * .095));
          if (active) {
            marker(px, py, pz, radius * (1.5 + Math.sin(time * 4) * .2), '#a6c69b');
          }
          marker(px, py, pz, radius + .5, '#eff3e2');
          marker(px, py, pz, radius, active ? '#337f53' : '#84927d');
        }
      }
      if (!selected && scale > 12) {
        const [x, y] = project(width / 2, level + .08, depth / 2);
        chips.push({ floor, x, y });
      }
      hit.push({ floor: floor.id, points: deck(level, width, depth) });
    }
    renderer?.draw(ctx, w, h);
    for (const { floor, x, y } of chips) {
      const chip = String(floor.floor).padStart(2, '0');
      const chipX = Math.min(w - 39, x + 14), chipY = y - 12;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(chipX, y);
      ctx.strokeStyle = '#3b6b53';
      ctx.stroke();
      ctx.fillStyle = '#345c4d';
      ctx.beginPath();
      ctx.roundRect(chipX, chipY, 30, 24, 5);
      ctx.fill();
      ctx.fillStyle = '#eef4e7';
      ctx.font = '700 11px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(chip, chipX + 15, chipY + 12);
      hit.push({ floor: floor.id, points: [[chipX, chipY], [chipX + 30, chipY], [chipX + 30, chipY + 24], [chipX, chipY + 24]] });
    }
  }

  function tick(now) {
    frame = undefined;
    if (now - lastPaint >= 32 || !motion) {
      if (motion) animationTime = now / 1000;
      draw(animationTime);
      lastPaint = now;
    }
    if (motion && !document.hidden && floors.length) frame = requestAnimationFrame(tick);
  }

  function invalidate() {
    lastPaint = -Infinity;
    if (frame === undefined) frame = requestAnimationFrame(tick);
  }

  function rotate(by) {
    angle = Math.max(.34, Math.min(1.20, angle + by));
    invalidate();
  }

  canvas.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, start: event.clientX, angle };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    angle = Math.max(.34, Math.min(1.20, drag.angle + (event.clientX - drag.start) * .006));
    invalidate();
  });
  canvas.addEventListener('pointerup', event => {
    if (drag?.id !== event.pointerId) return;
    if (!selected && Math.abs(event.clientX - drag.start) < 5) {
      const rect = canvas.getBoundingClientRect();
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      const floor = hit.findLast(({ points }) => {
        const sides = points.map(([ax, ay], index) => {
          const [bx, by] = points[(index + 1) % points.length];
          return Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax));
        });
        return sides.every(side => side >= 0) || sides.every(side => side <= 0);
      });
      if (floor) onFloor(floor.floor);
    }
  });
  canvas.addEventListener('lostpointercapture', () => {
    drag = undefined;
    canvas.classList.remove('dragging');
  });
  new ResizeObserver(invalidate).observe(canvas);
  document.addEventListener('visibilitychange', invalidate);
  return {
    rotate,
    update(projects, focus) {
      if (selected !== focus) {
        selected = focus;
        zoom = 1;
      }
      floors = projects;
      cache.clear();
      invalidate();
    },
    zoom(by) {
      zoom = Math.max(.65, Math.min(1.8, zoom * by));
      invalidate();
    },
    reset() {
      angle = baseAngle;
      zoom = 1;
      invalidate();
    },
    setMotion(value) {
      motion = value;
      invalidate();
    },
  };
}

