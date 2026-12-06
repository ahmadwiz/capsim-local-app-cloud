// Shared local prototype data. Everything resets when Node stops.
let counter = 100;
const id = () => ++counter;
const db = {
  students: [
    {
      student_id: 1,
      username: 'student',
      password: 'student123',
      fname: 'Demo',
      lname: 'Student',
      email: 'student@example.test'
    }
  ],
  projects: [],
  attempts: []
};

function newProject(projectName, description = '') {
  const p = {
    projectId: id(),
    projectName,
    description,
    status: 'draft',
    startDate: '2020-01-01T00:00:00Z',
    endDate: '2099-12-31T23:59:59Z',
    studentIds: [],
    skills: [],
    characters: [],
    scenarios: [],
    resources: [],
    gadgets: [],
    messages: []
  };
  db.projects.push(p);
  return p;
}

const p = newProject('Workplace Communication', 'Answer a sample workplace question.');
p.status = 'active';
p.studentIds = [1];
p.skills.push({
  skillId: id(),
  skillName: 'Communication',
  description: 'Respond professionally'
});
p.characters.push({
  characterId: id(),
  characterName: 'Alex',
  jobTitle: 'Manager',
  description: 'Team lead'
});
const q = {
  scenarioId: id(),
  title: 'Deadline request',
  body: 'Your manager asks for a project update. What do you do?',
  senderCharacterId: p.characters[0].characterId,
  options: []
};
q.options.push(
  {
    optionId: id(),
    responseText: 'Send a clear update.',
    skillId: p.skills[0].skillId,
    nextScenarioId: null
  },
  {
    optionId: id(),
    responseText: 'Ignore the request.',
    skillId: p.skills[0].skillId,
    nextScenarioId: null
  }
);
p.scenarios.push(q);
p.messages.push({
  messageId: id(),
  scenarioId: q.scenarioId,
  messageType: 'email',
  sequenceNumber: 1,
  releaseCondition: 'immediate',
  resourceIds: []
});

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function find(list, key, value) {
  const item = list.find(x => x[key] === Number(value));
  if (!item) fail(404, `${key} not found`);
  return item;
}

function project(value) {
  return find(db.projects, 'projectId', value);
}

function student(value) {
  return find(db.students, 'student_id', value);
}

function required(body, ...keys) {
  for (const key of keys) if (body[key] === undefined || body[key] === null || body[key] === '')
    fail(400, `${key} is required`);
}

function pick(body, keys) {
  return Object.fromEntries(keys.filter(k => body[k] !== undefined).map(k => [k, body[k]]));
}

function attempts(p, studentId) {
  return db.attempts.filter(a => a.projectId === p.projectId && a.studentId === Number(studentId));
}

function score(a) {
  return a.responses.length ? Math.round(a.responses.reduce((n, r) => n + r.score, 0) / a.responses.length) : 0;
}

function latest(p, studentId) {
  return attempts(p, studentId).at(-1);
}

function results(p) {
  return p.studentIds.map(sid => {
    const s = student(sid);
    const a = latest(p, sid);
    return {
      studentId: sid,
      studentName: `${s.fname} ${s.lname}`,
      totalScore: a ? score(a) : 0,
      status: a?.finished ? 'completed' : a ? 'in_progress' : 'not_started'
    };
  });
}

module.exports = {
  db,
  id,
  newProject,
  fail,
  find,
  project,
  student,
  required,
  pick,
  attempts,
  score,
  latest,
  results
};

