let token;
const base = '/api/v1/faculty';
const f = (path, method = 'GET', body) => api(base + path, method, body, token);

function pid() {
  const value = Number($('projects').value);
  if (!value) throw new Error('Select a project');
  return value;
}

const pp = () => `/projects/${pid()}`;

async function load() {
  const path = pp();
  const [p, s, c, q, m] = await Promise.all([f(path), f(path + '/skills'), f(path + '/characters'), f(path + '/scenarios'), f(path + '/inbox')]);
  fillSelect($('skills'), s.skills, 'skillId', 'skillName');
  fillSelect($('characters'), c.characters, 'characterId', 'characterName');
  fillSelect($('questions'), q.scenarios, 'scenarioId', 'title');
  fillSelect($('branch'), q.scenarios, 'scenarioId', 'title');
  $('branch').prepend(new Option('End attempt', ''));
  $('branch').value = '';
  const questionDetails = await Promise.all(q.scenarios.map(x => f(`/scenarios/${x.scenarioId}`)));
  $('details').textContent = JSON.stringify(
    {
      project: p,
      skills: s.skills,
      characters: c.characters,
      questions: questionDetails,
      inbox: m.messages
    },
    null,
    2
  );
}

async function refresh(preferred) {
  const r = await f('/projects');
  fillSelect($('projects'), r.Projects, 'projectId', 'projectName');
  if (preferred) $('projects').value = String(preferred);
  if ($('projects').value) await load(); else $('details').textContent = 'No projects';
  show(r);
}

$('login').onsubmit = run(async e => {
  const r = await api('/api/v1/auth/login', 'POST', values(e.target));
  token = r.token;
  $('workspace').hidden = false;
  await refresh();
  show({ userID: r.userID, Role: r.Role });
});

$('project').onsubmit = run(async e => {
  const r = await f('/projects', 'POST', values(e.target));
  await refresh(r.projectId);
  show(r);
});

$('refresh').onclick = run(() => refresh());

$('load').onclick = run(load);

$('projects').onchange = run(load);
for (const [form, collection] of [['skill', 'skills'], ['character', 'characters'], ['scenario', 'scenarios']]) $('' + form).onsubmit = run(async e => {
  const b = values(e.target);
  if (form === 'scenario') b.senderCharacterId = Number(b.senderCharacterId);
  const r = await f(pp() + '/' + collection, 'POST', b);
  await load();
  show(r);
});

$('option').onsubmit = run(async e => {
  const b = values(e.target);
  b.skillId = Number(b.skillId);
  b.nextScenarioId = b.nextScenarioId ? Number(b.nextScenarioId) : null;
  if (!$('questions').value) throw new Error('Select a question');
  const r = await f(`/scenarios/${$('questions').value}/options`, 'POST', b);
  await load();
  show(r);
});

$('inbox').onclick = run(async () => {
  const r = await f(pp() + '/inbox/messages', 'POST', { scenarioId: Number($('questions').value), messageType: 'email' });
  await load();
  show(r);
});

$('preview').onclick = run(async () => show(await f(pp() + '/inbox/preview')));

$('assign').onsubmit = run(async e => show(await f(pp() + '/students', 'POST', { studentIds: [Number(values(e.target).studentId)] })));

$('activate').onclick = run(async () => {
  const r = await f(pp() + '/status', 'PATCH', { status: 'active' });
  await refresh(pid());
  show(r);
});

$('grades').onclick = run(async () => show(await f(pp() + '/results')));

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

for (const format of ['pdf', 'xlsx']) $(format).onclick = run(async () => download(await f(pp() + `/grades/export?format=${format}`), `grades.${format}`));

$('console').onsubmit = run(async e => {
  const form = e.target;
  const b = values(form);
  if (!b.path.startsWith(base + '/')) throw new Error('Use a faculty API path');
  let body = b.json.trim() ? JSON.parse(b.json) : undefined;
  if (form.elements.file.files.length) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(body ?? {})) fd.append(k, String(v));
    fd.append('file', form.elements.file.files[0]);
    body = fd;
  }
  if (b.method === 'GET') body = undefined;
  const r = await api(b.path, b.method, body, token);
  if (r instanceof Blob) download(r, 'report.' + (r.type.includes('pdf') ? 'pdf' : 'xlsx')); else show(r);
});
