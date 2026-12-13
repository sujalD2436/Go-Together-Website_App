require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./config/database');
(async () => {
  const [,,email,password,name='Platform Admin'] = process.argv;
  if (!email || !password || password.length < 12 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Usage: npm run create-admin -- admin@example.com "AtLeast12Chars!" "Admin Name"');
    process.exit(1);
  }
  try {
    const hash = await bcrypt.hash(password, 12);
    await db.execute("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'admin')", [name,email.toLowerCase(),hash]);
    console.log('Admin created:', email);
  } catch(e) {
    console.error(e.code === 'ER_DUP_ENTRY' ? 'Email already exists' : e.message);
    process.exitCode = 1;
  } finally { await db.end(); }
})();
