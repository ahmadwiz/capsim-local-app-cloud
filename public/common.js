const $ = id => document.getElementById(id);
let studentApiBase = '';

function setStudentApiBase(value) {
  const url = new URL(value || window.location.origin);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('API URL must use HTTP or HTTPS');
  studentApiBase = url.origin === window.location.origin ? '' : url.origin;
  return url.origin;
}

function apiUrl(path) {
  return studentApiBase && path.startsWith('/v1/') ? studentApiBase + path : path;
}

async function api(path, method = 'GET', body, token) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  const res = await fetch(
    apiUrl(path),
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
