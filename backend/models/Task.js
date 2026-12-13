const crypto = require('crypto');
const mongoose = require('mongoose');
const { getDB, getDbType } = require('../config/db');

const VALID_STATUSES = ['todo', 'in_progress', 'review', 'done'];
const VALID_PRIORITIES = ['low', 'medium', 'high', 'urgent'];
const VALID_CATEGORIES = ['Work', 'Engineering', 'Design', 'Marketing', 'Personal', 'Other'];

const PRIORITY_WEIGHTS = {
  urgent: 100,
  high: 70,
  medium: 40,
  low: 15,
};

const subtaskSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true, trim: true },
    completed: { type: Boolean, default: false },
  },
  { _id: false }
);

const taskSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, default: '', trim: true, maxlength: 2000 },
    status: { type: String, enum: VALID_STATUSES, default: 'todo' },
    priority: { type: String, enum: VALID_PRIORITIES, default: 'medium' },
    category: { type: String, default: 'Work', trim: true },
    dueDate: { type: String, default: null },
    tags: { type: [String], default: [] },
    subtasks: { type: [subtaskSchema], default: [] },
    estimatedMinutes: { type: Number, default: 30, min: 5, max: 1440 },
    completedAt: { type: String, default: null },
  },
  { timestamps: true }
);

const MongoTask = mongoose.models.Task || mongoose.model('Task', taskSchema);

function safeParseJson(value, fallback) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 8);
}

function normalizeSubtasks(subtasks) {
  if (!Array.isArray(subtasks)) return [];
  return subtasks
    .map((item) => {
      if (!item) return null;
      const title = String(item.title || '').trim();
      if (!title) return null;
      return {
        id: String(item.id || crypto.randomUUID()),
        title,
        completed: Boolean(item.completed),
      };
    })
    .filter(Boolean)
    .slice(0, 20);
}

function computeSmartScore(task) {
  if (!task || task.status === 'done') return 0;

  let score = PRIORITY_WEIGHTS[task.priority] || PRIORITY_WEIGHTS.medium;

  if (task.status === 'review') score += 22;
  else if (task.status === 'in_progress') score += 18;
  else score += 10;

  if (task.dueDate) {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const dueTime = new Date(task.dueDate).getTime();
    if (!Number.isNaN(dueTime)) {
      const diffDays = (dueTime - todayStart) / (1000 * 60 * 60 * 24);
      if (diffDays < 0) {
        score += 65 + Math.min(25, Math.abs(Math.floor(diffDays)) * 5);
      } else if (diffDays <= 1) {
        score += 50;
      } else if (diffDays <= 3) {
        score += 30;
      } else if (diffDays <= 7) {
        score += 15;
      }
    }
  }

  if (Number(task.estimatedMinutes) > 0 && Number(task.estimatedMinutes) <= 20) {
    score += 8;
  }

  if (Array.isArray(task.subtasks) && task.subtasks.length > 0) {
    const completedSub = task.subtasks.filter((s) => s.completed).length;
    if (completedSub > 0 && completedSub < task.subtasks.length) {
      score += 6;
    }
  }

  return Math.round(score);
}

function throwIfSupabaseError(error) {
  if (!error) return;
  if (error.code === 'PGRST205' || error.code === '42P01') {
    throw new Error(
      'Supabase table "tasks" does not exist yet. Run backend/config/supabase-schema.sql in your Supabase SQL Editor.'
    );
  }
  throw new Error(error.message || 'Supabase query failed.');
}

function formatTask(row) {
  if (!row) return null;
  const tags = safeParseJson(row.tags, []);
  const subtasks = safeParseJson(row.subtasks, []);
  const formatted = {
    id: String(row.id || row._id),
    userId: String(row.userId || row.user_id),
    title: row.title,
    description: row.description || '',
    status: row.status || 'todo',
    priority: row.priority || 'medium',
    category: row.category || 'Work',
    dueDate: row.dueDate ?? row.due_date ?? null,
    tags,
    subtasks,
    estimatedMinutes: Number(row.estimatedMinutes ?? row.estimated_minutes) || 30,
    completedAt: row.completedAt ?? row.completed_at ?? null,
    createdAt: row.createdAt || row.created_at,
    updatedAt: row.updatedAt || row.updated_at,
  };
  formatted.smartScore = computeSmartScore(formatted);
  return formatted;
}

async function create(userId, payload) {
  const title = String(payload.title || '').trim();
  const description = String(payload.description || '').trim();
  const status = VALID_STATUSES.includes(payload.status) ? payload.status : 'todo';
  const priority = VALID_PRIORITIES.includes(payload.priority) ? payload.priority : 'medium';
  const category = String(payload.category || 'Work').trim() || 'Work';
  const dueDate = payload.dueDate ? String(payload.dueDate).trim() : null;
  const tags = normalizeTags(payload.tags);
  const subtasks = normalizeSubtasks(payload.subtasks);
  const estimatedMinutes = Math.min(1440, Math.max(5, Number(payload.estimatedMinutes) || 30));
  const completedAt = status === 'done' ? new Date().toISOString() : null;

  if (getDbType() === 'supabase') {
    const supabase = getDB();
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('tasks')
      .insert({
        id,
        user_id: String(userId),
        title,
        description,
        status,
        priority,
        category,
        due_date: dueDate,
        tags,
        subtasks,
        estimated_minutes: estimatedMinutes,
        completed_at: completedAt,
        created_at: now,
        updated_at: now,
      })
      .select('*')
      .single();
    throwIfSupabaseError(error);
    return formatTask(data);
  }

  if (getDbType() === 'mongodb') {
    const doc = await MongoTask.create({
      userId,
      title,
      description,
      status,
      priority,
      category,
      dueDate,
      tags,
      subtasks,
      estimatedMinutes,
      completedAt,
    });
    return formatTask(doc.toObject());
  }

  const db = getDB();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO tasks (
      id, userId, title, description, status, priority, category,
      dueDate, tags, subtasks, estimatedMinutes, completedAt, createdAt, updatedAt
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(userId),
    title,
    description,
    status,
    priority,
    category,
    dueDate,
    JSON.stringify(tags),
    JSON.stringify(subtasks),
    estimatedMinutes,
    completedAt,
    now,
    now
  );

  return formatTask({
    id,
    userId,
    title,
    description,
    status,
    priority,
    category,
    dueDate,
    tags,
    subtasks,
    estimatedMinutes,
    completedAt,
    createdAt: now,
    updatedAt: now,
  });
}

async function findAllByUser(userId, filters = {}) {
  let tasks = [];

  if (getDbType() === 'supabase') {
    const supabase = getDB();
    let query = supabase.from('tasks').select('*').eq('user_id', String(userId));
    if (filters.status && filters.status !== 'all') query = query.eq('status', filters.status);
    if (filters.priority && filters.priority !== 'all') query = query.eq('priority', filters.priority);
    if (filters.category && filters.category !== 'all') query = query.eq('category', filters.category);

    const { data, error } = await query;
    throwIfSupabaseError(error);
    tasks = (data || []).map(formatTask);
  } else if (getDbType() === 'mongodb') {
    const query = { userId };
    if (filters.status && filters.status !== 'all') query.status = filters.status;
    if (filters.priority && filters.priority !== 'all') query.priority = filters.priority;
    if (filters.category && filters.category !== 'all') query.category = filters.category;

    const docs = await MongoTask.find(query).lean();
    tasks = docs.map(formatTask);
  } else {
    const db = getDB();
    const clauses = ['userId = ?'];
    const params = [String(userId)];

    if (filters.status && filters.status !== 'all') {
      clauses.push('status = ?');
      params.push(filters.status);
    }
    if (filters.priority && filters.priority !== 'all') {
      clauses.push('priority = ?');
      params.push(filters.priority);
    }
    if (filters.category && filters.category !== 'all') {
      clauses.push('category = ?');
      params.push(filters.category);
    }

    const sql = `SELECT * FROM tasks WHERE ${clauses.join(' AND ')}`;
    const rows = db.prepare(sql).all(...params);
    tasks = rows.map(formatTask);
  }

  if (filters.search) {
    const q = String(filters.search).trim().toLowerCase();
    tasks = tasks.filter((t) => {
      const inTitle = t.title.toLowerCase().includes(q);
      const inDesc = t.description.toLowerCase().includes(q);
      const inCat = t.category.toLowerCase().includes(q);
      const inTags = t.tags.some((tag) => tag.toLowerCase().includes(q));
      return inTitle || inDesc || inCat || inTags;
    });
  }

  const sortMode = filters.sort || 'smart';
  tasks.sort((a, b) => {
    if (sortMode === 'smart') {
      if (b.smartScore !== a.smartScore) return b.smartScore - a.smartScore;
      return new Date(b.createdAt) - new Date(a.createdAt);
    }
    if (sortMode === 'dueDate') {
      if (!a.dueDate && !b.dueDate) return b.smartScore - a.smartScore;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return new Date(a.dueDate) - new Date(b.dueDate);
    }
    if (sortMode === 'priority') {
      return (PRIORITY_WEIGHTS[b.priority] || 0) - (PRIORITY_WEIGHTS[a.priority] || 0);
    }
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  return tasks;
}

async function findByIdAndUser(taskId, userId) {
  if (!taskId || !userId) return null;

  if (getDbType() === 'supabase') {
    const supabase = getDB();
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .eq('id', String(taskId))
      .eq('user_id', String(userId))
      .maybeSingle();
    throwIfSupabaseError(error);
    return formatTask(data);
  }

  if (getDbType() === 'mongodb') {
    if (!mongoose.Types.ObjectId.isValid(taskId)) return null;
    const doc = await MongoTask.findOne({ _id: taskId, userId }).lean();
    return formatTask(doc);
  }

  const db = getDB();
  const row = db
    .prepare('SELECT * FROM tasks WHERE id = ? AND userId = ?')
    .get(String(taskId), String(userId));
  return formatTask(row);
}

async function updateByIdAndUser(taskId, userId, updates = {}) {
  const existing = await findByIdAndUser(taskId, userId);
  if (!existing) return null;

  const nextStatus =
    updates.status !== undefined && VALID_STATUSES.includes(updates.status)
      ? updates.status
      : existing.status;

  let nextCompletedAt = existing.completedAt;
  if (nextStatus === 'done' && existing.status !== 'done') {
    nextCompletedAt = new Date().toISOString();
  } else if (nextStatus !== 'done' && existing.status === 'done') {
    nextCompletedAt = null;
  }

  const merged = {
    title: updates.title !== undefined ? String(updates.title).trim() : existing.title,
    description:
      updates.description !== undefined ? String(updates.description).trim() : existing.description,
    status: nextStatus,
    priority:
      updates.priority !== undefined && VALID_PRIORITIES.includes(updates.priority)
        ? updates.priority
        : existing.priority,
    category:
      updates.category !== undefined
        ? String(updates.category).trim() || 'Work'
        : existing.category,
    dueDate: updates.dueDate !== undefined ? updates.dueDate || null : existing.dueDate,
    tags: updates.tags !== undefined ? normalizeTags(updates.tags) : existing.tags,
    subtasks:
      updates.subtasks !== undefined ? normalizeSubtasks(updates.subtasks) : existing.subtasks,
    estimatedMinutes:
      updates.estimatedMinutes !== undefined
        ? Math.min(1440, Math.max(5, Number(updates.estimatedMinutes) || 30))
        : existing.estimatedMinutes,
    completedAt: nextCompletedAt,
  };

  if (getDbType() === 'supabase') {
    const supabase = getDB();
    const now = new Date().toISOString();
    const { data, error } = await supabase
      .from('tasks')
      .update({
        title: merged.title,
        description: merged.description,
        status: merged.status,
        priority: merged.priority,
        category: merged.category,
        due_date: merged.dueDate,
        tags: merged.tags,
        subtasks: merged.subtasks,
        estimated_minutes: merged.estimatedMinutes,
        completed_at: merged.completedAt,
        updated_at: now,
      })
      .eq('id', String(taskId))
      .eq('user_id', String(userId))
      .select('*')
      .maybeSingle();
    throwIfSupabaseError(error);
    return formatTask(data);
  }

  if (getDbType() === 'mongodb') {
    const doc = await MongoTask.findOneAndUpdate(
      { _id: taskId, userId },
      { $set: merged },
      { new: true }
    ).lean();
    return formatTask(doc);
  }

  const db = getDB();
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE tasks
    SET title = ?, description = ?, status = ?, priority = ?, category = ?,
        dueDate = ?, tags = ?, subtasks = ?, estimatedMinutes = ?, completedAt = ?, updatedAt = ?
    WHERE id = ? AND userId = ?
  `).run(
    merged.title,
    merged.description,
    merged.status,
    merged.priority,
    merged.category,
    merged.dueDate,
    JSON.stringify(merged.tags),
    JSON.stringify(merged.subtasks),
    merged.estimatedMinutes,
    merged.completedAt,
    now,
    String(taskId),
    String(userId)
  );

  return findByIdAndUser(taskId, userId);
}

async function deleteByIdAndUser(taskId, userId) {
  if (!taskId || !userId) return false;

  if (getDbType() === 'supabase') {
    const supabase = getDB();
    const { count, error } = await supabase
      .from('tasks')
      .delete({ count: 'exact' })
      .eq('id', String(taskId))
      .eq('user_id', String(userId));
    throwIfSupabaseError(error);
    return (count || 0) > 0;
  }

  if (getDbType() === 'mongodb') {
    if (!mongoose.Types.ObjectId.isValid(taskId)) return false;
    const res = await MongoTask.deleteOne({ _id: taskId, userId });
    return res.deletedCount > 0;
  }

  const db = getDB();
  const res = db
    .prepare('DELETE FROM tasks WHERE id = ? AND userId = ?')
    .run(String(taskId), String(userId));
  return res.changes > 0;
}

async function deleteCompletedByUser(userId) {
  if (getDbType() === 'supabase') {
    const supabase = getDB();
    const { count, error } = await supabase
      .from('tasks')
      .delete({ count: 'exact' })
      .eq('user_id', String(userId))
      .eq('status', 'done');
    throwIfSupabaseError(error);
    return count || 0;
  }

  if (getDbType() === 'mongodb') {
    const res = await MongoTask.deleteMany({ userId, status: 'done' });
    return res.deletedCount || 0;
  }

  const db = getDB();
  const res = db
    .prepare("DELETE FROM tasks WHERE userId = ? AND status = 'done'")
    .run(String(userId));
  return res.changes || 0;
}

async function getStatsByUser(userId) {
  const tasks = await findAllByUser(userId, { sort: 'smart' });
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  const byStatus = { todo: 0, in_progress: 0, review: 0, done: 0 };
  const byPriority = { low: 0, medium: 0, high: 0, urgent: 0 };
  const byCategory = {};
  let overdue = 0;
  let dueToday = 0;
  let totalMinutesRemaining = 0;

  for (const t of tasks) {
    byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    byPriority[t.priority] = (byPriority[t.priority] || 0) + 1;
    byCategory[t.category] = (byCategory[t.category] || 0) + 1;

    if (t.status !== 'done') {
      totalMinutesRemaining += t.estimatedMinutes || 30;
      if (t.dueDate) {
        const dueDay = t.dueDate.slice(0, 10);
        const dueMs = new Date(dueDay).getTime();
        if (dueDay === todayStr) {
          dueToday += 1;
        } else if (!Number.isNaN(dueMs) && dueMs < todayStart) {
          overdue += 1;
        }
      }
    }
  }

  const total = tasks.length;
  const completed = byStatus.done;
  const completionRate = total > 0 ? Math.round((completed / total) * 100) : 0;
  const topFocus = tasks.filter((t) => t.status !== 'done').slice(0, 3);

  return {
    total,
    active: total - completed,
    completed,
    completionRate,
    overdue,
    dueToday,
    totalMinutesRemaining,
    byStatus,
    byPriority,
    byCategory,
    topFocus,
  };
}

module.exports = {
  MongoTask,
  VALID_STATUSES,
  VALID_PRIORITIES,
  VALID_CATEGORIES,
  computeSmartScore,
  create,
  findAllByUser,
  findByIdAndUser,
  updateByIdAndUser,
  deleteByIdAndUser,
  deleteCompletedByUser,
  getStatsByUser,
};
