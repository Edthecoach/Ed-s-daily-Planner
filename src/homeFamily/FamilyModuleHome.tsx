import React, { useMemo, useState } from 'react';
import {
  Calendar,
  CalendarHeart,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Lock,
  Plus,
  Users,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { CalendarEvent, CalendarMapping } from '../types/calendar';
import { AreaIcon } from '../components/AreaIcon';
import { TaskRowItem } from '../components/TaskRowItem';
import { createTask } from '../services/plannerRepository';
import { FamilyDateRecord, FamilyPlan, Person } from './types';
import {
  buildUpcomingDatesTimeline,
  evaluateContactStatus,
} from './homeFamilyStats';
import { FamilyPeopleTab } from './FamilyPeopleTab';
import { FamilyDatesTab } from './FamilyDatesTab';
import { FamilyPlansTab } from './FamilyPlansTab';

type FamilyTabId = 'tasks' | 'people' | 'dates' | 'plans';

interface FamilyModuleHomeProps {
  uid: string;
  area: Area;
  todayStr: string;
  allTasks: Task[];
  areasMap: Map<string, Area>;
  activeAreas: Area[];
  events: CalendarEvent[];
  calendarsMap: Map<string, CalendarMapping>;
  people: Person[];
  familyDates: FamilyDateRecord[];
  familyPlans: FamilyPlan[];
  onToggleTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onToggleStarTask: (task: Task) => void;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
  onOpenNewTaskModal: () => void;
}

export const FamilyModuleHome: React.FC<FamilyModuleHomeProps> = ({
  uid,
  area,
  todayStr,
  allTasks,
  areasMap,
  activeAreas,
  events,
  calendarsMap,
  people,
  familyDates,
  familyPlans,
  onToggleTask,
  onSelectTask,
  onToggleStarTask,
  onMakeTaskFromEvent,
  onOpenNewTaskModal,
}) => {
  const [activeTab, setActiveTab] = useState<FamilyTabId>('tasks');
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 3500);
  };

  const areaTopTasks = useMemo(
    () =>
      allTasks.filter(
        (t) => t.areaId === area.id && t.parentId === null && t.status !== 'someday'
      ),
    [allTasks, area.id]
  );

  const openTasks = useMemo(
    () =>
      areaTopTasks
        .filter((t) => t.status === 'open')
        .sort((a, b) => {
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          if (a.dueDate) return -1;
          if (b.dueDate) return 1;
          return a.position - b.position;
        }),
    [areaTopTasks]
  );

  const doneTasks = useMemo(
    () => areaTopTasks.filter((t) => t.status === 'done'),
    [areaTopTasks]
  );

  const areaPeople = useMemo(
    () => people.filter((p) => p.areaId === area.id && !p.archived),
    [people, area.id]
  );

  const overduePeopleCount = useMemo(
    () =>
      areaPeople.filter((p) => evaluateContactStatus(p, todayStr).isOverdue)
        .length,
    [areaPeople, todayStr]
  );

  const areaDates = useMemo(
    () => familyDates.filter((d) => d.areaId === area.id),
    [familyDates, area.id]
  );

  const upcomingDatesCount = useMemo(
    () => buildUpcomingDatesTimeline(areaPeople, areaDates, todayStr, 90).length,
    [areaPeople, areaDates, todayStr]
  );

  const areaPlans = useMemo(
    () => familyPlans.filter((p) => p.areaId === area.id),
    [familyPlans, area.id]
  );

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTaskTitle.trim() || addingTask) return;
    setAddingTask(true);
    try {
      await createTask(uid, {
        title: quickTaskTitle.trim(),
        areaId: area.id,
      });
      setQuickTaskTitle('');
    } finally {
      setAddingTask(false);
    }
  };

  const tabs: Array<{
    id: FamilyTabId;
    label: string;
    icon: React.FC<{ className?: string }>;
    count?: number;
    alert?: boolean;
  }> = [
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: openTasks.length },
    {
      id: 'people',
      label: 'People',
      icon: Users,
      count: overduePeopleCount > 0 ? overduePeopleCount : areaPeople.length,
      alert: overduePeopleCount > 0,
    },
    { id: 'dates', label: 'Dates', icon: CalendarHeart, count: upcomingDatesCount },
    { id: 'plans', label: 'Plans', icon: Calendar, count: areaPlans.length },
  ];

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
            style={{ backgroundColor: `${area.color}18`, color: area.color }}
          >
            <AreaIcon name={area.icon} className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 truncate">
                {area.name}
              </h1>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
                <Lock className="w-3 h-3" />
                Private
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {openTasks.length} open task{openTasks.length === 1 ? '' : 's'}
              {' · '}
              {areaPeople.length} {areaPeople.length === 1 ? 'person' : 'people'}
              {overduePeopleCount > 0 ? ` (${overduePeopleCount} to reach out to)` : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenNewTaskModal}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          New task
        </button>
      </div>

      {statusMessage && (
        <div className="px-3.5 py-2 rounded-md border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-xs font-medium text-rose-800 dark:text-rose-300">
          {statusMessage}
        </div>
      )}

      {/* 4-Tab Bar */}
      <div className="border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 shrink-0 ${
                isActive
                  ? 'border-rose-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span
                  className={`tabular-nums text-[11px] ${
                    tab.alert
                      ? 'text-amber-600 dark:text-amber-400 font-semibold'
                      : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'tasks' && (
        <div className="space-y-4">
          <form onSubmit={handleQuickAddTask} className="flex items-center gap-2">
            <input
              type="text"
              placeholder={`Add a task to ${area.name}...`}
              value={quickTaskTitle}
              onChange={(e) => setQuickTaskTitle(e.target.value)}
              className="flex-1 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-rose-500/30"
            />
            <button
              type="submit"
              disabled={!quickTaskTitle.trim() || addingTask}
              className="px-3.5 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
            >
              Add
            </button>
          </form>

          {openTasks.length === 0 ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-8 bg-white dark:bg-slate-900 text-center text-xs text-slate-500 dark:text-slate-400">
              No open tasks in {area.name}.
            </div>
          ) : (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900">
              {openTasks.map((task) => (
                <TaskRowItem
                  key={task.id}
                  task={task}
                  allTasks={allTasks}
                  areasMap={areasMap}
                  activeAreas={activeAreas}
                  todayStr={todayStr}
                  showAreaLabel={false}
                  accentColor={area.color}
                  onToggleStatus={onToggleTask}
                  onSelectTask={onSelectTask}
                  onToggleStar={onToggleStarTask}
                />
              ))}
            </div>
          )}

          {doneTasks.length > 0 && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowCompleted((p) => !p)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {showCompleted ? (
                  <ChevronDown className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
                Completed ({doneTasks.length})
              </button>
              {showCompleted && (
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-900 opacity-75">
                  {doneTasks.slice(0, 30).map((task) => (
                    <TaskRowItem
                      key={task.id}
                      task={task}
                      allTasks={allTasks}
                      areasMap={areasMap}
                      activeAreas={activeAreas}
                      todayStr={todayStr}
                      showAreaLabel={false}
                      accentColor={area.color}
                      onToggleStatus={onToggleTask}
                      onSelectTask={onSelectTask}
                      onToggleStar={onToggleStarTask}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'people' && (
        <FamilyPeopleTab
          uid={uid}
          area={area}
          todayStr={todayStr}
          people={people}
          allTasks={allTasks}
          areasMap={areasMap}
          activeAreas={activeAreas}
          onToggleTask={onToggleTask}
          onSelectTask={onSelectTask}
          onToggleStarTask={onToggleStarTask}
          onStatusMessage={showToast}
        />
      )}

      {activeTab === 'dates' && (
        <FamilyDatesTab
          uid={uid}
          area={area}
          todayStr={todayStr}
          people={people}
          familyDates={familyDates}
          onStatusMessage={showToast}
        />
      )}

      {activeTab === 'plans' && (
        <FamilyPlansTab
          uid={uid}
          area={area}
          todayStr={todayStr}
          plans={familyPlans}
          people={people}
          allTasks={allTasks}
          events={events}
          areasMap={areasMap}
          calendarsMap={calendarsMap}
          onToggleTask={onToggleTask}
          onMakeTaskFromEvent={onMakeTaskFromEvent}
          onStatusMessage={showToast}
        />
      )}
    </div>
  );
};
