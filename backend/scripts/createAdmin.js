const bcrypt = require('bcryptjs');
const { connectDB, disconnectDB } = require('../src/config/db');
const env = require('../src/config/env');
const User = require('../src/models/User');
const { USER_ROLES } = require('../src/models/User');
const { EMAIL_REGEX } = require('../src/validators/auth.validator');

const args = process.argv.slice(2);
const shouldPromote = args.includes('--promote');

const readArgValue = (flag) => {
  const index = args.indexOf(flag);
  if (index === -1 || !args[index + 1]) return '';
  return args[index + 1].trim();
};

const bootstrapAdmin = async () => {
  const name = readArgValue('--name') || (process.env.ADMIN_NAME || '').trim();
  const email = (readArgValue('--email') || process.env.ADMIN_EMAIL || '')
    .trim()
    .toLowerCase();
  const password = readArgValue('--password') || process.env.ADMIN_PASSWORD || '';

  if (!name || name.length < 2) {
    throw new Error('ADMIN_NAME (min 2 chars) is required.');
  }
  if (!email || !EMAIL_REGEX.test(email)) {
    throw new Error('A valid ADMIN_EMAIL is required.');
  }
  if (
    !shouldPromote &&
    (password.length < 10 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
  ) {
    throw new Error(
      'ADMIN_PASSWORD must be at least 10 characters and include letters and numbers.'
    );
  }

  const connection = await connectDB();
  if (!connection.connected) {
    throw new Error(`Unable to connect to MongoDB: ${connection.error}`);
  }

  try {
    const existing = await User.findOne({ email });

    if (existing) {
      if (existing.role === USER_ROLES.ADMIN) {
        console.log(`[ADMIN] Admin account already exists for ${email}. No changes made.`);
        return;
      }

      if (!shouldPromote) {
        throw new Error(
          `A fan account already exists for ${email}. Re-run with --promote to elevate it to admin.`
        );
      }

      existing.role = USER_ROLES.ADMIN;
      await existing.save();
      console.log(`[ADMIN] Promoted existing account to admin: ${email}`);
      return;
    }

    const rounds = Math.min(Math.max(env.bcryptRounds || 12, 10), 14);
    const hashedPassword = await bcrypt.hash(password, rounds);

    const admin = await User.create({
      name,
      email,
      password: hashedPassword,
      role: USER_ROLES.ADMIN,
    });

    console.log(`[ADMIN] Created admin account: ${admin.email} (id: ${admin._id})`);
  } finally {
    await disconnectDB();
  }
};

bootstrapAdmin().catch((err) => {
  console.error(`[ADMIN] Bootstrap failed: ${err.message}`);
  process.exit(1);
});
