import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  Heart,
  Plus,
} from 'lucide-react';
import { Area, Task, UserSettings } from '../types/planner';
import { CalendarEvent, CalendarMapping } from '../types/calendar';
import { Person } from '../homeFamily/types';
import { AreaIcon } from '../components/AreaIcon';
import { TaskRowItem } from '../components/TaskRowItem';
import { createTask } from '../services/plannerRepository';
import {
  ChurchMeeting,
  ChurchRecurringEvent,
  ChurchSeries,
  DevotionLog,
  DevotionReadingPlan,
  PrayerRequest,
  Preparation,
  ServiceRole,
} from './types';
import {
  calculateDevotionStreak,
  getUpcomingServingSchedule,
} from './churchStats';
import { ChurchPrepTab } from './ChurchPrepTab';
import { ChurchPrayerTab } from './ChurchPrayerTab';
import { ChurchServingTab } from './ChurchServingTab';
import { ChurchDevotionsTab } from './ChurchDevotionsTab';

export type ChurchTabId = 'tasks' | 'prep' | 'prayer' | 'serving' | 'devotions';

interface ChurchModuleHomeProps {
  uid: string;
  area: Area;
  tasks: Task[];
  allTasks: Task[];
  areasMap: Map<string, Area>;
  activeAreas: Area[];
  events: CalendarEvent[];
  calendarsMap: Map<string, CalendarMapping>;
  people: Person[];
  preparations: Preparation[];
  churchSeries: ChurchSeries[];
  prayerRequests: PrayerRequest[];
  serviceRoles: ServiceRole[];
  churchRecurringEvents: ChurchRecurringEvent[];
  churchMeetings: ChurchMeeting[];
  devotionLogs: DevotionLog[];
  devotionPlans: DevotionReadingPlan[];
  settings: UserSettings;
  todayStr: string;
  initialTab?: ChurchTabId;
  prayerUnlocked: boolean;
  onUnlockPrayer: () => void;
  onLockPrayer: () => void;
  onToggleTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onToggleStarTask: (task: Task) => void;
  onOpenNewTaskModal: () => void;
  onMakeTaskFromEvent: (event: CalendarEvent) => Promise<void>;
  onOpenSettings: () => void;
}

export const ChurchModuleHome: React.FC<ChurchModuleHomeProps> = ({
  uid,
  area,
  tasks,
  allTasks,
  areasMap,
  activeAreas,
  events,
  calendarsMap,
  people,
  preparations,
  churchSeries,
  prayerRequests,
  serviceRoles,
  churchRecurringEvents,
  churchMeetings,
  devotionLogs,
  devotionPlans,
  settings,
  todayStr,
  initialTab,
  prayerUnlocked,
  onUnlockPrayer,
  onLockPrayer,
  onToggleTask,
  onSelectTask,
  onToggleStarTask,
  onOpenNewTaskModal,
  onMakeTaskFromEvent,
  onOpenSettings,
}) => {
  const [activeTab, setActiveTab] = useState<ChurchTabId>(initialTab || 'tasks');
  const [quickTaskTitle, setQuickTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const topLevelAreaTasks = useMemo(
    () => tasks.filter((t) => !t.parentId),
    [tasks]
  );

  const openTasks = useMemo(
    () =>
      topLevelAreaTasks
        .filter((t) => t.status === 'open')
        .sort((a, b) => {
          if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
          if (a.dueDate) return -1;
          if (b.dueDate) return 1;
          return a.position - b.position;
        }),
    [topLevelAreaTasks]
  );

  const doneTasks = useMemo(
    () =>
      topLevelAreaTasks
        .filter((t) => t.status === 'done')
        .sort(
          (a, b) =>
            (b.completedAt?.getTime() || 0) - (a.completedAt?.getTime() || 0)
        ),
    [topLevelAreaTasks]
  );

  const activePrepsCount = useMemo(
    () =>
      preparations.filter(
        (p) => p.areaId === area.id && !p.archived && p.status !== 'delivered'
      ).length,
    [preparations, area.id]
  );

  const activePrayersCount = useMemo(
    () =>
      prayerRequests.filter((r) => r.areaId === area.id && r.status === 'active')
        .length,
    [prayerRequests, area.id]
  );

  const upcomingServingCount = useMemo(
    () =>
      getUpcomingServingSchedule(
        serviceRoles.filter((r) => r.areaId === area.id && !r.archived),
        todayStr,
        56
      ).length,
    [serviceRoles, area.id, todayStr]
  );

  const devotionStreak = useMemo(
    () =>
      calculateDevotionStreak(
        devotionLogs.filter((l) => l.areaId === area.id),
        todayStr,
        settings.churchDevotionGraceDays
      ),
    [devotionLogs, area.id, todayStr, settings.churchDevotionGraceDays]
  );

  const handleQuickAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTaskTitle.trim();
    if (!title || addingTask) return;
    setAddingTask(true);
    try {
      await createTask(uid, { title, areaId: area.id });
      setQuickTaskTitle('');
    } finally {
      setAddingTask(false);
    }
  };

  const tabs: Array<{
    id: ChurchTabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: openTasks.length },
    { id: 'prep', label: 'Prep', icon: FileText, count: activePrepsCount },
    { id: 'prayer', label: 'Prayer', icon: Heart, count: activePrayersCount },
    { id: 'serving', label: 'Serving', icon: Calendar, count: upcomingServingCount },
    {
      id: 'devotions',
      label: 'Devotions',
      icon: BookOpen,
      count: devotionStreak.currentStreak > 0 ? devotionStreak.currentStreak : undefined,
    },
  ];

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-5">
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
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 truncate">
              {area.name}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {openTasks.length} open task{openTasks.length === 1 ? '' : 's'}
              {' · '}
              {activePrepsCount} in prep
              {' · '}
              {activePrayersCount} active prayer{activePrayersCount === 1 ? '' : 's'}
              {devotionStreak.currentStreak > 0
                ? ` · ${devotionStreak.currentStreak}-day devotion streak`
                : ''}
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

      {/* 5-Tab Bar */}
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
                  ? 'border-indigo-600 dark:border-indigo-400 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span className="tabular-nums text-[11px] text-slate-400 dark:text-slate-500">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Tasks */}
      {activeTab === 'tasks' && (
        <div className="space-y-4">
          <form onSubmit={handleQuickAddTask} className="flex items-center gap-2">
            <input
              type="text"
              placeholder={`Add a task to ${area.name}...`}
              value={quickTaskTitle}
              onChange={(e) => setQuickTaskTitle(e.target.value)}
              className="flex-1 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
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

      {/* Tab 2: Prep */}
      {activeTab === 'prep' && (
        <ChurchPrepTab
          uid={uid}
          area={area}
          preparations={preparations}
          seriesList={churchSeries}
          allTasks={allTasks}
          settings={settings}
          todayYmd={todayStr}
          onToggleTask={onToggleTask}
        />
      )}

      {/* Tab 3: Prayer */}
      {activeTab === 'prayer' && (
        <ChurchPrayerTab
          uid={uid}
          area={area}
          requests={prayerRequests}
          people={people}
          settings={settings}
          todayYmd={todayStr}
          prayerUnlocked={prayerUnlocked}
          onUnlockPrayer={onUnlockPrayer}
          onLockPrayer={onLockPrayer}
          onOpenSettings={onOpenSettings}
        />
      )}

      {/* Tab 4: Serving */}
      {activeTab === 'serving' && (
        <ChurchServingTab
          uid={uid}
          area={area}
          serviceRoles={serviceRoles}
          recurringEvents={churchRecurringEvents}
          meetings={churchMeetings}
          allTasks={allTasks}
          events={events}
          areasMap={areasMap}
          calendarsMap={calendarsMap}
          todayYmd={todayStr}
          onToggleTask={onToggleTask}
          onSelectTask={onSelectTask}
          onMakeTaskFromEvent={onMakeTaskFromEvent}
        />
      )}

      {/* Tab 5: Devotions */}
      {activeTab === 'devotions' && (
        <ChurchDevotionsTab
          uid={uid}
          area={area}
          devotionLogs={devotionLogs}
          devotionPlans={devotionPlans}
          settings={settings}
          todayYmd={todayStr}
          onOpenSettings={onOpenSettings}
        />
      )}
    </div>
  );
};
