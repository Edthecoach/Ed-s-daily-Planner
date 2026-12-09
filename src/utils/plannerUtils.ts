import { Task, TaskPriority } from '../types/planner';

export function formatLocalYYYYMMDD(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDateString(): string {
  return formatLocalYYYYMMDD(new Date());
}

export function getOffsetDateString(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return formatLocalYYYYMMDD(d);
}

export function formatReadableDate(dateStr: string | null, todayStr: string): string {
  if (!dateStr) return 'No due date';
  if (dateStr === todayStr) return 'Today';

  const tomorrowStr = getOffsetDateString(1);
  if (dateStr === tomorrowStr) return 'Tomorrow';

  const yesterdayStr = getOffsetDateString(-1);
  if (dateStr === yesterdayStr) return 'Yesterday';

  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const parsed = new Date(y, m - 1, d);
  return parsed.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

export function formatPriorityLabel(priority: TaskPriority): string | null {
  switch (priority) {
    case 'high':
      return 'High priority';
    case 'medium':
      return 'Medium priority';
    case 'low':
      return 'Low priority';
    default:
      return null;
  }
}

export function getSubtaskProgress(
  parentId: string,
  allTasks: Task[]
): { total: number; done: number; label: string | null } {
  const subtasks = allTasks.filter((t) => t.parentId === parentId);
  const total = subtasks.length;
  if (total === 0) {
    return { total: 0, done: 0, label: null };
  }
  const done = subtasks.filter((t) => t.status === 'done').length;
  return {
    total,
    done,
    label: `${done} of ${total} done`,
  };
}
