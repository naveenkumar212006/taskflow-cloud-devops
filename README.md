# TaskFlow — Smart Task Management Application

TaskFlow is a full-stack smart task management workspace featuring a Kanban drag-and-drop board, structured List view, Smart Focus priority queue with a built-in Pomodoro timer, subtask checklists, dark/light themes, and JWT authentication.

## Features

- **Smart Priority Engine (`smartScore`)**: Dynamically ranks active tasks based on priority weight (`urgent`, `high`, `medium`, `low`), due-date proximity/overdue urgency, estimated effort quick-wins, and subtask progress.
- **Three Productivity Views**:
  - **Kanban Board**: Drag-and-drop cards across *To Do*, *In Progress*, *In Review*, and *Done* columns.
  - **List View**: Compact tabular view with inline status switching.
  - **Smart Focus View**: AI-style ranked priority queue, quick wins (< 25 min), and a built-in Deep Work Timer.
- **Rich Task Modeling**: Subtask checklists, category filters, comma-separated tags, estimated effort, and completion timestamps.
- **Authentication & Demo Workspace**: JWT-based registration and login with `bcryptjs` password hashing, plus a one-click **Launch Demo Workspace** option with pre-seeded tasks.
- **Multi-Database Support**: Supports **Supabase (PostgreSQL)** (`DB_TYPE=supabase`), built-in Node SQLite (`DB_TYPE=sqlite`), and MongoDB (`DB_TYPE=mongodb`).

## Project Structure

```text
TaskFlow/
├── frontend/
│   ├── index.html
│   ├── login.html
│   ├── register.html
│   ├── css/style.css
│   ├── js/
│   │   ├── app.js
│   │   ├── auth.js
│   │   └── tasks.js
│   └── assets/logo.png
├── backend/
│   ├── config/db.js
│   ├── models/
│   │   ├── User.js
│   │   └── Task.js
│   ├── routes/
│   │   ├── authRoutes.js
│   │   └── taskRoutes.js
│   ├── controllers/
│   │   ├── authController.js
│   │   └── taskController.js
│   ├── middleware/authMiddleware.js
│   ├── server.js
│   ├── package.json
│   └── .env
├── tests/
│   └── task.test.js
├── devops/
│   ├── Dockerfile
│   ├── docker-compose.yml
│   └── Jenkinsfile
├── .github/workflows/ci-cd.yml
├── .gitignore
└── README.md
```

## Quick Start (Local)

1. **Install backend dependencies**
   ```bash
   cd TaskFlow/backend
   npm install
   ```

2. **Start the server**
   ```bash
   npm start
   ```

3. **Open the application**
   Visit [http://localhost:5001](http://localhost:5001) in your browser.
   You can register a new account or click **Launch Demo Workspace** on the login page.

## Supabase Setup

1. Open your Supabase Dashboard **SQL Editor** and run the schema in `TaskFlow/backend/config/supabase-schema.sql` to create the `users` and `tasks` tables.
2. Ensure `TaskFlow/backend/.env` has `DB_TYPE=supabase` along with `SUPABASE_URL` and `SUPABASE_SECRET_KEY`.

## Running Tests

```bash
cd TaskFlow/backend
npm test
```

## Docker Deployment

Run TaskFlow (Nginx frontend + Node/Express backend connected to Supabase) using Docker Compose:

```bash
cd TaskFlow
docker compose up --build -d
```

- Docker Hub images:
  - Backend: `naveenkumar21032006/taskflow-backend:latest`
  - Frontend: `naveenkumar21032006/taskflow-frontend:latest`
- Frontend (Nginx): [http://localhost:8080](http://localhost:8080)
- Backend API: [http://localhost:5001/api/health](http://localhost:5001/api/health)

*(For a self-contained MongoDB stack, use `docker compose -f devops/docker-compose.yml up --build -d`.)*
