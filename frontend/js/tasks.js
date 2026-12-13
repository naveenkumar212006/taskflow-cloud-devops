(function () {
  const {
    apiFetch,
    clearSession,
    getStoredUser,
    setSession,
    getToken,
    toggleTheme,
    showToast,
    escapeHtml,
    getInitials,
    formatDueDate,
    requireAuth,
  } = window.TaskFlowApp;

  if (!requireAuth()) return;

  const COLUMNS = [
    { key: 'todo', label: 'To Do' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'review', label: 'In Review' },
    { key: 'done', label: 'Done' },
  ];

  const state = {
    tasks: [],
    stats: null,
    smartFocus: null,
    view: 'board', // board | list | focus
    navSection: 'all', // all | focus | today | done
    filters: {
      status: 'all',
      priority: 'all',
      category: 'all',
      search: '',
      sort: 'smart',
    },
    modalSubtasks: [],
    timer: {
      secondsLeft: 25 * 60,
      intervalId: null,
      running: false,
      activeTaskTitle: 'Select a top task to focus on',
    },
  };

  // DOM References
  const sidebar = document.getElementById('sidebar');
  const sidebarBackdrop = document.getElementById('sidebarBackdrop');
  const boardView = document.getElementById('boardView');
  const listView = document.getElementById('listView');
  const focusView = document.getElementById('focusView');
  const insightsStrip = document.getElementById('insightsStrip');

  const taskModalBackdrop = document.getElementById('taskModalBackdrop');
  const taskForm = document.getElementById('taskForm');
  const subtaskList = document.getElementById('subtaskList');

  function renderUserProfile(user) {
    if (!user) return;
    const avatar = document.getElementById('userAvatar');
    const nameEl = document.getElementById('userName');
    const emailEl = document.getElementById('userEmail');

    avatar.textContent = getInitials(user.name);
    avatar.style.backgroundColor = user.avatarColor || '#4F46E5';
    nameEl.textContent = user.name;
    emailEl.textContent = user.email;
  }

  async function syncProfile() {
    renderUserProfile(getStoredUser());
    try {
      const res = await apiFetch('/auth/me');
      if (res.data?.user) {
        setSession(getToken(), res.data.user);
        renderUserProfile(res.data.user);
      }
    } catch {
      // Handled by apiFetch if 401
    }
  }

  async function loadWorkspaceData() {
    const params = new URLSearchParams();
    if (state.filters.status !== 'all') params.set('status', state.filters.status);
    if (state.filters.priority !== 'all') params.set('priority', state.filters.priority);
    if (state.filters.category !== 'all') params.set('category', state.filters.category);
    if (state.filters.search.trim()) params.set('search', state.filters.search.trim());
    params.set('sort', state.filters.sort);

    const [tasksRes, statsRes, focusRes] = await Promise.all([
      apiFetch(`/tasks?${params.toString()}`),
      apiFetch('/tasks/stats'),
      apiFetch('/tasks/smart-focus'),
    ]);

    state.tasks = tasksRes.data || [];
    state.stats = statsRes.data || null;
    state.smartFocus = focusRes.data || null;

    renderStats();
    renderInsights();
    renderActiveView();
  }

  function renderStats() {
    const s = state.stats;
    if (!s) return;

    document.getElementById('statActive').textContent = s.active;
    document.getElementById('statTotalFoot').textContent = `${s.total} total in workspace`;
    document.getElementById('statRate').textContent = `${s.completionRate}%`;
    document.getElementById('statDoneFoot').textContent = `${s.completed} completed`;
    document.getElementById('statDueToday').textContent = s.dueToday;
    document.getElementById('statOverdue').textContent = s.overdue;

    // Sidebar badges
    document.getElementById('navCountAll').textContent = s.total;
    document.getElementById('navCountActive').textContent = s.active;
    document.getElementById('navCountToday').textContent = s.dueToday;
    document.getElementById('navCountDone').textContent = s.completed;

    document.querySelectorAll('[data-cat-count]').forEach((el) => {
      const cat = el.getAttribute('data-cat-count');
      el.textContent = s.byCategory?.[cat] || 0;
    });

    // Pulse widget
    document.getElementById('pulsePercent').textContent = `${s.completionRate}%`;
    document.getElementById('pulseFill').style.width = `${s.completionRate}%`;
    const hrs = (s.totalMinutesRemaining / 60).toFixed(1);
    document.getElementById('pulseMeta').textContent = `${hrs} hrs estimated remaining`;
  }

  function renderInsights() {
    const insights = state.smartFocus?.insights || [];
    if (insights.length === 0) {
      insightsStrip.innerHTML = '';
      return;
    }

    insightsStrip.innerHTML = insights
      .map(
        (item) => `
      <article class="insight-card ${escapeHtml(item.type)}">
        <span class="insight-badge"></span>
        <div>
          <div class="insight-title">${escapeHtml(item.title)}</div>
          <div class="insight-detail">${escapeHtml(item.detail)}</div>
        </div>
      </article>
    `
      )
      .join('');
  }

  function getFilteredTasksForSection() {
    if (state.navSection === 'today') {
      const todayStr = new Date().toISOString().slice(0, 10);
      return state.tasks.filter((t) => t.dueDate && t.dueDate.slice(0, 10) === todayStr);
    }
    return state.tasks;
  }

  function renderActiveView() {
    boardView.classList.toggle('hidden', state.view !== 'board');
    listView.classList.toggle('hidden', state.view !== 'list');
    focusView.classList.toggle('hidden', state.view !== 'focus');

    document.querySelectorAll('.view-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === state.view);
    });

    const visibleTasks = getFilteredTasksForSection();

    if (state.view === 'board') {
      renderBoardView(visibleTasks);
    } else if (state.view === 'list') {
      renderListView(visibleTasks);
    } else {
      renderFocusView();
    }
  }

  function buildTaskCardHtml(task) {
    const due = formatDueDate(task.dueDate, task.status);
    const totalSub = task.subtasks?.length || 0;
    const doneSub = task.subtasks?.filter((s) => s.completed).length || 0;
    const subPct = totalSub > 0 ? Math.round((doneSub / totalSub) * 100) : 0;

    return `
      <article class="task-card ${task.status === 'done' ? 'is-done' : ''}" draggable="true" data-task-id="${escapeHtml(task.id)}">
        <div class="task-card-top">
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
            <span class="badge badge-${escapeHtml(task.priority)}">${escapeHtml(task.priority)}</span>
            <span class="badge badge-category">${escapeHtml(task.category)}</span>
          </div>
          ${task.status !== 'done' ? `<span class="smart-chip" title="Smart Priority Score">&#9889; ${task.smartScore}</span>` : ''}
        </div>

        <h4 class="task-title">${escapeHtml(task.title)}</h4>
        ${task.description ? `<p class="task-desc">${escapeHtml(task.description)}</p>` : ''}

        ${
          task.tags && task.tags.length > 0
            ? `<div class="task-tags">${task.tags
                .map((tag) => `<span class="tag-chip">#${escapeHtml(tag)}</span>`)
                .join('')}</div>`
            : ''
        }

        ${
          totalSub > 0
            ? `
          <div class="subtask-progress">
            <div class="subtask-meta">
              <span>Subtasks</span>
              <span>${doneSub}/${totalSub}</span>
            </div>
            <div class="subtask-bar">
              <div class="subtask-bar-fill" style="width:${subPct}%"></div>
            </div>
          </div>`
            : ''
        }

        <div class="task-card-footer">
          <span class="due-pill ${due.state}">${escapeHtml(due.text)} &middot; ${task.estimatedMinutes}m</span>
          <div class="card-actions">
            <button class="mini-btn" data-action="toggle-done" data-id="${escapeHtml(task.id)}" title="${task.status === 'done' ? 'Reopen task' : 'Mark complete'}">
              ${task.status === 'done' ? '&#8634;' : '&#10003;'}
            </button>
            <button class="mini-btn" data-action="edit" data-id="${escapeHtml(task.id)}" title="Edit task">&#9998;</button>
            <button class="mini-btn delete" data-action="delete" data-id="${escapeHtml(task.id)}" title="Delete task">&#128465;</button>
          </div>
        </div>
      </article>
    `;
  }

  function renderBoardView(tasks) {
    boardView.innerHTML = COLUMNS.map((col) => {
      const colTasks = tasks.filter((t) => t.status === col.key);
      return `
        <div class="kanban-column" data-column-status="${col.key}">
          <div class="column-header">
            <div class="column-title-wrap">
              <span class="status-dot ${col.key}"></span>
              <span>${col.label}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px">
              <span class="column-count">${colTasks.length}</span>
              <button class="mini-btn" data-add-status="${col.key}" title="Quick add to ${col.label}">+</button>
            </div>
          </div>
          <div class="column-cards">
            ${
              colTasks.length > 0
                ? colTasks.map(buildTaskCardHtml).join('')
                : `<div class="empty-state" style="padding:26px 12px;font-size:0.8rem">No tasks in ${col.label}</div>`
            }
          </div>
        </div>
      `;
    }).join('');

    attachDragAndDropHandlers();
  }

  function renderListView(tasks) {
    if (tasks.length === 0) {
      listView.innerHTML = `
        <div class="empty-state">
          <h4>No matching tasks found</h4>
          <p>Try clearing filters or create a new task to get started.</p>
          <button class="btn btn-primary" onclick="document.getElementById('newTaskBtn').click()">+ Create Task</button>
        </div>
      `;
      return;
    }

    const statusLabels = {
      todo: 'To Do',
      in_progress: 'In Progress',
      review: 'In Review',
      done: 'Done',
    };

    listView.innerHTML = `
      <div class="list-view-card">
        <table class="task-table">
          <thead>
            <tr>
              <th>Task</th>
              <th>Status</th>
              <th>Priority</th>
              <th>Category</th>
              <th>Due Date</th>
              <th>Smart Score</th>
              <th style="text-align:right">Actions</th>
            </tr>
          </thead>
          <tbody>
            ${tasks
              .map((t) => {
                const due = formatDueDate(t.dueDate, t.status);
                return `
                  <tr>
                    <td>
                      <div style="font-weight:700;${t.status === 'done' ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">
                        ${escapeHtml(t.title)}
                      </div>
                      ${t.description ? `<div style="font-size:0.76rem;color:var(--text-muted)">${escapeHtml(t.description).slice(0, 75)}</div>` : ''}
                    </td>
                    <td>
                      <select class="select-sm" data-inline-status="${escapeHtml(t.id)}">
                        ${Object.entries(statusLabels)
                          .map(
                            ([val, label]) =>
                              `<option value="${val}" ${t.status === val ? 'selected' : ''}>${label}</option>`
                          )
                          .join('')}
                      </select>
                    </td>
                    <td><span class="badge badge-${escapeHtml(t.priority)}">${escapeHtml(t.priority)}</span></td>
                    <td><span class="badge badge-category">${escapeHtml(t.category)}</span></td>
                    <td><span class="due-pill ${due.state}">${escapeHtml(due.text)}</span></td>
                    <td>${t.status === 'done' ? '—' : `<span class="smart-chip">&#9889; ${t.smartScore}</span>`}</td>
                    <td style="text-align:right">
                      <button class="mini-btn" data-action="edit" data-id="${escapeHtml(t.id)}">Edit</button>
                      <button class="mini-btn delete" data-action="delete" data-id="${escapeHtml(t.id)}">Delete</button>
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  function formatTimer(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function renderFocusView() {
    const recommended = state.smartFocus?.recommended || [];
    const quickWins = state.smartFocus?.quickWins || [];

    focusView.innerHTML = `
      <div class="focus-grid">
        <div class="panel-card">
          <h3 class="panel-title">Smart Priority Queue</h3>
          <p class="panel-sub">Tasks automatically ranked by priority weight, due urgency, and effort.</p>
          <div class="focus-list">
            ${
              recommended.length > 0
                ? recommended
                    .map(
                      (t, idx) => `
                  <div class="focus-item">
                    <div style="display:flex;align-items:flex-start;gap:12px">
                      <span class="focus-rank">${idx + 1}</span>
                      <div>
                        <div style="font-weight:700;font-size:0.92rem">${escapeHtml(t.title)}</div>
                        <div style="font-size:0.78rem;color:var(--text-muted);margin-top:3px">
                          <span class="badge badge-${escapeHtml(t.priority)}">${escapeHtml(t.priority)}</span>
                          &middot; ${escapeHtml(t.category)} &middot; ${t.estimatedMinutes}m &middot; Smart Score ${t.smartScore}
                        </div>
                      </div>
                    </div>
                    <div style="display:flex;gap:6px">
                      <button class="btn btn-secondary btn-sm" data-focus-pick="${escapeHtml(t.id)}">Focus</button>
                      <button class="btn btn-primary btn-sm" data-action="toggle-done" data-id="${escapeHtml(t.id)}">Complete</button>
                    </div>
                  </div>
                `
                    )
                    .join('')
                : `<div class="empty-state"><h4>All caught up!</h4><p>No active tasks remaining in your queue.</p></div>`
            }
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:16px">
          <div class="panel-card">
            <h3 class="panel-title">Deep Work Timer</h3>
            <p class="panel-sub">Stay locked in on one priority task at a time.</p>
            <div class="timer-box">
              <div class="timer-display" id="timerDisplay">${formatTimer(state.timer.secondsLeft)}</div>
              <div class="timer-task-label" id="timerTaskLabel">${escapeHtml(state.timer.activeTaskTitle)}</div>
              <div class="timer-controls">
                <button class="btn btn-primary btn-sm" id="timerStartBtn">${state.timer.running ? 'Pause' : 'Start Focus'}</button>
                <button class="btn btn-secondary btn-sm" id="timerResetBtn">Reset 25m</button>
              </div>
            </div>
          </div>

          <div class="panel-card">
            <h3 class="panel-title">Quick Wins (&le; 25 min)</h3>
            <p class="panel-sub">Clear small tasks fast to build momentum.</p>
            <div class="focus-list">
              ${
                quickWins.length > 0
                  ? quickWins
                      .map(
                        (t) => `
                    <div class="focus-item">
                      <div>
                        <div style="font-weight:600;font-size:0.86rem">${escapeHtml(t.title)}</div>
                        <div style="font-size:0.75rem;color:var(--text-muted)">${t.estimatedMinutes}m &middot; ${escapeHtml(t.category)}</div>
                      </div>
                      <button class="btn btn-secondary btn-sm" data-action="toggle-done" data-id="${escapeHtml(t.id)}">&#10003;</button>
                    </div>
                  `
                      )
                      .join('')
                  : `<p style="font-size:0.82rem;color:var(--text-muted)">No quick wins queued right now.</p>`
              }
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function attachDragAndDropHandlers() {
    let draggedTaskId = null;

    boardView.querySelectorAll('.task-card').forEach((card) => {
      card.addEventListener('dragstart', () => {
        draggedTaskId = card.getAttribute('data-task-id');
        card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        draggedTaskId = null;
      });
    });

    boardView.querySelectorAll('.kanban-column').forEach((col) => {
      col.addEventListener('dragover', (e) => {
        e.preventDefault();
        col.classList.add('drag-over');
      });
      col.addEventListener('dragleave', () => {
        col.classList.remove('drag-over');
      });
      col.addEventListener('drop', async (e) => {
        e.preventDefault();
        col.classList.remove('drag-over');
        const nextStatus = col.getAttribute('data-column-status');
        if (!draggedTaskId || !nextStatus) return;

        const task = state.tasks.find((t) => t.id === draggedTaskId);
        if (!task || task.status === nextStatus) return;

        await updateTaskStatus(draggedTaskId, nextStatus);
      });
    });
  }

  async function updateTaskStatus(taskId, nextStatus) {
    try {
      await apiFetch(`/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast('Task status updated', 'success');
      await loadWorkspaceData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function deleteTask(taskId) {
    try {
      await apiFetch(`/tasks/${taskId}`, { method: 'DELETE' });
      showToast('Task deleted', 'info');
      await loadWorkspaceData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderSubtasksEditor() {
    if (state.modalSubtasks.length === 0) {
      subtaskList.innerHTML = '';
      return;
    }

    subtaskList.innerHTML = state.modalSubtasks
      .map(
        (sub, index) => `
      <div class="subtask-item">
        <label>
          <input type="checkbox" data-sub-toggle="${index}" ${sub.completed ? 'checked' : ''} />
          <span style="${sub.completed ? 'text-decoration:line-through;color:var(--text-muted)' : ''}">${escapeHtml(sub.title)}</span>
        </label>
        <button type="button" class="mini-btn delete" data-sub-remove="${index}">&times;</button>
      </div>
    `
      )
      .join('');
  }

  function openTaskModal(task = null, presetStatus = 'todo') {
    document.getElementById('modalTitle').textContent = task ? 'Edit Task' : 'Create New Task';
    document.getElementById('taskId').value = task ? task.id : '';
    document.getElementById('taskTitle').value = task ? task.title : '';
    document.getElementById('taskDescription').value = task ? task.description : '';
    document.getElementById('taskStatus').value = task ? task.status : presetStatus;
    document.getElementById('taskPriority').value = task ? task.priority : 'medium';
    document.getElementById('taskCategory').value = task ? task.category : 'Work';
    document.getElementById('taskDueDate').value = task && task.dueDate ? task.dueDate.slice(0, 10) : '';
    document.getElementById('taskEstimate').value = task ? task.estimatedMinutes || 30 : 30;
    document.getElementById('taskTags').value = task && task.tags ? task.tags.join(', ') : '';

    state.modalSubtasks = task && Array.isArray(task.subtasks)
      ? task.subtasks.map((s) => ({ ...s }))
      : [];
    renderSubtasksEditor();

    taskModalBackdrop.classList.remove('hidden');
    document.getElementById('taskTitle').focus();
  }

  function closeTaskModal() {
    taskModalBackdrop.classList.add('hidden');
    taskForm.reset();
    state.modalSubtasks = [];
    renderSubtasksEditor();
  }

  // Event Listeners
  document.getElementById('newTaskBtn').addEventListener('click', () => openTaskModal(null, 'todo'));
  document.getElementById('closeModalBtn').addEventListener('click', closeTaskModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeTaskModal);

  taskModalBackdrop.addEventListener('click', (e) => {
    if (e.target === taskModalBackdrop) closeTaskModal();
  });

  document.getElementById('addSubtaskBtn').addEventListener('click', () => {
    const input = document.getElementById('newSubtaskInput');
    const title = input.value.trim();
    if (!title) return;
    state.modalSubtasks.push({
      id: `sub_${Date.now()}_${Math.random().toString(16).slice(2, 6)}`,
      title,
      completed: false,
    });
    input.value = '';
    renderSubtasksEditor();
  });

  document.getElementById('newSubtaskInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('addSubtaskBtn').click();
    }
  });

  subtaskList.addEventListener('change', (e) => {
    const idx = e.target.getAttribute('data-sub-toggle');
    if (idx !== null) {
      state.modalSubtasks[Number(idx)].completed = e.target.checked;
      renderSubtasksEditor();
    }
  });

  subtaskList.addEventListener('click', (e) => {
    const idx = e.target.getAttribute('data-sub-remove');
    if (idx !== null) {
      state.modalSubtasks.splice(Number(idx), 1);
      renderSubtasksEditor();
    }
  });

  taskForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    const id = document.getElementById('taskId').value;
    const rawTags = document.getElementById('taskTags').value;
    const tags = rawTags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      title: document.getElementById('taskTitle').value.trim(),
      description: document.getElementById('taskDescription').value.trim(),
      status: document.getElementById('taskStatus').value,
      priority: document.getElementById('taskPriority').value,
      category: document.getElementById('taskCategory').value,
      dueDate: document.getElementById('taskDueDate').value || null,
      estimatedMinutes: Number(document.getElementById('taskEstimate').value) || 30,
      tags,
      subtasks: state.modalSubtasks,
    };

    const saveBtn = document.getElementById('saveTaskBtn');
    try {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving...';

      if (id) {
        await apiFetch(`/tasks/${id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
        showToast('Task updated successfully', 'success');
      } else {
        await apiFetch('/tasks', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        showToast('Task created successfully', 'success');
      }

      closeTaskModal();
      await loadWorkspaceData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Task';
    }
  });

  // Delegated actions on workspace views
  document.querySelector('.workspace-body').addEventListener('click', async (e) => {
    const addStatus = e.target.getAttribute('data-add-status');
    if (addStatus) {
      openTaskModal(null, addStatus);
      return;
    }

    const focusPickId = e.target.getAttribute('data-focus-pick');
    if (focusPickId) {
      const picked = state.tasks.find((t) => t.id === focusPickId);
      if (picked) {
        clearInterval(state.timer.intervalId);
        state.timer.running = false;
        state.timer.secondsLeft = Math.min(60, Math.max(5, picked.estimatedMinutes || 25)) * 60;
        state.timer.activeTaskTitle = picked.title;
        renderFocusView();
        showToast(`Focus timer set for "${picked.title}"`, 'info');
      }
      return;
    }

    if (e.target.id === 'timerStartBtn') {
      if (state.timer.running) {
        clearInterval(state.timer.intervalId);
        state.timer.running = false;
      } else {
        state.timer.running = true;
        state.timer.intervalId = setInterval(() => {
          if (state.timer.secondsLeft > 0) {
            state.timer.secondsLeft -= 1;
            const display = document.getElementById('timerDisplay');
            if (display) display.textContent = formatTimer(state.timer.secondsLeft);
          } else {
            clearInterval(state.timer.intervalId);
            state.timer.running = false;
            showToast('Focus sprint complete! Great job.', 'success');
            renderFocusView();
          }
        }, 1000);
      }
      renderFocusView();
      return;
    }

    if (e.target.id === 'timerResetBtn') {
      clearInterval(state.timer.intervalId);
      state.timer.running = false;
      state.timer.secondsLeft = 25 * 60;
      renderFocusView();
      return;
    }

    const actionBtn = e.target.closest('[data-action]');
    if (!actionBtn) return;

    const action = actionBtn.getAttribute('data-action');
    const id = actionBtn.getAttribute('data-id');
    const task = state.tasks.find((t) => t.id === id);
    if (!task) return;

    if (action === 'edit') {
      openTaskModal(task);
    } else if (action === 'delete') {
      await deleteTask(id);
    } else if (action === 'toggle-done') {
      const nextStatus = task.status === 'done' ? 'todo' : 'done';
      await updateTaskStatus(id, nextStatus);
    }
  });

  document.querySelector('.workspace-body').addEventListener('change', async (e) => {
    const taskId = e.target.getAttribute('data-inline-status');
    if (taskId) {
      await updateTaskStatus(taskId, e.target.value);
    }
  });

  // View Switcher
  document.querySelectorAll('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.view = btn.getAttribute('data-view');
      renderActiveView();
    });
  });

  // Status Filter Pills
  document.getElementById('statusFilterPills').addEventListener('click', async (e) => {
    const pill = e.target.closest('[data-status]');
    if (!pill) return;

    document.querySelectorAll('#statusFilterPills .pill-btn').forEach((b) => b.classList.remove('active'));
    pill.classList.add('active');
    state.filters.status = pill.getAttribute('data-status');
    await loadWorkspaceData();
  });

  // Dropdown Filters & Search
  document.getElementById('priorityFilter').addEventListener('change', async (e) => {
    state.filters.priority = e.target.value;
    await loadWorkspaceData();
  });

  document.getElementById('categoryFilter').addEventListener('change', async (e) => {
    state.filters.category = e.target.value;
    await loadWorkspaceData();
  });

  document.getElementById('sortSelect').addEventListener('change', async (e) => {
    state.filters.sort = e.target.value;
    await loadWorkspaceData();
  });

  let searchTimeout = null;
  document.getElementById('searchInput').addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(async () => {
      state.filters.search = e.target.value;
      await loadWorkspaceData();
    }, 220);
  });

  // Clear Completed
  document.getElementById('clearCompletedBtn').addEventListener('click', async () => {
    try {
      const res = await apiFetch('/tasks/completed', { method: 'DELETE' });
      showToast(res.message || 'Cleared completed tasks', 'info');
      await loadWorkspaceData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Sidebar Workspace Navigation
  function setActiveSidebarItem(selector, clicked) {
    document.querySelectorAll('.sidebar .nav-item').forEach((item) => item.classList.remove('active'));
    clicked.classList.add('active');
  }

  document.getElementById('workspaceNav').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-nav]');
    if (!btn) return;
    setActiveSidebarItem('#workspaceNav', btn);

    const nav = btn.getAttribute('data-nav');
    state.navSection = nav;
    state.filters.category = 'all';
    document.getElementById('categoryFilter').value = 'all';

    if (nav === 'all') {
      document.getElementById('workspaceTitle').textContent = 'All Tasks';
      state.filters.status = 'all';
      if (state.view === 'focus') state.view = 'board';
    } else if (nav === 'focus') {
      document.getElementById('workspaceTitle').textContent = 'Smart Focus';
      state.filters.status = 'all';
      state.view = 'focus';
    } else if (nav === 'today') {
      document.getElementById('workspaceTitle').textContent = 'Due Today';
      state.filters.status = 'all';
      state.view = 'list';
    } else if (nav === 'done') {
      document.getElementById('workspaceTitle').textContent = 'Completed Archive';
      state.filters.status = 'done';
      state.view = 'list';
    }

    document.querySelectorAll('#statusFilterPills .pill-btn').forEach((p) => {
      p.classList.toggle('active', p.getAttribute('data-status') === state.filters.status);
    });

    closeMobileSidebar();
    await loadWorkspaceData();
  });

  document.getElementById('categoryNav').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-category]');
    if (!btn) return;
    setActiveSidebarItem('#categoryNav', btn);

    const category = btn.getAttribute('data-category');
    state.navSection = 'all';
    state.filters.category = category;
    state.filters.status = 'all';
    document.getElementById('categoryFilter').value = category;
    document.getElementById('workspaceTitle').textContent = `${category} Tasks`;

    if (state.view === 'focus') state.view = 'board';
    closeMobileSidebar();
    await loadWorkspaceData();
  });

  // Theme & Logout & Mobile Sidebar
  document.getElementById('themeToggleBtn').addEventListener('click', toggleTheme);
  document.getElementById('logoutBtn').addEventListener('click', () => {
    clearSession();
    window.location.href = 'login.html';
  });

  function openMobileSidebar() {
    sidebar.classList.add('open');
    sidebarBackdrop.classList.add('open');
  }
  function closeMobileSidebar() {
    sidebar.classList.remove('open');
    sidebarBackdrop.classList.remove('open');
  }

  document.getElementById('openSidebarBtn').addEventListener('click', openMobileSidebar);
  document.getElementById('closeSidebarBtn').addEventListener('click', closeMobileSidebar);
  sidebarBackdrop.addEventListener('click', closeMobileSidebar);

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const tag = (e.target.tagName || '').toLowerCase();
    const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select';

    if (e.key === 'Escape' && !taskModalBackdrop.classList.contains('hidden')) {
      closeTaskModal();
      return;
    }
    if (isTyping) return;

    if (e.key === '/') {
      e.preventDefault();
      document.getElementById('searchInput').focus();
    } else if (e.key.toLowerCase() === 'n') {
      e.preventDefault();
      openTaskModal(null, 'todo');
    }
  });

  // Initialize Workspace
  syncProfile();
  loadWorkspaceData().catch((err) => {
    showToast(err.message || 'Failed to load tasks', 'error');
  });
})();
