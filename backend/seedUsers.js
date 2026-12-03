/**
 * RetentionIQ Demo User Seeder
 * Run: node backend/seedUsers.js
 * Creates two demo accounts: standard user and HR admin
 */

const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: './backend/.env' });

const userSchema = new mongoose.Schema({
  fullName: String,
  username: { type: String, unique: true, lowercase: true },
  email: { type: String, unique: true, lowercase: true },
  phone: String,
  password: String,
  role: { type: String, enum: ['user','admin','hr_specialist','hr_admin','analyst','viewer'], default: 'user' },
  organizationId: { type: String, default: 'default_org' },
  isActive: { type: Boolean, default: true }
}, { timestamps: true });

const User = mongoose.model('User', userSchema);

const demoUsers = [
  {
    fullName: 'Standard User',
    username: 'standarduser',
    email: 'user@demo.com',
    phone: '9876543210',
    password: 'demo1234',
    role: 'user',
    organizationId: 'demo_org'
  },
  {
    fullName: 'HR Admin',
    username: 'hradmin',
    email: 'hradmin@demo.com',
    phone: '9876543211',
    password: 'demo1234',
    role: 'hr_admin',
    organizationId: 'demo_org'
  },
  {
    fullName: 'Super Admin',
    username: 'superadmin',
    email: 'admin@demo.com',
    phone: '9876543212',
    password: 'demo1234',
    role: 'admin',
    organizationId: 'demo_org'
  }
];

async function seed() {
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/retentioniq';
    await mongoose.connect(mongoUri);
    console.log('✅ Connected to MongoDB:', mongoUri);

    for (const u of demoUsers) {
      const existing = await User.findOne({ $or: [{ email: u.email }, { username: u.username }] });
      if (existing) {
        console.log(`⚠️  User already exists: ${u.username} (${u.role}) — skipping`);
        continue;
      }

      const salt = await bcrypt.genSalt(10);
      u.password = await bcrypt.hash(u.password, salt);
      await User.create(u);
      console.log(`✅ Created: ${u.username} | role: ${u.role} | email: ${u.email} | password: demo1234`);
    }

    console.log('\n🎯 Demo Accounts Ready:');
    console.log('  Standard User  → email: user@demo.com      | password: demo1234 | role: user');
    console.log('  HR Admin       → email: hradmin@demo.com   | password: demo1234 | role: hr_admin');
    console.log('  Super Admin    → email: admin@demo.com     | password: demo1234 | role: admin');

    await mongoose.disconnect();
    console.log('\n✅ Done. You can now log in with these accounts.');
  } catch (err) {
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
  }
}

seed();
