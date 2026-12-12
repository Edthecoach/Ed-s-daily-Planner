import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  ListChecks,
  Plus,
  Wrench,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { Project } from '../projects/types';
import { NotificationPreferences, ReminderRecord } from '../types/reminders';
import { AreaIcon } from '../components/AreaIcon';
import { TaskRowItem } from '../components/TaskRowItem';
import { createTask } from '../services/plannerRepository';
import { HomeList, MaintenanceItem, Vehicle } from './types';
import { evaluateMaintenanceStatus } from './homeFamilyStats';
import { HomeMaintenanceTab } from './HomeMaintenanceTab';
import { HomeListsTab } from './HomeListsTab';
import { HomeProjectsTab } from './HomeProjectsTab';

type HomeTabId = 'tasks' | 'maintenance' | 'lists' | 'projects';

interface HomeModuleHomeProps {
  uid: string;
  area: Area;
  todayStr: string;
  allTasks: Task[];
  areasMap: Map<string, Area>;
  activeAreas: Area[];
  projects: Project[];
  maintenanceItems: MaintenanceItem[];
  vehicles: Vehicle[];
  homeLists: HomeList[];
  reminders: ReminderRecord[];
  notificationPrefs: NotificationPreferences;
  onToggleTask: (task: Task) => void;
  onSelectTask: (task: Task) => void;
  onToggleStarTask: (task: Task) => void;
  onOpenNewTaskModal: () => void;
}

export const HomeModuleHome: React.FC<HomeModuleHomeProps> = ({
  uid,
  area,
  todayStr,
  allTasks,
  areasMap,
  activeAreas,
  projects,
  maintenanceItems,
  vehicles,
  homeLists,
  reminders,
  notificationPrefs,
  onToggleTask,
  onSelectTask,
  onToggleStarTask,
  onOpenNewTaskModal,
}) => {
  const [activeTab, setActiveTab] = useState<HomeTabId>('tasks');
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

  const areaMaintenance = useMemo(
    () => maintenanceItems.filter((m) => m.areaId === area.id && !m.archived),
    [maintenanceItems, area.id]
  );

  const areaVehicles = useMemo(
    () => vehicles.filter((v) => v.areaId === area.id),
    [vehicles, area.id]
  );

  const overdueMaintenanceCount = useMemo(() => {
    const vMap = new Map(areaVehicles.map((v) => [v.id, v.mileage]));
    return areaMaintenance.filter(
      (item) => evaluateMaintenanceStatus(item, todayStr, vMap).group === 'overdue'
    ).length;
  }, [areaMaintenance, areaVehicles, todayStr]);

  const areaLists = useMemo(
    () => homeLists.filter((l) => l.areaId === area.id),
    [homeLists, area.id]
  );

  const areaProjects = useMemo(
    () => projects.filter((p) => p.areaId === area.id && !p.archived),
    [projects, area.id]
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
    id: HomeTabId;
    label: string;
    icon: React.FC<{ className?: string }>;
    count?: number;
    alert?: boolean;
  }> = [
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: openTasks.length },
    {
      id: 'maintenance',
      label: 'Maintenance',
      icon: Wrench,
      count: overdueMaintenanceCount > 0 ? overdueMaintenanceCount : areaMaintenance.length,
      alert: overdueMaintenanceCount > 0,
    },
    { id: 'lists', label: 'Lists', icon: ListChecks, count: areaLists.length },
    { id: 'projects', label: 'Projects', icon: FolderKanban, count: areaProjects.length },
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
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 truncate">
              {area.name}
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {openTasks.length} open task{openTasks.length === 1 ? '' : 's'}
              {' · '}
              {areaMaintenance.length} maintenance item{areaMaintenance.length === 1 ? '' : 's'}
              {overdueMaintenanceCount > 0
                ? ` (${overdueMaintenanceCount} overdue)`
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

      {/* Inline feedback banner */}
      {statusMessage && (
        <div className="px-3.5 py-2 rounded-md border border-teal-200 dark:border-teal-800/60 bg-teal-50/70 dark:bg-teal-950/30 text-xs font-medium text-teal-800 dark:text-teal-300">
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
                  ? 'border-teal-600 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span
                  className={`tabular-nums text-[11px] ${
                    tab.alert
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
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
              className="flex-1 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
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

      {activeTab === 'maintenance' && (
        <HomeMaintenanceTab
          uid={uid}
          area={area}
          todayStr={todayStr}
          items={maintenanceItems}
          vehicles={vehicles}
          allTasks={allTasks}
          reminders={reminders}
          notificationPrefs={notificationPrefs}
          onStatusMessage={showToast}
        />
      )}

      {activeTab === 'lists' && (
        <HomeListsTab
          uid={uid}
          area={area}
          lists={homeLists}
          onStatusMessage={showToast}
        />
      )}

      {activeTab === 'projects' && (
        <HomeProjectsTab
          uid={uid}
          area={area}
          todayStr={todayStr}
          projects={projects}
          allTasks={allTasks}
          areasMap={areasMap}
          activeAreas={activeAreas}
          onToggleTask={onToggleTask}
          onSelectTask={onSelectTask}
          onToggleStarTask={onToggleStarTask}
          onStatusMessage={showToast}
        />
      )}
    </div>
  );
};
