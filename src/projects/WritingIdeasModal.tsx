import React, { useState } from 'react';
import {
  X,
  Lightbulb,
  Quote,
  FileText,
  FolderPlus,
  CheckSquare,
  Trash2,
  Plus,
} from 'lucide-react';
import { Project, WritingIdea, WritingIdeaKind } from './types';

interface WritingIdeasModalProps {
  areaId: string;
  projects: Project[];
  ideas: WritingIdea[];
  initialFilterProjectId?: string | null; // null = global inbox, 'all' = all, or projectId
  onClose: () => void;
  onCreateIdea: (input: {
    areaId: string;
    projectId: string | null;
    title: string;
    content: string;
    kind: WritingIdeaKind;
  }) => Promise<void>;
  onDeleteIdea: (ideaId: string) => Promise<void>;
  onTurnIntoProject: (idea: WritingIdea) => void;
  onTurnIntoTask: (idea: WritingIdea) => Promise<void>;
}

export const WritingIdeasModal: React.FC<WritingIdeasModalProps> = ({
  areaId,
  projects,
  ideas,
  initialFilterProjectId = null,
  onClose,
  onCreateIdea,
  onDeleteIdea,
  onTurnIntoProject,
  onTurnIntoTask,
}) => {
  const writingProjects = projects.filter(
    (p) => !p.archived && p.areaId === areaId && p.kind === 'writing'
  );
  const projectMap = new Map(projects.map((p) => [p.id, p]));

  const [filterScope, setFilterScope] = useState<string>(
    initialFilterProjectId === null ? 'inbox' : initialFilterProjectId
  );
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [kind, setKind] = useState<WritingIdeaKind>('idea');
  const [targetProjectId, setTargetProjectId] = useState<string>(
    initialFilterProjectId && initialFilterProjectId !== 'all'
      ? initialFilterProjectId
      : ''
  );
  const [saving, setSaving] = useState(false);

  const areaIdeas = ideas.filter((i) => !i.archived && i.areaId === areaId);
  const filteredIdeas = areaIdeas.filter((i) => {
    if (filterScope === 'all') return true;
    if (filterScope === 'inbox') return i.projectId === null;
    return i.projectId === filterScope;
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
      await onCreateIdea({
        areaId,
        projectId: targetProjectId || null,
        title: title.trim(),
        content: content.trim(),
        kind,
      });
      setTitle('');
      setContent('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Lightbulb className="w-4 h-4 text-amber-500" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Writing Ideas Inbox
            </h2>
            <span className="text-xs text-slate-400 tabular-nums">
              · {areaIdeas.length} saved
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close writing ideas"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick capture form */}
        <form
          onSubmit={handleAdd}
          className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 space-y-2.5"
        >
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Capture a headline, quote, or quick note..."
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100"
            />
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as WritingIdeaKind)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-700 dark:text-slate-200"
            >
              <option value="idea">Idea</option>
              <option value="quote">Quote</option>
              <option value="note">Note</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Optional details, source, or excerpt..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 resize-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select
              value={targetProjectId}
              onChange={(e) => setTargetProjectId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300"
            >
              <option value="">Save to global Writing ideas inbox</option>
              {writingProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  Attach to: {p.title}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!title.trim() || saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              Save Idea
            </button>
          </div>
        </form>

        {/* Filter bar */}
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto text-xs">
          <button
            type="button"
            onClick={() => setFilterScope('inbox')}
            className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-colors ${
              filterScope === 'inbox'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Global Inbox ({areaIdeas.filter((i) => i.projectId === null).length})
          </button>
          <button
            type="button"
            onClick={() => setFilterScope('all')}
            className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-colors ${
              filterScope === 'all'
                ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            All ({areaIdeas.length})
          </button>
          {writingProjects.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setFilterScope(p.id)}
              className={`px-2.5 py-1 rounded-lg font-medium whitespace-nowrap transition-colors ${
                filterScope === p.id
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {p.title}
            </button>
          ))}
        </div>

        {/* Ideas list */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {filteredIdeas.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No writing ideas here yet. Capture a thought or quote above.
            </div>
          ) : (
            filteredIdeas.map((idea) => {
              const linkedProj = idea.projectId
                ? projectMap.get(idea.projectId)
                : null;
              return (
                <div
                  key={idea.id}
                  className="p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-0.5">
                        {idea.kind === 'quote' ? (
                          <Quote className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                        ) : idea.kind === 'note' ? (
                          <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        ) : (
                          <Lightbulb className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                        <span className="capitalize font-medium">{idea.kind}</span>
                        {linkedProj && (
                          <>
                            <span>·</span>
                            <span className="truncate">{linkedProj.title}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {idea.title}
                      </p>
                      {idea.content && (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 whitespace-pre-wrap">
                          {idea.content}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onDeleteIdea(idea.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="Delete idea"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onTurnIntoProject(idea)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                    >
                      <FolderPlus className="w-3.5 h-3.5" />
                      Turn into project
                    </button>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <button
                      type="button"
                      onClick={() => onTurnIntoTask(idea)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:underline"
                    >
                      <CheckSquare className="w-3.5 h-3.5" />
                      Turn into task
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
