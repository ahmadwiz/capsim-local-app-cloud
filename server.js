const express = require('express');
const path = require('node:path');
const student = require('./routes/student');
const faculty = require('./routes/faculty');
const app = express();

app.use('/v1', (req, res, next) => {
  res.set({
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, PATCH, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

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
