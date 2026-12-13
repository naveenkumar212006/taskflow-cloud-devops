const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { createClient } = require('@supabase/supabase-js');

let sqliteDb = null;
let supabaseClient = null;
let activeDbType = 'sqlite';

function getDbType() {
  return (process.env.DB_TYPE || 'sqlite').toLowerCase();
}

function initSqliteSchema(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      avatarColor TEXT NOT NULL DEFAULT '#4F46E5',
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      userId TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo',
      priority TEXT NOT NULL DEFAULT 'medium',
      category TEXT NOT NULL DEFAULT 'Work',
      dueDate TEXT,
      tags TEXT NOT NULL DEFAULT '[]',
      subtasks TEXT NOT NULL DEFAULT '[]',
      estimatedMinutes INTEGER DEFAULT 30,
      completedAt TEXT,
      createdAt TEXT NOT NULL,
      updatedAt TEXT NOT NULL,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_userId ON tasks(userId);
    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_tasks_dueDate ON tasks(dueDate);
  `);
}

async function connectDB() {
  activeDbType = getDbType();

  if (activeDbType === 'supabase') {
    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;

    if (!supabaseUrl || !supabaseKey) {
      throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are required when DB_TYPE=supabase.');
    }

    if (!supabaseClient) {
      supabaseClient = createClient(supabaseUrl, supabaseKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    }

    if (process.env.NODE_ENV !== 'test') {
      const { error } = await supabaseClient.from('users').select('id').limit(1);
      if (error && (error.code === 'PGRST205' || error.code === '42P01')) {
        console.warn(
          'Supabase connected, but "users"/"tasks" tables were not found. Run backend/config/supabase-schema.sql in your Supabase SQL Editor.'
        );
      } else if (error) {
        console.warn(`Supabase connection check warning: ${error.message}`);
      } else {
        console.log(`Supabase connected: ${supabaseUrl}`);
      }
    }

    return { type: 'supabase', client: supabaseClient };
  }

  if (activeDbType === 'mongodb') {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/taskflow';
    await mongoose.connect(mongoUri);
    if (process.env.NODE_ENV !== 'test') {
      console.log(`MongoDB connected: ${mongoose.connection.host}`);
    }
    return { type: 'mongodb', connection: mongoose.connection };
  }

  if (sqliteDb) {
    return { type: 'sqlite', db: sqliteDb };
  }

  const rawPath = process.env.SQLITE_PATH || path.join(__dirname, '..', 'data', 'taskflow.db');
  const resolvedPath =
    rawPath === ':memory:'
      ? ':memory:'
      : path.isAbsolute(rawPath)
        ? rawPath
        : path.resolve(path.join(__dirname, '..'), rawPath);

  if (resolvedPath !== ':memory:') {
    fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  }

  const { DatabaseSync } = require('node:sqlite');
  sqliteDb = new DatabaseSync(resolvedPath);
  initSqliteSchema(sqliteDb);

  if (process.env.NODE_ENV !== 'test') {
    console.log(`SQLite connected: ${resolvedPath}`);
  }

  return { type: 'sqlite', db: sqliteDb };
}

function getDB() {
  if (activeDbType === 'supabase') {
    if (!supabaseClient) {
      throw new Error('Supabase client not initialized. Call connectDB() first.');
    }
    return supabaseClient;
  }
  if (activeDbType === 'mongodb') {
    return mongoose.connection;
  }
  if (!sqliteDb) {
    throw new Error('Database not initialized. Call connectDB() first.');
  }
  return sqliteDb;
}

async function closeDB() {
  if (activeDbType === 'mongodb' && mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (sqliteDb) {
    sqliteDb.close();
    sqliteDb = null;
  }
  supabaseClient = null;
}

module.exports = {
  connectDB,
  getDB,
  getDbType,
  closeDB,
};
