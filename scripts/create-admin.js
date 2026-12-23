// Creates the first dashboard admin and prints a one-time link to choose a password.
// Usage: npm run create-admin -- <username> <email> "<full name>"
// Running it again for an existing username prints a fresh link.
const crypto = require('crypto');
const store = require('../lib/store');
const auth = require('../lib/auth');

(async () => {
  const [username, email, name] = process.argv.slice(2);
  if (!/^[\w.-]{3,40}$/.test(username || '') || !/^\S+@\S+\.\S+$/.test(email || '')) {
    console.error('Usage: npm run create-admin -- <username> <email> "<full name>"');
    process.exit(1);
  }
  await store.init();
  const token = await store.update('users', (users) => {
    let user = users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (!user) {
      if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) throw new Error('Another user already has this email');
      user = {
        id: crypto.randomUUID(), name: name || username, username, email, role: 'admin', active: true,
        hash: null, sessionVersion: 1, createdAt: new Date().toISOString(),
      };
      users.push(user);
    }
    return auth.issueResetToken(user, 24);
  });
  console.log(`\nOpen this link within 24 hours to choose the password for "${username}":\n\n${auth.resetLink(token)}\n`);
})().catch((error) => { console.error(error.message); process.exit(1); });
