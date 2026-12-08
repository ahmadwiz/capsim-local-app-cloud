const { test } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../server');

test(
  'Instructor API and faculty CMS share the same data',
  async () => {
    const server = app.listen(0, '127.0.0.1');
    try {
      await new Promise(resolve => server.once('listening', resolve));
      const url = `http://127.0.0.1:${server.address().port}`;
      const preflight = await fetch(url + '/v1/login/', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://another-team.example',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'content-type'
        }
      });
      assert.equal(preflight.status, 204);
      assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
      assert.match(preflight.headers.get('access-control-allow-methods'), /POST/);
      assert.match(preflight.headers.get('access-control-allow-headers'), /Content-Type/i);
      let token;
      async function call(path, method = 'GET', body, expected = 200) {
        const headers = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        if (body !== undefined) headers['Content-Type'] = 'application/json';
        const res = await fetch(url + path, {
          method,
          headers,
          body: body === undefined ? undefined : JSON.stringify(body)
        });
        const data = await res.json();
        assert.equal(res.status, expected, JSON.stringify(data));
        return data;
      }
      const student = await call('/v1/login/', 'POST', { username: 'student', password: 'student123' });
      assert.equal(student.student_id, 1);
      const created = await call('/v1/students/', 'POST', {
        fname: 'Test',
        lname: 'Person',
        email: 'test@example.test'
      }, 201);
      assert.ok(created.student_id);
      await call(`/v1/students/${created.student_id}`, 'PATCH', { fname: 'Updated' });
      assert.equal((await call(`/v1/students/${created.student_id}`)).fname, 'Updated');
      token = (await call('/api/v1/auth/login', 'POST', { Username: 'faculty', Password: 'faculty123' })).token;
      const base = '/api/v1/faculty';
      const p = await call(base + '/projects', 'POST', { projectName: 'Test Project', description: 'Integration test' }, 201);
      const path = base + `/projects/${p.projectId}`;
      const s = await call(path + '/skills', 'POST', { skillName: 'Leadership' }, 201);
      const c = await call(path + '/characters', 'POST', { characterName: 'Alex', jobTitle: 'Manager' }, 201);
      const q = await call(
        path + '/scenarios',
        'POST',
        {
          title: 'Question',
          body: 'What would you do?',
          senderCharacterId: c.characterId
        },
        201
      );
      const a = await call(
        base + `/scenarios/${q.scenarioId}/options`,
        'POST',
        {
          responseText: 'Respond',
          skillId: s.skillId,
          nextScenarioId: null
        },
        201
      );
      await call(
        base + `/scenarios/${q.scenarioId}/options`,
        'POST',
        {
          responseText: 'Ignore',
          skillId: s.skillId,
          nextScenarioId: null
        },
        201
      );
      await call(path + '/inbox/messages', 'POST', { scenarioId: q.scenarioId, messageType: 'email' }, 201);
      await call(path + '/students', 'POST', { studentIds: [1] });
      await call(path + '/status', 'PATCH', { status: 'active' });
      assert.ok((await call('/v1/scenarios/')).array.some(x => x.scenario_id === p.projectId));
      assert.ok((await call('/v1/students/1/scenarios/')).array.some(x => x.scenario_id === p.projectId));
      const detail = await call(`/v1/students/1/scenarios/${p.projectId}`);
      assert.equal(detail.name, 'Test Project');
      assert.ok(detail.startdata);
      const attempt_id = detail.array[0].attempt_id;
      const b = {
        scenario_id: p.projectId,
        student_id: 1,
        attempt_id
      };
      const question = await call('/v1/questions/next/', 'POST', {
        ...b,
        current_question_id: 0,
        answer_id: 0
      });
      assert.equal(question.question_id, q.scenarioId);
      assert.equal(question.array[0].answer_id, a.optionId);
      const finished = await call('/v1/questions/next/', 'POST', {
        ...b,
        current_question_id: q.scenarioId,
        answer_id: a.optionId
      });
      assert.equal(finished.finished, true);
      const r = await call(`/v1/results/${p.projectId}`, 'POST', { student_id: 1, attempt_id });
      assert.ok(Buffer.from(r.graphic, 'base64').toString().includes('Score: 100/100'));
      assert.equal((await call(path + '/results')).results[0].totalScore, 100);
      assert.equal((await call(path + '/students/1/responses')).responses[0].selectedOptionId, a.optionId);
      for (const format of ['pdf', 'xlsx']) {
        const res = await fetch(url + path + `/grades/export?format=${format}`, { headers: { Authorization: `Bearer ${token}` } });
        assert.equal(res.status, 200);
        assert.ok((await res.arrayBuffer()).byteLength > 0);
      }
    } finally {
      await new Promise(resolve => server.close(resolve));
    }
  }
);
