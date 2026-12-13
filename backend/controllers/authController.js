const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Task = require('../models/Task');
const { getJwtSecret } = require('../middleware/authMiddleware');

function signToken(user) {
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign(
    {
      sub: String(user.id || user._id),
      email: user.email,
      name: user.name,
    },
    getJwtSecret(),
    { expiresIn }
  );
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function offsetDate(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

async function seedDemoTasks(userId) {
  const existing = await Task.findAllByUser(userId);
  if (existing.length > 0) return;

  const sampleTasks = [
    {
      title: 'Finalize Q4 Product Roadmap & Sprint Goals',
      description:
        'Align engineering, design, and analytics milestones ahead of Monday kickoff.',
      status: 'in_progress',
      priority: 'urgent',
      category: 'Work',
      dueDate: offsetDate(0),
      estimatedMinutes: 60,
      tags: ['roadmap', 'leadership', 'q4'],
      subtasks: [
        { id: 's1', title: 'Review customer feedback matrix', completed: true },
        { id: 's2', title: 'Lock engineering capacity estimates', completed: true },
        { id: 's3', title: 'Share executive summary deck', completed: false },
      ],
    },
    {
      title: 'Design System Token Audit (Dark & Light Themes)',
      description:
        'Verify contrast ratios and semantic surface tokens across dashboard cards and modals.',
      status: 'review',
      priority: 'high',
      category: 'Design',
      dueDate: offsetDate(1),
      estimatedMinutes: 45,
      tags: ['ui', 'accessibility', 'tokens'],
      subtasks: [
        { id: 's4', title: 'Audit badge contrast on dark surfaces', completed: true },
        { id: 's5', title: 'Update spacing scale documentation', completed: false },
      ],
    },
    {
      title: 'Optimize Task Query Indexing & Caching Layer',
      description:
        'Profile smart priority scoring endpoint and add query performance assertions.',
      status: 'todo',
      priority: 'high',
      category: 'Engineering',
      dueDate: offsetDate(2),
      estimatedMinutes: 90,
      tags: ['backend', 'performance'],
      subtasks: [
        { id: 's6', title: 'Benchmark smartScore sorting', completed: false },
        { id: 's7', title: 'Add regression test cases', completed: false },
      ],
    },
    {
      title: 'Prepare Release Notes & Changelog Banner',
      description:
        'Highlight Smart Focus Queue, Kanban drag-and-drop, and subtask checklists.',
      status: 'todo',
      priority: 'medium',
      category: 'Marketing',
      dueDate: offsetDate(4),
      estimatedMinutes: 20,
      tags: ['release', 'comms'],
      subtasks: [],
    },
    {
      title: 'Renew SSL Certificates & Verify CI/CD Pipeline',
      description:
        'Confirm automated Docker image build and health checks pass in staging.',
      status: 'todo',
      priority: 'urgent',
      category: 'Engineering',
      dueDate: offsetDate(-1),
      estimatedMinutes: 30,
      tags: ['devops', 'security'],
      subtasks: [],
    },
    {
      title: 'Book Annual Health Checkup & Eye Exam',
      description: 'Schedule morning slot before next sprint cycle starts.',
      status: 'todo',
      priority: 'low',
      category: 'Personal',
      dueDate: offsetDate(6),
      estimatedMinutes: 15,
      tags: ['wellness'],
      subtasks: [],
    },
    {
      title: 'Migrate Authentication Middleware to JWT Bearer Flow',
      description:
        'Standardize 401 responses and token expiration handling across REST endpoints.',
      status: 'done',
      priority: 'high',
      category: 'Engineering',
      dueDate: offsetDate(-2),
      estimatedMinutes: 50,
      tags: ['auth', 'security'],
      subtasks: [
        { id: 's8', title: 'Add bcryptjs password hashing', completed: true },
        { id: 's9', title: 'Write auth integration tests', completed: true },
      ],
    },
  ];

  for (const item of sampleTasks) {
    await Task.create(userId, item);
  }
}

async function register(req, res) {
  try {
    const { name, email, password } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Name must be at least 2 characters long.',
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address.',
      });
    }

    if (!password || String(password).length < 6) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 6 characters long.',
      });
    }

    const existing = await User.findByEmail(email);
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.',
      });
    }

    const created = await User.create({ name, email, password });
    const publicUser = User.toPublicUser(created);
    const token = signToken(publicUser);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      data: {
        user: publicUser,
        token,
      },
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to create account.',
    });
  }
}

async function login(req, res) {
  try {
    const { email, password } = req.body || {};

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    const user = await User.findByEmail(email);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const valid = await User.verifyPassword(password, user.password);
    if (!valid) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const publicUser = User.toPublicUser(user);
    const token = signToken(publicUser);

    return res.status(200).json({
      success: true,
      message: 'Signed in successfully.',
      data: {
        user: publicUser,
        token,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to sign in.',
    });
  }
}

async function demoLogin(req, res) {
  try {
    const demoEmail = 'alex@taskflow.app';
    let user = await User.findByEmail(demoEmail);

    if (!user) {
      user = await User.create({
        name: 'Alex Morgan',
        email: demoEmail,
        password: 'DemoUser2026!',
      });
    }

    const publicUser = User.toPublicUser(user);
    await seedDemoTasks(publicUser.id);
    const token = signToken(publicUser);

    return res.status(200).json({
      success: true,
      message: 'Signed into demo workspace.',
      data: {
        user: publicUser,
        token,
      },
    });
  } catch (err) {
    console.error('Demo login error:', err);
    return res.status(500).json({
      success: false,
      message: 'Failed to initialize demo session.',
    });
  }
}

async function getMe(req, res) {
  return res.status(200).json({
    success: true,
    data: { user: req.user },
  });
}

module.exports = {
  register,
  login,
  demoLogin,
  getMe,
};
