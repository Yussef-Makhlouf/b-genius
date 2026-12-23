const fs = require('fs/promises');
const { existsSync } = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

const locks = new Map();

function fileFor(name) {
  return path.join(config.storageDir, `${name}.json`);
}

async function read(name) {
  try {
    return JSON.parse(await fs.readFile(fileFor(name), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error; // a corrupt file must never be mistaken for an empty one
  }
}

async function write(name, data) {
  const target = fileFor(name);
  const temp = `${target}.${process.pid}.tmp`;
  await fs.writeFile(temp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(temp, target);
}

// Runs read-modify-write cycles one at a time per file. The callback mutates
// the list in place; if it throws, nothing is written.
function update(name, mutate) {
  const run = (locks.get(name) || Promise.resolve()).then(async () => {
    const data = await read(name);
    const result = await mutate(data);
    await write(name, data);
    return result;
  });
  locks.set(name, run.catch(() => {}));
  return run;
}

function newRequest(fields) {
  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    status: 'new',
    read: false,
    notes: '',
    mail: { customer: 'none', admin: 'none' },
    ...fields,
  };
}

async function init() {
  await fs.mkdir(config.storageDir, { recursive: true, mode: 0o700 });

  // First run: bring over what the previous version saved. The old file is left alone.
  if (!existsSync(fileFor('requests'))) {
    let legacy = [];
    if (existsSync(config.legacySubmissions)) {
      const raw = await fs.readFile(config.legacySubmissions, 'utf8');
      legacy = raw.trim() ? JSON.parse(raw) : [];
    }
    await write('requests', legacy.map(newRequest));
    if (legacy.length) console.log(`Imported ${legacy.length} existing registrations into ${config.storageDir}`);
  }
}

// Signs session cookies. Created once and kept beside the data.
async function sessionSecret() {
  const file = path.join(config.storageDir, 'session.key');
  try {
    return await fs.readFile(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const secret = crypto.randomBytes(32).toString('hex');
    await fs.writeFile(file, secret, { mode: 0o600 });
    return secret;
  }
}

module.exports = { init, read, update, newRequest, sessionSecret };
