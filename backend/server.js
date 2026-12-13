const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '.env') });

const { connectDB, getDbType } = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const taskRoutes = require('./routes/taskRoutes');

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'TaskFlow API',
    status: 'healthy',
    dbType: getDbType(),
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/tasks', taskRoutes);

app.use('/api', (req, res) => {
  res.status(404).json({
    success: false,
    message: `API route not found: ${req.method} ${req.originalUrl}`,
  });
});

const frontendDir = path.join(__dirname, '..', 'frontend');
const frontendIndex = path.join(frontendDir, 'index.html');
if (fs.existsSync(frontendDir)) {
  app.use(express.static(frontendDir));
}

app.get('/', (req, res) => {
  if (fs.existsSync(frontendIndex)) {
    return res.sendFile(frontendIndex);
  }
  return res.status(200).json({
    success: true,
    service: 'TaskFlow API',
    status: 'running',
  });
});

app.use((err, req, res, next) => {
  console.error('Unhandled server error:', err);
  res.status(err.status || 500).json({
    success: false,
    message: err.message || 'Internal server error.',
  });
});

async function startServer(port = process.env.PORT || 5001) {
  await connectDB();
  return new Promise((resolve) => {
    const server = app.listen(port, '0.0.0.0', () => {
      if (process.env.NODE_ENV !== 'test') {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        console.log(`Backend running on port ${actualPort}`);
      }
      resolve(server);
    });
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error('Failed to start TaskFlow server:', err);
    process.exit(1);
  });
}

module.exports = { app, startServer };
