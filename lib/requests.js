const labels = require('./labels');
const { HttpError } = require('./http');

const KUWAIT = 'Asia/Kuwait';

function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .trim();
}

function ageOf(dob) {
  const born = new Date(dob);
  if (Number.isNaN(born.getTime())) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - born.getUTCFullYear();
  if (now.getUTCMonth() < born.getUTCMonth()
    || (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() < born.getUTCDate())) age -= 1;
  return age;
}

const label = (group, key, lang) => labels[group][key]?.[lang] || key || '';

function formatDateTime(iso) {
  // en-CA gives an unambiguous, sortable YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: KUWAIT, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date(iso)).replace(',', '');
}

// One filter for the inbox and both exports, so a file always matches the screen.
function filterRequests(all, query = {}) {
  const get = (key) => (typeof query[key] === 'string' ? query[key] : '');
  const q = normalize(get('q'));
  const digits = q.replace(/[\s+()-]/g, '');
  const from = get('from') ? new Date(`${get('from')}T00:00:00+03:00`) : null;
  const to = get('to') ? new Date(`${get('to')}T23:59:59.999+03:00`) : null;

  const matched = all.filter((r) => {
    if (get('id') && r.id !== get('id')) return false;
    if (get('interest') && !(r.interests || []).includes(get('interest'))) return false;
    if (get('gender') && r.gender !== get('gender')) return false;
    if (get('read') === 'unread' && r.read) return false;
    if (get('mail') === 'failed' && r.mail?.customer !== 'failed' && r.mail?.admin !== 'failed') return false;
    const created = new Date(r.createdAt);
    if (from && created < from) return false;
    if (to && created > to) return false;
    if (q) {
      const text = normalize([r.fullname, r.email, r.nationality, r.message, r.notes].join(' '));
      const phone = String(r.contact_no || '').replace(/\D/g, '');
      if (!text.includes(q) && !(/^\d{3,}$/.test(digits) && phone.includes(digits))) return false;
    }
    return true;
  });

  // Counted before the status filter so the tabs always show every status.
  const counts = { all: matched.length };
  for (const key of Object.keys(labels.status)) counts[key] = matched.filter((r) => r.status === key).length;

  const items = get('status') ? matched.filter((r) => r.status === get('status')) : matched;
  const byDate = (a, b) => new Date(b.createdAt) - new Date(a.createdAt);
  if (get('sort') === 'oldest') items.sort((a, b) => byDate(b, a));
  else if (get('sort') === 'name') items.sort((a, b) => a.fullname.localeCompare(b.fullname, 'ar'));
  else items.sort(byDate);
  return { items, counts };
}

const clean = (value, max) => String(value ?? '').trim().slice(0, max);

function parseSubmission(body) {
  const rawInterests = body?.interests || body?.interested || [];
  const data = {
    fullname: clean(body?.fullname, 120),
    gender: clean(body?.gender, 10),
    dob: clean(body?.dob, 10),
    nationality: clean(body?.nationality, 80),
    contact_no: clean(body?.contact_no, 40),
    email: clean(body?.email, 200),
    interests: [].concat(rawInterests).map((v) => clean(v, 100)).filter((v) => labels.interest[v]),
    message: clean(body?.message, 5000),
    terms: Boolean(body?.terms),
    lang: body?.lang === 'ar' ? 'ar' : 'en',
  };
  const fail = (message) => { throw new HttpError(400, 'invalid', message); };
  if (!data.fullname) fail('fullname is required');
  if (!labels.gender[data.gender]) fail('gender is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.dob) || Number.isNaN(Date.parse(data.dob)) || new Date(data.dob) > new Date()) {
    fail('dob is required and must be a valid date in the past');
  }
  if (!data.nationality) fail('nationality is required');
  if (!data.contact_no) fail('contact_no is required');
  if (!/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(data.email)) fail('email is required and must be valid');
  if (!data.interests.length) fail('Please select at least one interest');
  if (!data.terms) fail('User must accept terms and conditions');
  return data;
}

module.exports = { filterRequests, parseSubmission, ageOf, label, formatDateTime };
