# CAPSIM Local Implementation — Copy-and-paste build guide

**Course:** Cloud Software Development | **Milestone:** Local Implementation

Follow this guide from top to bottom. Each numbered file section contains the **entire file**. Create the file at the indicated path in VS Code and paste only the contents of its code block (not the surrounding triple backticks). Do not paste this whole guide into a JavaScript file.

## 0. What this implementation does

One Node.js / Express application serves a basic student webpage and a basic faculty CMS. Both use the same in-memory backend. Docker runs the application locally. A second Compose file builds directly from the GitHub repository.

### Which API is the source of truth?

- **Student:** the instructor's `Client API Standard.html` inside the ZIP you supplied. Use `/v1/` paths, snake_case JSON fields, and `status` / `error_message` responses. Do not implement the conflicting student routes from the group documentation instead.
- **Faculty:** the group's [Public API Documentation](https://ericjonnes.github.io/capsim-api-documentation/public-api.html). Use `/api/v1/faculty/...` and `/api/v1/auth/login` for faculty authentication. Retain documented camelCase and unusual casing where relevant.
- **Architecture:** your SRS and Database Schema & App Structure document guide the separation of responsibilities. The private grading and progression logic stays on the backend, not exposed as public endpoints.

The instructor and faculty documents use “scenario” differently. In this prototype, an instructor scenario is a faculty project, and an instructor question is a faculty scenario within that project. An instructor answer is a faculty response option. That is an implementation assumption, not a rule stated by your professor. It lets faculty-created content appear in the actual student workflow.

### Instructor API coverage

| Method | Exact path | Purpose |
|---|---|---|
| POST | `/v1/login/` | Login; return `student_id` |
| GET | `/v1/students/:id` | Read student profile |
| PATCH | `/v1/students/:id` | Update student profile |
| POST | `/v1/students/` | Create a student |
| GET | `/v1/students/:id/scenarios/` | List assigned, available scenarios |
| GET | `/v1/students/:id/scenarios/:scenario_id` | Scenario metadata and attempt IDs |
| GET | `/v1/scenarios/` | List available scenarios |
| POST | `/v1/questions/next/` | Start, resume, or advance an attempt |
| POST | `/v1/results/:scenario_id` | Return base64-encoded score graphic |

The literal JSON field `startdata` is retained because that is how the instructor's document spells it. The parameter names used internally in Express do not change the HTTP paths.

### Decisions for the parts the standard does not specify

- `status` is the numeric HTTP status; `error_message` is an empty string on success. Arrays of records use actual JSON objects, e.g. `{"array":[{"scenario_id":101}]}`.
- `progress` uses `not_started`, `in_progress`, `completed`. Date fields use ISO 8601. A first attempt is allocated on the scenario detail GET because the standard has no explicit attempt creation endpoint. Only one attempt per assigned scenario is supported in this prototype.
- Start/resume by sending `current_question_id: 0` and `answer_id: 0`. A completed attempt returns `finished: true`, `question_id: 0`, empty `question_text`, and an empty `array`.
- The result graphic is a base64 SVG image, without the data-URL prefix. The browser supplies that prefix. The standard does not specify the image format; confirm if the instructor expects PNG instead.
- The faculty option-creation table places `optionId` in the input even though it describes a new identifier. The server allocates it and returns it with `success`. The faculty grade override input table is incomplete; use `newScore` (or `score`) and `comment`. Faculty tokens use the Authorization Bearer header (the docs do not specify token transport).
- The first option added to each question earns 100; other options earn 0. The attempt score is the average of its answers. This is a demonstration scoring rule, not the real CAPSIM scoring algorithm. Branching follows `nextScenarioId`; null finishes the attempt. The first configured immediate inbox entry determines the starting question (or first faculty scenario if no inbox is configured).
- Faculty resource uploads, gadgets and inbox configuration are stored and editable, but the instructor student API does not define delivery endpoints for these. Full timed release, student resource viewing, messaging, multiple attempts and real reporting policies are deferred. Faculty grade exports are basic PDF/XLSX files.
- Data resets on restart. The database design is not implemented as SQL in this milestone. Demo credentials are deliberately local-only; student IDs are not authentication and demo passwords are not secure. Do not use real student records or deploy this version publicly. Faculty access is protected by an in-memory demo token. All accounts and data should be synthetic.

The provided code has implementations for the nine instructor HTTP operations and the documented faculty route families. The faculty webpage includes normal forms for the core workflow and a JSON request console for the remaining faculty routes, rather than separate polished screens for every feature.

## 1. Create the project folder

Open Terminal on your Mac. Choose where you want the project to live. Run:

```bash
mkdir -p capsim-local-app
cd capsim-local-app
mkdir -p routes public test
code .
```

If `code .` is unavailable, open VS Code and use File > Open Folder. Select `capsim-local-app`.

Your completed project will look like this:

```text
capsim-local-app/
├── package.json
├── package-lock.json       # generated by npm install; commit it
├── .gitignore
├── .dockerignore
├── Dockerfile
├── compose.yaml
├── store.js
├── routes/
│   ├── student.js
│   └── faculty.js
├── server.js
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── common.js
│   ├── student.html
│   ├── student.js
│   ├── faculty.html
│   └── faculty.js
├── test/
│   └── api.test.js
├── README.md
└── compose.github.yaml
```

Install Node.js 22 (if not already installed), Git, and Docker Desktop. Check with `node -v`, `npm -v`, `git --version`, `docker --version`, and `docker compose version`. Start Docker Desktop before using Compose.

## 2. Create `package.json`

Defines the dependencies and the commands used by the Docker container. After saving this file, run `npm install` in the project root. This generates `package-lock.json`; do not write it by hand. If npm prints dependency warnings, inspect them rather than applying force upgrades blindly.

```json
{
  "name": "capsim-local-app",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "start": "node server.js",
    "test": "node --test"
  },
  "dependencies": {
    "express": "^5.1.0",
    "multer": "^2.0.2",
    "pdfkit": "^0.17.2",
    "exceljs": "^4.4.0"
  }
}
```

Run this in the VS Code terminal now:

```bash
npm install
```

## 3. Create `.gitignore`

Prevents dependencies and local secrets from being committed.

```gitignore
node_modules/
.env
.DS_Store
npm-debug.log*
```

## 4. Create `.dockerignore`

Keeps unnecessary files out of the Docker build context.

```text
node_modules
.git
.env
npm-debug.log*
```

## 5. Create `Dockerfile`

Builds the Node.js environment and starts the server. The application listens on container port 3000.

```dockerfile
FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .

EXPOSE 3000

CMD ["npm", "start"]
```

## 6. Create `compose.yaml`

Initial Compose script builds from your local folder and exposes port 3000 on your own computer only. Save it now, but wait until all the files are created before running it.

```yaml
services:
  capsim-app:
    build: .
    ports:
      - "127.0.0.1:3000:3000"
```

## 7. Create `store.js`

Shared sample data, ID allocation, lookup helpers, and basic score calculations. One working sample project is preloaded.

```javascript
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
```

## 8. Create `routes/student.js`

Implements the instructor standard, including all nine operations. Notice the path prefix is added later in server.js; do not add /v1 twice.

```javascript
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
```

## 9. Create `routes/faculty.js`

Implements the group faculty API: projects, skills, questions, answer options, characters, resources, gadgets, inbox, student assignments, availability, grades and exports. The CRUD loop avoids repeating almost identical route code.

```javascript
const express = require('express');
const multer = require('multer');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const { randomUUID } = require('node:crypto');
const { db, id, newProject, fail, find, project, student, required, pick, latest, results } = require('../store');
const router = express.Router();
const tokens = new Set();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
const json = (res, data, status = 200) => res.status(status).json(data);
const success = (res, data = {}, status = 200) => json(res, { ...data, success: true }, status);

function remove(list, item) {
  list.splice(list.indexOf(item), 1);
}

function locate(collection, key, value) {
  for (const p of db.projects) {
    const item = p[collection].find(x => x[key] === Number(value));
    if (item) return { p, item };
  }
  fail(404, `${key} not found`);
}

function option(value) {
  for (const p of db.projects) for (const q of p.scenarios) {
    const item = q.options.find(o => o.optionId === Number(value));
    if (item) return {
      p,
      q,
      item
    };
  }
  fail(404, 'optionId not found');
}

function login(req, res) {
  const { Username, Password } = req.body;
  if (Username !== 'faculty' || Password !== 'faculty123') fail(401, 'Invalid faculty credentials');
  const token = randomUUID();
  tokens.add(token);
  json(res, {
    token,
    userID: 2,
    Role: 'faculty'
  });
}

function auth(req, res, next) {
  const token = req.get('Authorization')?.replace(/^Bearer /i, '') || req.get('authenticationToken');
  if (!tokens.has(token)) fail(401, 'Faculty login required');
  next();
}

router.use(auth);

router.get(
  '/projects',
  (req, res) => json(
    res,
    {
      Projects: db.projects.map(p => ({
        projectId: p.projectId,
        projectName: p.projectName,
        Status: p.status
      }))
    }
  )
);

router.post(
  '/projects',
  (req, res) => {
    required(req.body, 'projectName');
    const p = newProject(req.body.projectName, req.body.description ?? req.body.Description ?? '');
    json(res, {
      projectId: p.projectId,
      projectName: p.projectName,
      Success: true
    }, 201);
  }
);

router.get(
  '/projects/:projectId',
  (req, res) => json(
    res,
    pick(project(req.params.projectId), ['projectId', 'projectName', 'description', 'status', 'startDate', 'endDate'])
  )
);

router.patch(
  '/projects/:projectId',
  (req, res) => {
    const p = project(req.params.projectId);
    Object.assign(p, pick(req.body, ['projectName', 'description']));
    success(res, { projectId: p.projectId });
  }
);

router.delete(
  '/projects/:projectId',
  (req, res) => {
    const p = project(req.params.projectId);
    remove(db.projects, p);
    db.attempts = db.attempts.filter(a => a.projectId !== p.projectId);
    success(res, { message: 'Project deleted' });
  }
);

router.post(
  '/projects/:projectId/copy',
  (req, res) => {
    const src = project(req.params.projectId);
    const p = newProject(`${src.projectName} (copy)`, src.description);
    const maps = {};
    for (const [collection, key] of [
      ['skills', 'skillId'],
      ['characters', 'characterId'],
      ['scenarios', 'scenarioId'],
      ['resources', 'resourceId'],
      ['gadgets', 'gadgetId'],
      ['messages', 'messageId']
    ]) {
      maps[collection] = new Map();
      p[collection] = src[collection].map(old => {
        const item = structuredClone(old);
        item[key] = id();
        maps[collection].set(old[key], item[key]);
        return item;
      });
    }
    for (const q of p.scenarios) {
      q.senderCharacterId = maps.characters.get(q.senderCharacterId) ?? null;
      for (const o of q.options) {
        o.optionId = id();
        o.skillId = maps.skills.get(o.skillId) ?? null;
        o.nextScenarioId = maps.scenarios.get(o.nextScenarioId) ?? null;
      }
    }
    for (const r of p.resources) if (r.scenarioId) r.scenarioId = maps.scenarios.get(r.scenarioId) ?? null;
    for (const m of p.messages) {
      m.scenarioId = maps.scenarios.get(m.scenarioId);
      m.resourceIds = m.resourceIds.map(r => maps.resources.get(r)).filter(Boolean);
    }
    success(res, { newProjectId: p.projectId, projectName: p.projectName }, 201);
  }
);
// Skills, characters, gadgets and resources use the same CRUD pattern.
for (const [collection, key, fields, requiredFields] of [
  ['skills', 'skillId', ['skillName', 'description'], ['skillName']],
  [
    'characters',
    'characterId',
    ['characterName', 'jobTitle', 'description'],
    ['characterName', 'jobTitle']
  ],
  [
    'gadgets',
    'gadgetId',
    ['gadgetName', 'gadgetType', 'configuration'],
    ['gadgetName', 'gadgetType', 'configuration']
  ],
  ['resources', 'resourceId', ['resourceName', 'description'], ['resourceName']]
]) {
  const middleware = collection === 'resources' ? [upload.single('file')] : [];
  router.get(
    `/projects/:projectId/${collection}`,
    (req, res) => {
      const p = project(req.params.projectId);
      json(res, {
        [collection]: p[collection].map(x => pick(x, [key, ...fields.filter(f => f !== 'configuration')]))
      });
    }
  );
  router.post(
    `/projects/:projectId/${collection}`,
    ...middleware,
    (req, res) => {
      const p = project(req.params.projectId);
      required(req.body, ...requiredFields);
      const item = { [key]: id(), ...pick(req.body, fields) };
      if (collection === 'resources') {
        if (!req.file) fail(400, 'Upload a file');
        item.fileName = req.file.originalname;
        item.file = req.file.buffer.toString('base64');
        item.visibility = 'always';
      }
      p[collection].push(item);
      success(res, { [key]: item[key] }, 201);
    }
  );
  router.patch(
    `/${collection}/:${key}`,
    ...middleware,
    (req, res) => {
      const { item } = locate(collection, key, req.params[key]);
      Object.assign(item, pick(req.body, fields));
      if (req.file) {
        item.fileName = req.file.originalname;
        item.file = req.file.buffer.toString('base64');
      }
      success(res, { [key]: item[key] });
    }
  );
  router.delete(
    `/${collection}/:${key}`,
    (req, res) => {
      const { p, item } = locate(collection, key, req.params[key]);
      if (collection === 'skills' && p.scenarios.some(q => q.options.some(o => o.skillId === item[key])))
        fail(409, 'Skill is in use');
      if (collection === 'characters' && p.scenarios.some(q => q.senderCharacterId === item[key]))
        fail(409, 'Character is in use');
      if (collection === 'resources')
        for (const m of p.messages) m.resourceIds = m.resourceIds.filter(x => x !== item[key]);
      remove(p[collection], item);
      success(res, { message: 'Deleted' });
    }
  );
}

router.patch(
  '/resources/:resourceId/visibility',
  (req, res) => {
    const { p, item } = locate('resources', 'resourceId', req.params.resourceId);
    const { visibility, scenarioId } = req.body;
    if (!['always', 'after_scenario'].includes(visibility)) fail(400, 'Invalid visibility');
    item.scenarioId = visibility === 'after_scenario' ? find(p.scenarios, 'scenarioId', scenarioId).scenarioId : null;
    item.visibility = visibility;
    success(res, { resourceId: item.resourceId, visibility });
  }
);

router.get(
  '/projects/:projectId/scenarios',
  (req, res) => json(res, {
    scenarios: project(req.params.projectId).scenarios.map(q => pick(q, ['scenarioId', 'title', 'body']))
  })
);

router.post(
  '/projects/:projectId/scenarios',
  (req, res) => {
    const p = project(req.params.projectId);
    required(req.body, 'title', 'body', 'senderCharacterId');
    const c = find(p.characters, 'characterId', req.body.senderCharacterId);
    const q = {
      scenarioId: id(),
      title: req.body.title,
      body: req.body.body,
      senderCharacterId: c.characterId,
      options: []
    };
    p.scenarios.push(q);
    success(res, { scenarioId: q.scenarioId }, 201);
  }
);

router.get(
  '/scenarios/:scenarioId',
  (req, res) => json(res, locate('scenarios', 'scenarioId', req.params.scenarioId).item)
);

router.patch(
  '/scenarios/:scenarioId',
  (req, res) => {
    const { p, item } = locate('scenarios', 'scenarioId', req.params.scenarioId);
    const fields = pick(req.body, ['title', 'body', 'senderCharacterId']);
    if (fields.senderCharacterId !== undefined)
      fields.senderCharacterId = find(p.characters, 'characterId', fields.senderCharacterId).characterId;
    Object.assign(item, fields);
    success(res, { scenarioId: item.scenarioId });
  }
);

router.delete(
  '/scenarios/:scenarioId',
  (req, res) => {
    const { p, item } = locate('scenarios', 'scenarioId', req.params.scenarioId);
    if (db.attempts.some(a => a.projectId === p.projectId))
      fail(409, 'Cannot delete questions after attempts exist');
    remove(p.scenarios, item);
    p.messages = p.messages.filter(m => m.scenarioId !== item.scenarioId);
    for (const q of p.scenarios) for (const o of q.options) if (o.nextScenarioId === item.scenarioId) o.nextScenarioId = null;
    success(res, { message: 'Scenario deleted' });
  }
);

router.post(
  '/scenarios/:scenarioId/options',
  (req, res) => {
    const { p, item } = locate('scenarios', 'scenarioId', req.params.scenarioId);
    required(req.body, 'responseText', 'skillId');
    const skillId = find(p.skills, 'skillId', req.body.skillId).skillId;
    const nextScenarioId = req.body.nextScenarioId == null ? null : find(p.scenarios, 'scenarioId', req.body.nextScenarioId).scenarioId;
    const o = {
      optionId: id(),
      responseText: req.body.responseText,
      skillId,
      nextScenarioId
    };
    item.options.push(o);
    success(res, { optionId: o.optionId }, 201);
  }
);

router.patch(
  '/options/:optionId',
  (req, res) => {
    const { p, item } = option(req.params.optionId);
    const f = pick(req.body, ['responseText', 'nextScenarioId']);
    if (f.nextScenarioId != null)
      f.nextScenarioId = find(p.scenarios, 'scenarioId', f.nextScenarioId).scenarioId;
    Object.assign(item, f);
    success(res, { optionId: item.optionId });
  }
);

router.delete(
  '/options/:optionId',
  (req, res) => {
    const { p, q, item } = option(req.params.optionId);
    if (db.attempts.some(a => a.projectId === p.projectId))
      fail(409, 'Cannot delete options after attempts exist');
    remove(q.options, item);
    success(res, { message: 'Option deleted' });
  }
);

router.get(
  '/projects/:projectId/inbox',
  (req, res) => json(
    res,
    {
      messages: project(req.params.projectId).messages.map(m => pick(m, ['messageId', 'scenarioId', 'messageType', 'sequenceNumber', 'releaseCondition']))
    }
  )
);

router.post(
  '/projects/:projectId/inbox/messages',
  (req, res) => {
    const p = project(req.params.projectId);
    const q = find(p.scenarios, 'scenarioId', req.body.scenarioId);
    if (!['email', 'instant_message'].includes(req.body.messageType)) fail(400, 'Invalid messageType');
    const m = {
      messageId: id(),
      scenarioId: q.scenarioId,
      messageType: req.body.messageType,
      sequenceNumber: p.messages.length + 1,
      releaseCondition: 'immediate',
      resourceIds: []
    };
    p.messages.push(m);
    success(res, { messageId: m.messageId }, 201);
  }
);

router.patch(
  '/inbox/messages/:messageId',
  (req, res) => {
    const { item } = locate('messages', 'messageId', req.params.messageId);
    const f = pick(req.body, ['sequenceNumber', 'releaseCondition']);
    if (f.releaseCondition && !['immediate', 'after_previous'].includes(f.releaseCondition))
      fail(400, 'Invalid release condition');
    Object.assign(item, f);
    success(res, { messageId: item.messageId });
  }
);

router.delete(
  '/inbox/messages/:messageId',
  (req, res) => {
    const { p, item } = locate('messages', 'messageId', req.params.messageId);
    remove(p.messages, item);
    success(res, { message: 'Message removed' });
  }
);

router.post(
  '/inbox/messages/:messageId/resources',
  (req, res) => {
    const { p, item } = locate('messages', 'messageId', req.params.messageId);
    const r = find(p.resources, 'resourceId', req.body.resourceId);
    if (!item.resourceIds.includes(r.resourceId)) item.resourceIds.push(r.resourceId);
    success(res, { messageId: item.messageId, resourceId: r.resourceId });
  }
);

router.get(
  '/projects/:projectId/inbox/preview',
  (req, res) => {
    const p = project(req.params.projectId);
    json(
      res,
      {
        messages: [...p.messages].sort((a, b) => a.sequenceNumber - b.sequenceNumber).map(m => {
          const q = find(p.scenarios, 'scenarioId', m.scenarioId);
          return {
            messageId: m.messageId,
            subject: q.title,
            senderName: p.characters.find(c => c.characterId === q.senderCharacterId)?.characterName ?? '',
            sequenceNumber: m.sequenceNumber
          };
        })
      }
    );
  }
);

router.post(
  '/projects/:projectId/students',
  (req, res) => {
    const p = project(req.params.projectId);
    if (!Array.isArray(req.body.studentIds)) fail(400, 'studentIds must be an array');
    const ids = req.body.studentIds.map(s => student(s).student_id);
    const before = p.studentIds.length;
    p.studentIds = [...new Set([...p.studentIds, ...ids])];
    success(res, { assignedCount: p.studentIds.length - before });
  }
);

router.delete(
  '/projects/:projectId/students/:studentId',
  (req, res) => {
    const p = project(req.params.projectId);
    p.studentIds = p.studentIds.filter(s => s !== Number(req.params.studentId));
    success(res, { message: 'Student removed' });
  }
);

router.patch(
  '/projects/:projectId/availability',
  (req, res) => {
    const p = project(req.params.projectId);
    const { startDate, endDate } = req.body;
    if (!Number.isFinite(Date.parse(startDate)) || !Number.isFinite(Date.parse(endDate)) || Date.parse(startDate) > Date.parse(endDate))
      fail(400, 'Invalid date range');
    Object.assign(p, { startDate, endDate });
    success(res, { projectId: p.projectId });
  }
);

router.patch(
  '/projects/:projectId/status',
  (req, res) => {
    const p = project(req.params.projectId);
    if (!['draft', 'active', 'completed'].includes(req.body.status)) fail(400, 'Invalid status');
    p.status = req.body.status;
    success(res, { projectId: p.projectId, status: p.status });
  }
);

router.get(
  '/projects/:projectId/results',
  (req, res) => json(res, { results: results(project(req.params.projectId)) })
);

function studentAttempt(req) {
  const p = project(req.params.projectId);
  const sid = student(req.params.studentId).student_id;
  if (!p.studentIds.includes(sid)) fail(404, 'Student not assigned');
  return { p, a: latest(p, sid) };
}

router.get(
  '/projects/:projectId/students/:studentId/responses',
  (req, res) => {
    const { a } = studentAttempt(req);
    json(
      res,
      {
        responses: (a?.responses ?? []).map(r => pick(r, ['responseId', 'scenarioId', 'selectedOptionId', 'score']))
      }
    );
  }
);

router.get(
  '/projects/:projectId/students/:studentId/skills',
  (req, res) => {
    const { p, a } = studentAttempt(req);
    json(
      res,
      {
        skillScores: p.skills.map(s => {
          const rs = (a?.responses ?? []).filter(r => r.skillId === s.skillId);
          return {
            skillId: s.skillId,
            skillName: s.skillName,
            score: rs.length ? Math.round(rs.reduce((n, r) => n + r.score, 0) / rs.length) : 0
          };
        })
      }
    );
  }
);

router.patch(
  '/projects/:projectId/students/:studentId/responses/:responseId',
  (req, res) => {
    const { a } = studentAttempt(req);
    const r = find(a?.responses ?? [], 'responseId', req.params.responseId);
    const value = req.body.newScore ?? req.body.score;
    if (!Number.isInteger(value) || value < 0 || value > 100) fail(400, 'Score must be an integer from 0 to 100');
    r.score = value;
    r.comment = req.body.comment ?? '';
    success(res, { responseId: r.responseId, updatedScore: r.score });
  }
);

router.get(
  '/projects/:projectId/grades/export',
  async (req, res) => {
    const p = project(req.params.projectId);
    const rows = results(p);
    if (req.query.format === 'pdf') {
      res.type('application/pdf').attachment('grades.pdf');
      const doc = new PDFDocument();
      doc.pipe(res);
      doc.fontSize(18).text(p.projectName);
      for (const r of rows) doc.fontSize(12).text(`${r.studentName}: ${r.totalScore} (${r.status})`);
      doc.end();
    }
    else if (req.query.format === 'xlsx') {
      const wb = new ExcelJS.Workbook();
      const sheet = wb.addWorksheet('Grades');
      sheet.addRow(['Student ID', 'Student', 'Score', 'Status']);
      rows.forEach(r => sheet.addRow([r.studentId, r.studentName, r.totalScore, r.status]));
      const buf = await wb.xlsx.writeBuffer();
      res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').attachment('grades.xlsx').send(Buffer.from(buf));
    }
    else fail(400, 'format must be pdf or xlsx');
  }
);
module.exports = { router, login };
```

## 10. Create `server.js`

Connects both routers, enables JSON parsing, serves the frontends and starts the app.

```javascript
const express = require('express');
const path = require('node:path');
const student = require('./routes/student');
const faculty = require('./routes/faculty');
const app = express();

app.use(express.json({ limit: '1mb' }));

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use('/v1', student);

app.post('/api/v1/auth/login', faculty.login);

app.use('/api/v1/faculty', faculty.router);

app.use(express.static(path.join(__dirname, 'public')));

app.use((req, res) => res.status(404).json({ status: 404, error_message: 'Route not found' }));

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 500);
  res.status(status).json({ status, error_message: status === 500 ? 'Internal server error' : err.message });
  if (status === 500) console.error(err);
});
if (require.main === module)
  app.listen(3000, '0.0.0.0', () => console.log('CAPSIM: http://localhost:3000'));
module.exports = app;
```

## 11. Create `public/index.html`

Simple landing page linking to both applications.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>CAPSIM Local</title>
    <link rel="stylesheet" href="/styles.css">
  </head>
  <body>
    <main>
      <h1>CAPSIM Local</h1>
      <p>Choose an application.</p>
      <a href="/student.html">Student client</a>
      |
      <a href="/faculty.html">Faculty CMS</a>
    </main>
  </body>
</html>
```

## 12. Create `public/styles.css`

Basic shared styling. The assignment does not require a polished UI.

```css
* {
  box-sizing: border-box;
}

body {
  font: 16px system-ui, sans-serif;
  margin: 0;
  color: #17202a;
  background: #f4f6f8;
}

main {
  max-width: 900px;
  margin: 30px auto;
  padding: 20px;
}

section {
  background: white;
  padding: 20px;
  border: 1px solid #ddd;
  border-radius: 8px;
  margin-bottom: 16px;
}

label {
  display: block;
  margin: 8px 0;
}

input, select, textarea, button {
  font: inherit;
  padding: 8px;
  margin: 4px;
}

input, textarea, select {
  max-width: 100%;
}

textarea {
  width: 100%;
  min-height: 80px;
}

button {
  cursor: pointer;
  background: #245a91;
  color: white;
  border: 0;
  border-radius: 4px;
}

button:disabled {
  opacity: .5;
  cursor: default;
}

pre {
  background: #eef1f4;
  padding: 12px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

img {
  max-width: 100%;
}

[hidden] {
  display: none !important;
}
```

## 13. Create `public/common.js`

Shared browser functions for fetch requests, form values and API output.

```javascript
const $ = id => document.getElementById(id);

async function api(path, method = 'GET', body, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const res = await fetch(
    path,
    {
      method,
      headers,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body)
    }
  );
  const type = res.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await res.json() : await res.blob();
  if (!res.ok) throw new Error(data.error_message || `HTTP ${res.status}`);
  return data;
}

function show(data) {
  $('output').textContent = JSON.stringify(data, null, 2);
}

function run(fn) {
  return async event => {
    event?.preventDefault();
    const b = event?.submitter || (event?.currentTarget?.tagName === 'BUTTON' ? event.currentTarget : null);
    if (b) b.disabled = true;
    try {
      await fn(event);
    } catch (e) {
      $('output').textContent = e.message;
    } finally {
      if (b) b.disabled = false;
    }
  };
}

function values(form) {
  return Object.fromEntries(new FormData(form));
}

function fillSelect(select, items, key, label) {
  select.replaceChildren();
  for (const item of items) {
    const opt = document.createElement('option');
    opt.value = item[key];
    opt.textContent = `${item[label] ?? item[key]} (${item[key]})`;
    select.append(opt);
  }
}
```

## 14. Create `public/student.html`

Student login, registration, profile, assigned scenario, question and results interface.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Student Client</title>
    <link rel="stylesheet" href="/styles.css">
    <script defer src="/common.js"></script>
    <script defer src="/student.js"></script>
  </head>
  <body>
    <main>
      <a href="/">Home</a>
      <h1>Student Client</h1>
      <section>
        <h2>Login</h2>
        <form id="login">
          <label>Username <input name="username" value="student" required></label>
          <label>Password <input name="password" type="password" value="student123" required></label>
          <button>Login</button>
        </form>
      </section>
      <section>
        <h2>Create a demo student</h2>
        <form id="register">
          <input name="fname" placeholder="First name" required>
          <input name="lname" placeholder="Last name" required>
          <input name="email" type="email" placeholder="Email" required>
          <button>Create</button>
        </form>
        <p>New accounts use their email as username and the demo password student123.</p>
      </section>
      <section id="workspace" hidden>
        <h2>Student profile</h2>
        <form id="profile">
          <input name="fname" required>
          <input name="lname" required>
          <input name="email" type="email" required>
          <button>Save profile</button>
        </form>
        <h2>Assigned scenarios</h2>
        <button id="refresh">Refresh scenarios</button>
        <select id="scenarios">
        </select>
        <button id="start">Start / resume</button>
        <h2>Question</h2>
        <p id="question">Select a scenario.</p>
        <div id="answers">
        </div>
        <button id="results" hidden>View results</button>
        <p><img id="graphic" alt="Results score graphic" hidden></p>
      </section>
      <section>
        <h2>API response</h2>
        <pre id="output">Log in to begin.</pre>
      </section>
    </main>
  </body>
</html>
```

## 15. Create `public/student.js`

Calls only the instructor endpoints for student behavior. Displays the JSON responses and renders the results graphic.

```javascript
let sid, scenarioId, attemptId, questionId;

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
```

## 16. Create `public/faculty.html`

Faculty login and basic project management interface. Includes a request console for other faculty endpoints.

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Faculty CMS</title>
    <link rel="stylesheet" href="/styles.css">
    <script defer src="/common.js"></script>
    <script defer src="/faculty.js"></script>
  </head>
  <body>
    <main>
      <a href="/">Home</a>
      <h1>Faculty CMS</h1>
      <section>
        <h2>Faculty login</h2>
        <form id="login">
          <input name="Username" value="faculty" required>
          <input name="Password" type="password" value="faculty123" required>
          <button>Login</button>
        </form>
      </section>
      <div id="workspace" hidden>
        <section>
          <h2>Dashboard</h2>
          <form id="project">
            <input name="projectName" placeholder="Project name" required>
            <input name="description" placeholder="Description">
            <button>Create project</button>
          </form>
          <select id="projects">
          </select>
          <button id="load">Load selected project</button>
          <button id="refresh">Refresh projects</button>
          <pre id="details"></pre>
        </section>
        <section>
          <h2>Configure project</h2>
          <form id="skill">
            <input name="skillName" placeholder="Skill name" required>
            <input name="description" placeholder="Description">
            <button>Add skill</button>
          </form>
          <form id="character">
            <input name="characterName" placeholder="Character name" required>
            <input name="jobTitle" placeholder="Job title" required>
            <input name="description" placeholder="Description">
            <button>Add character</button>
          </form>
          <form id="scenario">
            <input name="title" placeholder="Question title" required>
            <label>Character <select id="characters" name="senderCharacterId" required></select></label>
            <textarea name="body" placeholder="Question text" required></textarea>
            <button>Add question</button>
          </form>
          <form id="option">
            <label>Question <select id="questions" required></select></label>
            <label>Skill <select id="skills" name="skillId" required></select></label>
            <input name="responseText" placeholder="Answer text" required>
            <label>Next question (optional) <select id="branch" name="nextScenarioId"></select></label>
            <button>Add answer</button>
          </form>
          <button id="inbox">Add selected question to inbox</button>
          <button id="preview">Preview inbox</button>
        </section>
        <section>
          <h2>Assign and publish</h2>
          <form id="assign">
            <input name="studentId" type="number" min="1" value="1" required>
            <button>Assign student</button>
          </form>
          <button id="activate">Set active</button>
          <button id="grades">View student results</button>
          <button id="pdf">Download PDF</button>
          <button id="xlsx">Download XLSX</button>
        </section>
        <section>
          <h2>Additional faculty API testing</h2>
          <p>Use the documented faculty paths to test edit/delete/copy, resources, gadgets, availability, feedback and other management routes.</p>
          <form id="console">
            <select name="method">
              <option>GET</option>
              <option>POST</option>
              <option>PATCH</option>
              <option>DELETE</option>
            </select>
            <input name="path" value="/api/v1/faculty/projects" size="45" required>
            <textarea name="json" placeholder='JSON body, e.g. {"status":"draft"}'></textarea>
            <label>Optional resource file <input name="file" type="file"></label>
            <button>Send request</button>
          </form>
        </section>
      </div>
      <section>
        <h2>API response</h2>
        <pre id="output">Log in to begin.</pre>
      </section>
    </main>
  </body>
</html>
```

## 17. Create `public/faculty.js`

Connects the CMS forms to the documented faculty API.

```javascript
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
```

## 18. Create `test/api.test.js`

Automated integration test for all nine instructor operations, a faculty-created project, grading and file exports.

```javascript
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
```

## 19. Create `README.md`

Repository instructions for your group and professor.

```markdown
# CAPSIM Local Implementation

Node.js / Express backend with two basic browser clients. The student API follows the instructor's Client App API Standard (`/v1/`); faculty routes follow the group's API documentation (`/api/v1/faculty/`).

## Run locally

1. Install Node.js 22 and Docker Desktop.
2. Run `npm install` to create `package-lock.json`.
3. Run `npm test` to check the API integration.
4. Run `docker compose up --build` and open http://localhost:3000.
5. Stop with `docker compose down`.

Demo student: `student` / `student123`. Demo faculty: `faculty` / `faculty123`.

## Run from GitHub

Set `compose.github.yaml` to your actual public repository URL and branch, then run `docker compose -f compose.github.yaml up --build`.

## Prototype limitations

In-memory data resets on restart; local demo credentials and student IDs are not production authentication. Instructor scenario = faculty project; instructor question = faculty scenario. The first question request uses IDs 0 and 0. An attempt is allocated when the student scenario detail is requested. First-listed answer scores 100; other answers score 0. The result image is base64 SVG. The student standard does not include resources, gadgets or inbox endpoints; faculty can manage these, but the student browser only follows question branching. See implementation guide for details.
```

## 20. Test the application locally

In the project terminal:

```bash
npm test
npm start
```

The test should pass; if not, read the terminal error and fix it before continuing. Open http://localhost:3000. Stop `npm start` with Ctrl+C before starting Docker, since they use the same port.

Now start Docker Desktop, then run:

```bash
docker compose config
docker compose up --build
```

Leave this terminal running. In another terminal:

```bash
curl -s http://localhost:3000/health
curl -s -X POST http://localhost:3000/v1/login/ \
  -H 'Content-Type: application/json' \
  -d '{"username":"student","password":"student123"}'
```

Expected login response: `{"status":200,"error_message":"","student_id":1}`. Try a wrong password too; expect HTTP 401 and an error message.

### Manual test A — student client

1. Open http://localhost:3000/student.html.
2. Log in as `student` with password `student123`.
3. Select the seeded Workplace Communication scenario and click Start / resume.
4. Choose the first answer. Click View results. You should see a score of 100/100.
5. Open the browser's developer tools > Network tab to see the actual `/v1/` requests and JSON responses.

### Manual test B — faculty creates a new simulation, student completes it

1. Open http://localhost:3000/faculty.html in a second tab. Log in as `faculty` / `faculty123`.
2. Create a project called Leadership Training. It starts in draft status.
3. Add a skill called Leadership. Add a character named Alex with job title Manager.
4. Add a question titled Deadline Request. Select Alex; enter `A manager asks for an update. What do you do?` as the question text.
5. Add answer `Send a clear update` linked to Leadership; choose End attempt. Add a second answer `Ignore the request` with the same skill and End attempt.
6. Click Add selected question to inbox. Click Preview inbox to confirm it is configured.
7. Assign student ID 1, then click Set active.
8. Switch to the student tab, refresh scenarios, select Leadership Training, and start the attempt. Answer the question and view results.
9. Return to faculty, load Leadership Training and click View student results. The student should show completed and the score should match the answer chosen.
10. Download both PDF and XLSX reports and open them. They should show the actual result.

### Optional faculty API console checks

Use the faculty webpage's request console. Replace every sample ID with IDs shown in the dashboard/API output. The console sends the logged-in faculty token automatically.

| Method | Example path | JSON body (if applicable) |
|---|---|---|
| PATCH | `/api/v1/faculty/projects/101` | `{"description":"Updated description"}` |
| POST | `/api/v1/faculty/projects/101/copy` | none |
| GET | `/api/v1/faculty/projects/101/gadgets` | none |
| POST | `/api/v1/faculty/projects/101/gadgets` | `{"gadgetName":"Help","gadgetType":"text","configuration":{"text":"Example"}}` |
| POST | `/api/v1/faculty/projects/101/resources` | `{"resourceName":"Guide","description":"Demo file"}` plus a small file selected in the file input |
| GET | `/api/v1/faculty/projects/101/students/1/responses` | none |
| GET | `/api/v1/faculty/projects/101/students/1/skills` | none |
| PATCH | `/api/v1/faculty/projects/101/students/1/responses/108` | `{"newScore":90,"comment":"Demo feedback"}` |

The faculty route source includes the other CRUD, administrative and reporting paths. For deeper rubric checking, compare each path against your published API tables.

Stop the container with Ctrl+C, then run:

```bash
docker compose down
```

Data will reset when restarted. That is expected for this local prototype.

## 21. Create the GitHub repository

Create a new repository on GitHub named `capsim-local-app` (or whatever your group agrees on). Do not overwrite your API documentation repository. For a straightforward anonymous remote build, make it public if your course permits; do not include private material or real student data. If it needs to be private, configure authenticated Git builds before the final test (do not paste credentials into Compose).

Do not initialize the GitHub repo with a README if you already created the local one. Copy the actual HTTPS repository URL. The following uses your existing GitHub username and a proposed repo name; change it if needed.

```bash
git init
git add .
git commit -m "Implement local CAPSIM student and faculty applications"
git branch -M main
git remote add origin https://github.com/ericjonnes/capsim-local-app.git
git push -u origin main
```

If Git asks for authentication, use GitHub CLI (`gh auth login`) or your normal GitHub authentication. Verify that your source files, Dockerfile and generated package-lock.json appear in GitHub. Do not commit node_modules.

## 22. Create `compose.github.yaml`

This is the updated Compose script the professor asks for. Replace the example URL with your real repo and branch. Docker obtains the GitHub source as the build context, uses the committed Dockerfile to create the image, and runs the app on localhost.

```yaml
services:
  capsim-app:
    build:
      context: https://github.com/ericjonnes/capsim-local-app.git#main
    ports:
      - "127.0.0.1:3000:3000"
```

Save, commit and push the new Compose file:

```bash
git add compose.github.yaml
git commit -m "Add GitHub-based Docker Compose build"
git push
```

### Verify the actual submission file from a clean folder

Make sure the first container is stopped. Copy only `compose.github.yaml` into a temporary directory, then build and start it from there:

```bash
docker compose down
mkdir -p /tmp/capsim-compose-test
cp compose.github.yaml /tmp/capsim-compose-test/
cd /tmp/capsim-compose-test
docker compose -f compose.github.yaml config
docker compose -f compose.github.yaml build --no-cache
docker compose -f compose.github.yaml up
```

Open http://localhost:3000 and repeat the student and faculty tests. This demonstrates the app is fetched from GitHub, not your local checkout. Stop it using Ctrl+C followed by `docker compose -f compose.github.yaml down`.

## 23. Submit the assignment

Submit these three items:

1. **Docker Compose script:** `compose.github.yaml` (the GitHub-based file). You can also include the initial `compose.yaml` if the submission permits.
2. **GitHub repository link:** your actual application repo, not the API documentation site.
3. **Brief description of work done:** describe the actual features implemented and who did them. Use the following only as a template, not as an assertion that the work is already done:

```text
Our group implemented a basic CAPSIM application using Node.js and Express.
The student client follows the instructor's Client App API Standard. The
faculty CMS uses the group's documented faculty APIs. Both clients interact
with the same backend, allowing faculty to create projects and students to
complete assigned scenarios. We configured Docker Compose to run the app
locally and to retrieve the source code from GitHub.

Eric Jones: [actual work completed]
Jackson Deal: [actual work completed]
Ahmad Ibrahim: [actual work completed]
Phillip Bell: [actual work completed]

Limitations: Local in-memory demo data, simplified scoring and basic UI.
```

Do not claim group members implemented features they did not work on. No AWS deployment is needed for this milestone based on the provided instructions.

### Final checklist

- [ ] Instructor student endpoints use `/v1/` and correct JSON field names.
- [ ] Faculty API uses the group's documented paths.
- [ ] `npm install` generated the lockfile and `npm test` passed.
- [ ] Both browser clients communicate with the same API.
- [ ] A faculty-created question appears in a student's assigned scenario.
- [ ] Student result appears in the faculty CMS.
- [ ] Local Compose build and clean GitHub Compose build both work.
- [ ] GitHub repo link, Compose file and truthful contribution description ready.

## Verification notes for this guide

The JavaScript files were checked using `node --check`; package.json and both Compose YAML files were parsed successfully. This environment could not resolve registry.npmjs.org, so dependencies could not be installed here and the integration test and Docker build could not be executed. The code is a complete proposed implementation, not a verified running deployment. Run the included tests on your Mac before submitting, and resolve any errors. The course instructions permit basic clients but do not specify exactly how extensively each optional SRS feature must work; the limitations above are intentional for this milestone.
