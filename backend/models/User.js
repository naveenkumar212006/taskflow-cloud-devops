const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { getDB, getDbType } = require('../config/db');

const AVATAR_COLORS = ['#4F46E5', '#0EA5E9', '#8B5CF6', '#10B981', '#F59E0B', '#EC4899'];

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 6 },
    role: { type: String, enum: ['member', 'admin'], default: 'member' },
    avatarColor: { type: String, default: '#4F46E5' },
  },
  { timestamps: true }
);

const MongoUser = mongoose.models.User || mongoose.model('User', userSchema);

function pickAvatarColor(seedText = '') {
  let hash = 0;
  for (let i = 0; i < seedText.length; i += 1) {
    hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function throwIfSupabaseError(error) {
  if (!error) return;
  if (error.code === 'PGRST205' || error.code === '42P01') {
    throw new Error(
      'Supabase table "users" does not exist yet. Run backend/config/supabase-schema.sql in your Supabase SQL Editor.'
    );
  }
  throw new Error(error.message || 'Supabase query failed.');
}

function toPublicUser(user) {
  if (!user) return null;
  return {
    id: String(user.id || user._id),
    name: user.name,
    email: user.email,
    role: user.role || 'member',
    avatarColor: user.avatarColor || user.avatar_color || '#4F46E5',
    createdAt: user.createdAt || user.created_at,
    updatedAt: user.updatedAt || user.updated_at,
  };
}

async function create({ name, email, password, role = 'member' }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const hashedPassword = await bcrypt.hash(password, 10);
  const avatarColor = pickAvatarColor(cleanEmail || cleanName);

  if (getDbType() === 'supabase') {
    const supabase = getDB();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('users')
      .insert({
        id,
        name: cleanName,
        email: cleanEmail,
        password: hashedPassword,
        role,
        avatar_color: avatarColor,
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();
    throwIfSupabaseError(error);
    return data;
  }

  if (getDbType() === 'mongodb') {
    const doc = await MongoUser.create({
      name: cleanName,
      email: cleanEmail,
      password: hashedPassword,
      role,
      avatarColor,
    });
    return doc.toObject();
  }

  const db = getDB();
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const stmt = db.prepare(`
    INSERT INTO users (id, name, email, password, role, avatarColor, createdAt, updatedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(id, cleanName, cleanEmail, hashedPassword, role, avatarColor, now, now);

  return {
    id,
    name: cleanName,
    email: cleanEmail,
    password: hashedPassword,
    role,
    avatarColor,
    createdAt: now,
    updatedAt: now,
  };
}

async function findByEmail(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;

  if (getDbType() === 'supabase') {
    const supabase = getDB();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();
    throwIfSupabaseError(error);
    return data || null;
  }

  if (getDbType() === 'mongodb') {
    return MongoUser.findOne({ email: cleanEmail }).lean();
  }

  const db = getDB();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail);
  return row || null;
}

async function findById(id) {
  if (!id) return null;

  if (getDbType() === 'supabase') {
    const supabase = getDB();
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', String(id))
      .maybeSingle();
    throwIfSupabaseError(error);
    return data || null;
  }

  if (getDbType() === 'mongodb') {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    return MongoUser.findById(id).lean();
  }

  const db = getDB();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(String(id));
  return row || null;
}

async function verifyPassword(plainPassword, hashedPassword) {
  return bcrypt.compare(String(plainPassword || ''), String(hashedPassword || ''));
}

module.exports = {
  MongoUser,
  create,
  findByEmail,
  findById,
  verifyPassword,
  toPublicUser,
};
