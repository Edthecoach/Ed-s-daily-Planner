import React, { useState } from 'react';
import { X, Sparkles } from 'lucide-react';
import {
  CreateProjectInput,
  LEARNING_TYPE_LABELS,
  LearningCompletionMode,
  LearningProjectType,
  PROJECT_COLOR_OPTIONS,
  PROJECT_STATUS_LABELS,
  PROJECT_STATUS_ORDER,
  PROJECT_TEMPLATES,
  Project,
  ProjectMode,
  ProjectStatus,
  ProjectTemplateSpec,
  UpdateProjectInput,
  WRITING_TYPE_LABELS,
  WritingProjectType,
} from './types';
import { toLocalDateString } from '../utils/recurrence';

interface ProjectFormModalProps {
  areaId: string;
  mode: ProjectMode;
  editingProject?: Project | null;
  initialTitle?: string;
  initialDescription?: string;
  onClose: () => void;
  onCreate: (
    input: CreateProjectInput,
    template?: ProjectTemplateSpec | null
  ) => Promise<void>;
  onUpdate?: (projectId: string, updates: UpdateProjectInput) => Promise<void>;
}

export const ProjectFormModal: React.FC<ProjectFormModalProps> = ({
  areaId,
  mode,
  editingProject,
  initialTitle = '',
  initialDescription = '',
  onClose,
  onCreate,
  onUpdate,
}) => {
  const isEditing = Boolean(editingProject);
  const effectiveMode: ProjectMode = editingProject?.kind ?? mode;
  const availableTemplates = PROJECT_TEMPLATES.filter(
    (t) => t.kind === effectiveMode
  );

  const [title, setTitle] = useState(editingProject?.title ?? initialTitle);
  const [description, setDescription] = useState(
    editingProject?.description ?? initialDescription
  );
  const [status, setStatus] = useState<ProjectStatus>(
    editingProject?.status ?? 'active'
  );
  const [startDate, setStartDate] = useState(
    editingProject?.startDate ?? toLocalDateString(new Date())
  );
  const [targetDate, setTargetDate] = useState(editingProject?.targetDate ?? '');
  const [color, setColor] = useState(
    editingProject?.color ??
      (effectiveMode === 'learning' ? '#0284c7' : '#7c3aed')
  );
  const [pinned, setPinned] = useState(editingProject?.pinned ?? false);
  const [nextAction, setNextAction] = useState(editingProject?.nextAction ?? '');

  // Writing fields
  const [writingType, setWritingType] = useState<WritingProjectType>(
    editingProject?.writingType ?? 'article'
  );
  const [targetWordCount, setTargetWordCount] = useState(
    String(editingProject?.targetWordCount ?? (effectiveMode === 'writing' ? 2000 : 0))
  );
  const [currentWordCount, setCurrentWordCount] = useState(
    String(editingProject?.currentWordCount ?? 0)
  );
  const [dailyWordGoal, setDailyWordGoal] = useState(
    editingProject?.dailyWordGoal ? String(editingProject.dailyWordGoal) : ''
  );

  // Learning fields
  const [learningType, setLearningType] = useState<LearningProjectType>(
    editingProject?.learningType ?? 'course'
  );
  const [sourceUrl, setSourceUrl] = useState(editingProject?.sourceUrl ?? '');
  const [completionMode, setCompletionMode] = useState<LearningCompletionMode>(
    editingProject?.completionMode ?? 'auto'
  );
  const [manualCompletionPercent, setManualCompletionPercent] = useState(
    String(editingProject?.manualCompletionPercent ?? 0)
  );

  // Optional template on creation
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = availableTemplates.find((t) => t.id === templateId);
    if (!tpl) return;
    if (tpl.writingType) setWritingType(tpl.writingType);
    if (tpl.learningType) setLearningType(tpl.learningType);
    if (tpl.defaultTargetWordCount && (!targetWordCount || targetWordCount === '2000')) {
      setTargetWordCount(String(tpl.defaultTargetWordCount));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);

    try {
      const parsedDailyGoal =
        dailyWordGoal.trim() !== '' && Number(dailyWordGoal) >= 10
          ? Math.floor(Number(dailyWordGoal))
          : null;

      if (isEditing && editingProject && onUpdate) {
        await onUpdate(editingProject.id, {
          title: title.trim(),
          description: description.trim(),
          status,
          startDate: startDate || null,
          targetDate: targetDate || null,
          color,
          pinned,
          nextAction: nextAction.trim(),
          writingType,
          targetWordCount: Math.max(0, Math.floor(Number(targetWordCount) || 0)),
          currentWordCount: Math.max(0, Math.floor(Number(currentWordCount) || 0)),
          dailyWordGoal: parsedDailyGoal,
          learningType,
          sourceUrl: sourceUrl.trim(),
          completionMode,
          manualCompletionPercent: Math.min(
            100,
            Math.max(0, Math.round(Number(manualCompletionPercent) || 0))
          ),
        });
      } else {
        const tpl =
          availableTemplates.find((t) => t.id === selectedTemplateId) ?? null;
        await onCreate(
          {
            areaId,
            kind: effectiveMode,
            title: title.trim(),
            description: description.trim(),
            status,
            startDate: startDate || null,
            targetDate: targetDate || null,
            color,
            pinned,
            nextAction: nextAction.trim(),
            writingType,
            targetWordCount: Math.max(0, Math.floor(Number(targetWordCount) || 0)),
            currentWordCount: Math.max(0, Math.floor(Number(currentWordCount) || 0)),
            dailyWordGoal: parsedDailyGoal,
            learningType,
            sourceUrl: sourceUrl.trim(),
            completionMode,
            manualCompletionPercent: Math.min(
              100,
              Math.max(0, Math.round(Number(manualCompletionPercent) || 0))
            ),
          },
          tpl
        );
      }
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {isEditing
              ? 'Edit Project'
              : effectiveMode === 'writing'
              ? 'New Writing Project'
              : 'New Learning Project'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {/* Starter template selector (create only) */}
          {!isEditing && availableTemplates.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                Optional starter template (creates milestones & starter tasks)
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedTemplateId('')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                    selectedTemplateId === ''
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900 dark:border-white'
                      : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                  }`}
                >
                  Blank project
                </button>
                {availableTemplates.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleTemplateSelect(tpl.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      selectedTemplateId === tpl.id
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {tpl.label}
                  </button>
                ))}
              </div>
              {selectedTemplateId && (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                  {availableTemplates.find((t) => t.id === selectedTemplateId)?.description}
                </p>
              )}
            </div>
          )}

          {/* Title & Description */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Title
            </label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                effectiveMode === 'writing'
                  ? 'e.g., Designing Quiet Habits'
                  : 'e.g., TypeScript Performance Deep Dive'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Description
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview, theme, or learning objective..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 resize-none"
            />
          </div>

          {/* Status & Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              >
                {PROJECT_STATUS_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {PROJECT_STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>

            {effectiveMode === 'writing' ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Writing Type
                </label>
                <select
                  value={writingType}
                  onChange={(e) =>
                    setWritingType(e.target.value as WritingProjectType)
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                >
                  {(
                    Object.keys(WRITING_TYPE_LABELS) as WritingProjectType[]
                  ).map((wt) => (
                    <option key={wt} value={wt}>
                      {WRITING_TYPE_LABELS[wt]}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Learning Type
                </label>
                <select
                  value={learningType}
                  onChange={(e) =>
                    setLearningType(e.target.value as LearningProjectType)
                  }
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100"
                >
                  {(
                    Object.keys(LEARNING_TYPE_LABELS) as LearningProjectType[]
                  ).map((lt) => (
                    <option key={lt} value={lt}>
                      {LEARNING_TYPE_LABELS[lt]}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Dates */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Start Date
              </label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Target Date
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Mode-specific fields */}
          {effectiveMode === 'writing' ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Target Words
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  value={targetWordCount}
                  onChange={(e) => setTargetWordCount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Current Words
                </label>
                <input
                  type="number"
                  min={0}
                  max={10000000}
                  disabled={
                    Boolean(
                      editingProject &&
                        editingProject.writingType === 'book' &&
                        editingProject.chapters.length > 0
                    )
                  }
                  value={currentWordCount}
                  onChange={(e) => setCurrentWordCount(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Daily Word Goal (opt.)
                </label>
                <input
                  type="number"
                  min={10}
                  max={50000}
                  placeholder="Use default"
                  value={dailyWordGoal}
                  onChange={(e) => setDailyWordGoal(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Source or Link
                </label>
                <input
                  type="text"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://... or book author / platform"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Progress Calculation
                  </label>
                  <select
                    value={completionMode}
                    onChange={(e) =>
                      setCompletionMode(e.target.value as LearningCompletionMode)
                    }
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                  >
                    <option value="auto">Calculated from milestones</option>
                    <option value="manual">Set manually (%)</option>
                  </select>
                </div>
                {completionMode === 'manual' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Completion % ({manualCompletionPercent}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={manualCompletionPercent}
                      onChange={(e) => setManualCompletionPercent(e.target.value)}
                      className="w-full mt-2 accent-sky-600"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Next Action */}
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Next Action (single next step shown on card & Today view)
            </label>
            <input
              type="text"
              value={nextAction}
              onChange={(e) => setNextAction(e.target.value)}
              placeholder="e.g., Draft opening 300 words of Chapter 1"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {/* Color & Pin */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5">
              {PROJECT_COLOR_OPTIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded-full transition-transform ${
                    color === c
                      ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-105'
                      : 'hover:scale-105'
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Select color ${c}`}
                />
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={pinned}
                onChange={(e) => setPinned(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Pin to top
            </label>
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              {saving
                ? 'Saving...'
                : isEditing
                ? 'Save Changes'
                : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
