const express = require('express');
const {
  getTasks,
  getTaskStats,
  getSmartFocus,
  getTaskById,
  createTask,
  updateTask,
  deleteTask,
  clearCompleted,
} = require('../controllers/taskController');
const { protect } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(protect);

router.get('/stats', getTaskStats);
router.get('/smart-focus', getSmartFocus);
router.delete('/completed', clearCompleted);

router.route('/').get(getTasks).post(createTask);
router.route('/:id').get(getTaskById).put(updateTask).patch(updateTask).delete(deleteTask);

module.exports = router;
