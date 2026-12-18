import type { Progress, TaskItem, TaskStatus } from './types';
import { asRecord, asString, truncate } from './text';

const VALID_STATUS: readonly TaskStatus[] = ['pending', 'in_progress', 'completed'];

/** Progress exists only when there is an explicit, non-empty task list. */
export function progressFrom(tasks: readonly TaskItem[]): Progress | undefined {
  if (tasks.length === 0) return undefined;
  const done = tasks.filter((t) => t.status === 'completed').length;
  const active = tasks.find((t) => t.status === 'in_progress');
  return { done, total: tasks.length, ...(active ? { label: truncate(active.subject, 40) } : {}) };
}

/** Parses TodoWrite tool_input.todos into task items. Returns undefined if malformed. */
export function tasksFromTodoWrite(toolInput: unknown): TaskItem[] | undefined {
  const todos = asRecord(toolInput).todos;
  if (!Array.isArray(todos)) return undefined;
  return todos.map((raw, index) => {
    const todo = asRecord(raw);
    const status = VALID_STATUS.find((s) => s === todo.status) ?? 'pending';
    const subject =
      (status === 'in_progress' ? asString(todo.activeForm) : undefined) ??
      asString(todo.content) ??
      `Task ${index + 1}`;
    return { id: `todo-${index}`, subject: truncate(subject, 80), status };
  });
}

export function addTask(tasks: readonly TaskItem[], id: string, subject: string): TaskItem[] {
  if (tasks.some((t) => t.id === id)) return [...tasks];
  return [...tasks, { id, subject: truncate(subject, 80), status: 'pending' }];
}

export function completeTask(tasks: readonly TaskItem[], id: string, subject?: string): TaskItem[] {
  if (!tasks.some((t) => t.id === id)) {
    return [...tasks, { id, subject: truncate(subject ?? `Task ${id}`, 80), status: 'completed' }];
  }
  return tasks.map((t) => (t.id === id ? { ...t, status: 'completed' as const } : t));
}
