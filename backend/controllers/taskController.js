const Task = require('../models/Task');

async function getTasks(req, res) {
  try {
    const { status, priority, category, search, sort } = req.query;
    const tasks = await Task.findAllByUser(req.user.id, {
      status,
      priority,
      category,
      search,
      sort,
    });

    return res.status(200).json({
      success: true,
      count: tasks.length,
      data: tasks,
    });
  } catch (err) {
    console.error('getTasks error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load tasks.',
    });
  }
}

async function getTaskStats(req, res) {
  try {
    const stats = await Task.getStatsByUser(req.user.id);
    return res.status(200).json({
      success: true,
      data: stats,
    });
  } catch (err) {
    console.error('getTaskStats error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to load task statistics.',
    });
  }
}

async function getSmartFocus(req, res) {
  try {
    const stats = await Task.getStatsByUser(req.user.id);
    const allTasks = await Task.findAllByUser(req.user.id, { sort: 'smart' });
    const activeTasks = allTasks.filter((t) => t.status !== 'done');
    const quickWins = activeTasks.filter((t) => (t.estimatedMinutes || 30) <= 25).slice(0, 3);

    const insights = [];
    if (stats.overdue > 0) {
      insights.push({
        type: 'warning',
        title: `${stats.overdue} overdue task${stats.overdue > 1 ? 's' : ''} need attention`,
        detail: 'Reschedule or prioritize overdue items first to clear blockers.',
      });
    }
    if (stats.dueToday > 0) {
      insights.push({
        type: 'info',
        title: `${stats.dueToday} task${stats.dueToday > 1 ? 's' : ''} due today`,
        detail: 'Focus on high Smart Score tasks before taking on new work.',
      });
    }
    if (quickWins.length > 0) {
      insights.push({
        type: 'success',
        title: `${quickWins.length} quick win${quickWins.length > 1 ? 's' : ''} under 25 min`,
        detail: `Start with "${quickWins[0].title}" to build momentum.`,
      });
    }
    if (insights.length === 0) {
      insights.push({
        type: 'success',
        title: 'Your workspace is well balanced',
        detail: 'No overdue bottlenecks detected. Keep steady progress!',
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        recommended: activeTasks.slice(0, 5),
        quickWins,
        insights,
        estimatedHoursRemaining: Number((stats.totalMinutesRemaining / 60).toFixed(1)),
      },
    });
  } catch (err) {
    console.error('getSmartFocus error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to compute smart focus queue.',
    });
  }
}

async function getTaskById(req, res) {
  try {
    const task = await Task.findByIdAndUser(req.params.id, req.user.id);
    if (!task) {
      return res.status(404).json({
        success: false,
        message: 'Task not found.',
      });
    }

    return res.status(200).json({
      success: true,
      data: task,
    });
  } catch (err) {
    console.error('getTaskById error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to retrieve task.',
    });
  }
}

async function createTask(req, res) {
  try {
    const { title, status, priority } = req.body || {};

    if (!title || String(title).trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Task title is required.',
      });
    }

    if (status !== undefined && !Task.VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Allowed values: ${Task.VALID_STATUSES.join(', ')}`,
      });
    }

    if (priority !== undefined && !Task.VALID_PRIORITIES.includes(priority)) {
      return res.status(400).json({
        success: false,
        message: `Invalid priority. Allowed values: ${Task.VALID_PRIORITIES.join(', ')}`,
      });
    }

    const created = await Task.create(req.user.id, req.body);

    return res.status(201).json({
      success: true,
      message: 'Task created successfully.',
      data: created,
    });
  } catch (err) {
    console.error('createTask error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to create task.',
    });
  }
}

async function updateTask(req, res) {
  try {
    const { title, status, priority } = req.body || {};

    if (title !== undefined && String(title).trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Task title cannot be empty.',
      });
    }

    if (status !== undefined && !Task.VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Allowed values: ${Task.VALID_STATUSES.join(', ')}`,
      });
    }

    if (priority !== undefined && !Task.VALID_PRIORITIES.includes(priority)) {
      return res.status(400).json({
        success: false,
        message: `Invalid priority. Allowed values: ${Task.VALID_PRIORITIES.join(', ')}`,
      });
    }

    const updated = await Task.updateByIdAndUser(req.params.id, req.user.id, req.body);
    if (!updated) {
      return res.status(404).json({
        success: false,
        message: 'Task not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Task updated successfully.',
      data: updated,
    });
  } catch (err) {
    console.error('updateTask error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to update task.',
    });
  }
}

async function deleteTask(req, res) {
  try {
    const deleted = await Task.deleteByIdAndUser(req.params.id, req.user.id);
    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: 'Task not found.',
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Task deleted successfully.',
    });
  } catch (err) {
    console.error('deleteTask error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to delete task.',
    });
  }
}

async function clearCompleted(req, res) {
  try {
    const removedCount = await Task.deleteCompletedByUser(req.user.id);
    return res.status(200).json({
      success: true,
      message: `Cleared ${removedCount} completed task${removedCount === 1 ? '' : 's'}.`,
      data: { removedCount },
    });
  } catch (err) {
    console.error('clearCompleted error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to clear completed tasks.',
    });
  }
}

module.exports = {
  getTasks,
  getTaskStats,
  getSmartFocus,
  getTaskById,
  createTask,
  updateTask,
  deleteTask,
  clearCompleted,
};
