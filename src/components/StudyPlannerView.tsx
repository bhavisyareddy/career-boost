import { useState, useMemo } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  Edit3,
  Loader2,
  Plus,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import type { PlannerPriority, PlannerStatus, PlannerTask } from '../types';
import { deletePlannerTask, savePlannerTask } from '../lib/firestoreService';
import { formatUiError } from '../lib/apiClient';

interface StudyPlannerViewProps {
  uid: string;
  tasks: PlannerTask[];
  onTasksChange: (next: PlannerTask[]) => void;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getWeekBounds(baseIso: string): { start: string; end: string } {
  const date = new Date(`${baseIso}T00:00:00`);
  const day = date.getDay();
  const diffToMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(date);
  mon.setDate(date.getDate() + diffToMon);
  const sun = new Date(mon);
  sun.setDate(mon.getDate() + 6);
  return {
    start: mon.toISOString().slice(0, 10),
    end: sun.toISOString().slice(0, 10),
  };
}

const PRIORITY_STYLES: Record<PlannerPriority, string> = {
  High: 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border-red-200 dark:border-red-900/60',
  Medium: 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/60',
  Low: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700',
};

export function StudyPlannerView({ uid, tasks, onTasksChange }: StudyPlannerViewProps) {
  const todayIso = getTodayIso();
  const [scheduleView, setScheduleView] = useState<'daily' | 'weekly' | 'all'>('daily');
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [statusFilter, setStatusFilter] = useState<'all' | PlannerStatus>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | PlannerPriority>('all');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');
  const [title, setTitle] = useState('');
  const [dueDate, setDueDate] = useState(todayIso);
  const [priority, setPriority] = useState<PlannerPriority>('Medium');
  const [estimatedMinutes, setEstimatedMinutes] = useState(45);
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setSubject('');
    setTopic('');
    setTitle('');
    setDueDate(selectedDate || todayIso);
    setPriority('Medium');
    setEstimatedMinutes(45);
    setNotes('');
  };

  const startEdit = (task: PlannerTask) => {
    setEditingId(task.id);
    setSubject(task.subject);
    setTopic(task.topic);
    setTitle(task.title);
    setDueDate(task.dueDate);
    setPriority(task.priority);
    setEstimatedMinutes(task.estimatedMinutes);
    setNotes(task.notes);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!subject.trim() || !title.trim()) {
      setError('Please enter both a subject and study task title.');
      return;
    }

    setSaving(true);
    try {
      const existing = editingId ? tasks.find((t) => t.id === editingId) : null;
      const saved = await savePlannerTask(
        uid,
        {
          id: editingId || `pt_${Date.now()}`,
          subject: subject.trim(),
          topic: topic.trim(),
          title: title.trim(),
          dueDate: dueDate || todayIso,
          priority,
          status: existing ? existing.status : 'pending',
          estimatedMinutes: Number(estimatedMinutes) || 30,
          notes: notes.trim(),
        },
        Boolean(editingId)
      );
      if (editingId) {
        onTasksChange(tasks.map((t) => (t.id === saved.id ? saved : t)));
      } else {
        onTasksChange([...tasks, saved].sort((a, b) => a.dueDate.localeCompare(b.dueDate)));
      }
      resetForm();
    } catch (err) {
      setError(formatUiError(err, 'Could not save study task.'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (task: PlannerTask) => {
    setBusyId(task.id);
    setError(null);
    const nextStatus: PlannerStatus = task.status === 'completed' ? 'pending' : 'completed';
    try {
      const updated = await savePlannerTask(
        uid,
        {
          ...task,
          status: nextStatus,
        },
        true
      );
      onTasksChange(tasks.map((t) => (t.id === task.id ? updated : t)));
    } catch (err) {
      setError(formatUiError(err, 'Could not update task completion status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    setBusyId(taskId);
    setError(null);
    try {
      await deletePlannerTask(uid, taskId);
      onTasksChange(tasks.filter((t) => t.id !== taskId));
      if (editingId === taskId) resetForm();
    } catch (err) {
      setError(formatUiError(err, 'Could not delete task.'));
    } finally {
      setBusyId(null);
    }
  };

  const weekBounds = useMemo(() => getWeekBounds(selectedDate || todayIso), [selectedDate, todayIso]);

  const filteredTasks = useMemo(() => {
    return tasks
      .filter((t) => {
        if (scheduleView === 'daily' && t.dueDate !== selectedDate) return false;
        if (scheduleView === 'weekly' && (t.dueDate < weekBounds.start || t.dueDate > weekBounds.end)) {
          return false;
        }
        if (statusFilter !== 'all' && t.status !== statusFilter) return false;
        if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.status !== b.status) return a.status === 'pending' ? -1 : 1;
        return a.dueDate.localeCompare(b.dueDate);
      });
  }, [tasks, scheduleView, selectedDate, weekBounds, statusFilter, priorityFilter]);

  const todayTasks = tasks.filter((t) => t.dueDate === todayIso);
  const todayCompleted = todayTasks.filter((t) => t.status === 'completed').length;
  const totalCompleted = tasks.filter((t) => t.status === 'completed').length;
  const pendingHigh = tasks.filter((t) => t.status === 'pending' && t.priority === 'High').length;
  const plannedMinutesToday = todayTasks.reduce((sum, t) => sum + (t.estimatedMinutes || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Time &amp; Syllabus Organization
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-0.5">
            Daily Study Planner
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Plan daily &amp; weekly subjects, set priority levels, track study hours, and stay ahead of exam deadlines.
          </p>
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s Tasks</p>
          <p className="font-mono text-2xl font-bold tabular-nums mt-1">
            {todayCompleted}/{todayTasks.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s Planned Time</p>
          <p className="font-mono text-2xl font-bold tabular-nums mt-1 text-indigo-600 dark:text-indigo-400">
            {plannedMinutesToday}m
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">High Priority Pending</p>
          <p className="font-mono text-2xl font-bold tabular-nums mt-1 text-amber-600 dark:text-amber-400">
            {pendingHigh}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Overall Completed</p>
          <p className="font-mono text-2xl font-bold tabular-nums mt-1">
            {tasks.length > 0 ? `${Math.round((totalCompleted / tasks.length) * 100)}%` : '0%'}
          </p>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Add / Edit Study Task Form */}
        <form
          onSubmit={handleSaveTask}
          className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display font-bold text-base">
              {editingId ? 'Edit Study Task' : 'Add Study Task'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Subject *
            </label>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g., Indian Polity, DBMS, Physics"
              maxLength={120}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Task Title *
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Solve 30 PYQs on Fundamental Rights"
              maxLength={200}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Topic (Optional)
            </label>
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g., Articles 12–35"
              maxLength={180}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Study Date
              </label>
              <input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as PlannerPriority)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Estimated Duration (minutes)
            </label>
            <input
              type="number"
              min={5}
              max={720}
              step={5}
              value={estimatedMinutes}
              onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Notes / Target Outcome
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={800}
              placeholder="Revision checklist or book chapter..."
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold cursor-pointer"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {editingId ? 'Update Study Task' : 'Add to Study Plan'}
          </button>
        </form>

        {/* Right: Schedule Controls + Task List */}
        <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {/* Controls bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-800">
              {(['daily', 'weekly', 'all'] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => setScheduleView(view)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                    scheduleView === view
                      ? 'bg-indigo-600 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {view === 'all' ? 'All Dates' : `${view} Schedule`}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {scheduleView !== 'all' && (
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  aria-label="Filter schedule date"
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              )}

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | PlannerStatus)}
                aria-label="Filter by completion status"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="completed">Completed</option>
              </select>

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value as 'all' | PlannerPriority)}
                aria-label="Filter by priority"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              >
                <option value="all">All Priorities</option>
                <option value="High">High Priority</option>
                <option value="Medium">Medium Priority</option>
                <option value="Low">Low Priority</option>
              </select>
            </div>
          </div>

          {scheduleView === 'weekly' && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Showing week of <span className="font-mono font-semibold">{weekBounds.start}</span> to{' '}
              <span className="font-mono font-semibold">{weekBounds.end}</span>
            </p>
          )}

          {filteredTasks.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <CalendarDays className="w-8 h-8 text-slate-300 dark:text-slate-700 mx-auto" />
              <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                No study tasks match this view.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Use the form on the left to add a topic or adjust your date/status filters.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredTasks.map((task) => {
                const done = task.status === 'completed';
                return (
                  <div
                    key={task.id}
                    className={`py-3.5 flex items-start justify-between gap-3 ${done ? 'opacity-70' : ''}`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        disabled={busyId === task.id}
                        onClick={() => void handleToggleStatus(task)}
                        className="mt-0.5 text-indigo-600 dark:text-indigo-400 cursor-pointer shrink-0"
                        aria-label={done ? `Mark ${task.title} as pending` : `Mark ${task.title} as completed`}
                      >
                        {busyId === task.id ? (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        ) : done ? (
                          <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Circle className="w-5 h-5 text-slate-400 hover:text-indigo-600" />
                        )}
                      </button>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                            {task.subject}
                          </span>
                          {task.topic && (
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              · {task.topic}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 text-[11px] font-semibold border rounded-md ${PRIORITY_STYLES[task.priority]}`}
                          >
                            {task.priority}
                          </span>
                        </div>
                        <p
                          className={`font-display font-semibold text-sm ${
                            done ? 'line-through text-slate-500' : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {task.title}
                        </p>
                        {task.notes && (
                          <p className="text-xs text-slate-600 dark:text-slate-400">{task.notes}</p>
                        )}
                        <div className="flex items-center gap-4 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                          <span>{task.dueDate}</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {task.estimatedMinutes} min
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(task)}
                        aria-label={`Edit ${task.title}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === task.id}
                        onClick={() => void handleDeleteTask(task.id)}
                        aria-label={`Delete ${task.title}`}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
