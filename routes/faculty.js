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
