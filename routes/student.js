const express = require('express');
const { db, id, fail, find, project, student, required, pick, attempts, score } = require('../store');
const router = express.Router();
const ok = (res, data = {}, status = 200) => res.status(status).json({
  status,
  error_message: '',
  ...data
});
const profile = s => pick(s, ['fname', 'lname', 'email']);

function assigned(sid, pid) {
  student(sid);
  const p = project(pid);
  if (!p.studentIds.includes(Number(sid))) fail(403, 'Scenario is not assigned to this student');
  return p;
}

function available(p) {
  return p.status === 'active' && Date.now() >= Date.parse(p.startDate) && Date.now() <= Date.parse(p.endDate);
}

function attempt(p, sid, aid) {
  return find(attempts(p, sid), 'attemptId', aid);
}

function question(p, qid) {
  return find(p.scenarios, 'scenarioId', qid);
}

function firstQuestion(p) {
  const m = [...p.messages].sort((a, b) => a.sequenceNumber - b.sequenceNumber).find(m => m.releaseCondition === 'immediate');
  return m ? question(p, m.scenarioId) : p.messages.length ? null : p.scenarios[0];
}

function questionOutput(res, a, p) {
  if (a.finished) return ok(res, {
    finished: true,
    question_id: 0,
    question_text: '',
    array: []
  });
  const q = question(p, a.currentQuestionId);
  return ok(
    res,
    {
      finished: false,
      question_id: q.scenarioId,
      question_text: q.body,
      array: q.options.map(o => ({ answer_id: o.optionId, answer_text: o.responseText }))
    }
  );
}

router.post(
  '/login/',
  (req, res) => {
    required(req.body, 'username', 'password');
    const s = db.students.find(s => s.username === req.body.username && s.password === req.body.password);
    if (!s) fail(401, 'Invalid credentials');
    ok(res, { student_id: s.student_id });
  }
);

router.get('/students/:id', (req, res) => ok(res, profile(student(req.params.id))));

router.patch(
  '/students/:id',
  (req, res) => {
    Object.assign(student(req.params.id), pick(req.body, ['fname', 'lname', 'email']));
    ok(res);
  }
);

router.post(
  '/students/',
  (req, res) => {
    required(req.body, 'fname', 'lname', 'email');
    if (db.students.some(s => s.email === req.body.email)) fail(409, 'Email already exists');
    const s = {
      student_id: id(),
      ...profile(req.body),
      username: req.body.email,
      password: 'student123'
    };
    db.students.push(s);
    ok(res, { student_id: s.student_id }, 201);
  }
);

router.get(
  '/students/:id/scenarios/',
  (req, res) => {
    const s = student(req.params.id);
    ok(
      res,
      {
        array: db.projects.filter(p => p.studentIds.includes(s.student_id) && available(p)).map(p => ({ scenario_id: p.projectId }))
      }
    );
  }
);

router.get(
  '/students/:id/scenarios/:scenarioId',
  (req, res) => {
    const sid = Number(req.params.id);
    const p = assigned(sid, req.params.scenarioId);
    let list = attempts(p, sid);
    // The standard has no create-attempt endpoint. Allocate the first attempt here.
    if (!list.length && available(p)) {
      db.attempts.push({
        attemptId: id(),
        projectId: p.projectId,
        studentId: sid,
        currentQuestionId: null,
        finished: false,
        responses: []
      });
      list = attempts(p, sid);
    }
    const a = list.at(-1);
    ok(
      res,
      {
        name: p.projectName,
        progress: a?.finished ? 'completed' : a?.currentQuestionId ? 'in_progress' : 'not_started',
        max_grade: 100.0,
        duedate: p.endDate,
        startdata: p.startDate,
        array: list.map(a => ({ attempt_id: a.attemptId }))
      }
    );
  }
);

router.get(
  '/scenarios/',
  (req, res) => ok(
    res,
    {
      array: db.projects.filter(available).map(p => ({ scenario_id: p.projectId, scenario_name: p.projectName }))
    }
  )
);

router.post(
  '/questions/next/',
  (req, res) => {
    const b = req.body;
    const keys = ['scenario_id', 'current_question_id', 'answer_id', 'student_id', 'attempt_id'];
    required(b, ...keys);
    if (!keys.every(k => Number.isInteger(b[k]))) fail(400, 'All IDs must be integers');
    const p = assigned(b.student_id, b.scenario_id);
    const a = attempt(p, b.student_id, b.attempt_id);
    if (!available(p)) fail(403, 'Scenario is not available');
    if (a.finished) return questionOutput(res, a, p);
    if (b.current_question_id === 0 && b.answer_id === 0) {
      if (a.currentQuestionId === null) {
        const q = firstQuestion(p);
        if (!q) fail(409, 'No questions configured');
        a.currentQuestionId = q.scenarioId;
      }
      return questionOutput(res, a, p);
    }
    if (b.current_question_id !== a.currentQuestionId) fail(409, 'Question is not current');
    const q = question(p, a.currentQuestionId);
    const o = find(q.options, 'optionId', b.answer_id);
    // Local scoring only: first listed answer earns 100, other answers earn 0.
    const next = o.nextScenarioId == null ? null : question(p, o.nextScenarioId);
    a.responses.push({
      responseId: id(),
      scenarioId: q.scenarioId,
      selectedOptionId: o.optionId,
      skillId: o.skillId,
      score: q.options[0].optionId === o.optionId ? 100 : 0
    });
    // Stop repeated questions to prevent cycles in demo content.
    a.finished = !next || a.responses.some(r => r.scenarioId === next.scenarioId);
    a.currentQuestionId = a.finished ? null : next.scenarioId;
    return questionOutput(res, a, p);
  }
);

router.post(
  '/results/:scenarioId',
  (req, res) => {
    required(req.body, 'student_id', 'attempt_id');
    const p = assigned(req.body.student_id, req.params.scenarioId);
    const a = attempt(p, req.body.student_id, req.body.attempt_id);
    if (!a.finished) fail(409, 'Attempt is not finished');
    const n = score(a);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="120"><rect width="400" height="120" fill="white"/><text x="20" y="30" font-size="20">Score: ${n}/100</text><rect x="20" y="50" width="360" height="30" fill="#ddd"/><rect x="20" y="50" width="${360 * n / 100}" height="30" fill="#2363a0"/></svg>`;
    ok(res, { graphic: Buffer.from(svg).toString('base64') });
  }
);
module.exports = router;
