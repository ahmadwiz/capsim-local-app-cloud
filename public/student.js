let sid, scenarioId, attemptId, questionId;

const requestedApiBase = new URLSearchParams(window.location.search).get('api');
const initialApiBase = setStudentApiBase(requestedApiBase || window.location.origin);
$('api-base').value = initialApiBase;
$('api-status').textContent = `Using ${initialApiBase}`;

$('api-settings').onsubmit = run(async e => {
  const selectedApiBase = setStudentApiBase(values(e.target).apiBase);
  sid = scenarioId = attemptId = questionId = undefined;
  $('workspace').hidden = true;
  $('api-status').textContent = `Using ${selectedApiBase}`;
  show({ api_server: selectedApiBase, message: 'API server selected. Log in to continue.' });
});

async function refresh() {
  const assigned = await api(`/v1/students/${sid}/scenarios/`);
  const catalog = await api('/v1/scenarios/');
  const ids = new Set(assigned.array.map(s => s.scenario_id));
  fillSelect($('scenarios'), catalog.array.filter(s => ids.has(s.scenario_id)), 'scenario_id', 'scenario_name');
  show(assigned);
}

$('login').onsubmit = run(async e => {
  const r = await api('/v1/login/', 'POST', values(e.target));
  sid = r.student_id;
  const p = await api(`/v1/students/${sid}`);
  for (const k of ['fname', 'lname', 'email']) $('profile').elements[k].value = p[k];
  $('workspace').hidden = false;
  $('answers').replaceChildren();
  $('question').textContent = 'Select a scenario.';
  $('results').hidden = true;
  $('graphic').hidden = true;
  await refresh();
  show(r);
});

$('register').onsubmit = run(async e => show(await api('/v1/students/', 'POST', values(e.target))));

$('profile').onsubmit = run(async e => show(await api(`/v1/students/${sid}`, 'PATCH', values(e.target))));

$('refresh').onclick = run(refresh);

async function next(current_question_id, answer_id) {
  const r = await api(
    '/v1/questions/next/',
    'POST',
    {
      scenario_id: scenarioId,
      current_question_id,
      answer_id,
      student_id: sid,
      attempt_id: attemptId
    }
  );
  show(r);
  $('answers').replaceChildren();
  $('question').textContent = r.finished ? 'Attempt completed.' : r.question_text;
  $('results').hidden = !r.finished;
  questionId = r.question_id;
  for (const a of r.array) {
    const button = document.createElement('button');
    button.textContent = a.answer_text;
    const qid = questionId;
    button.onclick = run(async () => next(qid, a.answer_id));
    $('answers').append(button);
  }
}

$('start').onclick = run(async () => {
  if (!$('scenarios').value) throw new Error('No assigned scenario selected');
  scenarioId = Number($('scenarios').value);
  const r = await api(`/v1/students/${sid}/scenarios/${scenarioId}`);
  attemptId = r.array.at(-1)?.attempt_id;
  if (!attemptId) throw new Error('No attempt available');
  $('graphic').hidden = true;
  await next(0, 0);
});

$('results').onclick = run(async () => {
  const r = await api(`/v1/results/${scenarioId}`, 'POST', { student_id: sid, attempt_id: attemptId });
  $('graphic').src = `data:image/svg+xml;base64,${r.graphic}`;
  $('graphic').hidden = false;
  show({ ...r, graphic: '(base64 image displayed above)' });
});
