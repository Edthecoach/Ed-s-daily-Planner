import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Eraser,
  ListChecks,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Area } from '../types/planner';
import { generateSafeId } from '../services/plannerRepository';
import { HomeList, HomeListItem, STARTER_LIST_TEMPLATES } from './types';
import { parseMultilineListItems } from './homeFamilyStats';
import {
  createHomeList,
  deleteHomeList,
  updateHomeList,
} from './homeFamilyRepository';

interface HomeListsTabProps {
  uid: string;
  area: Area;
  lists: HomeList[];
  onStatusMessage: (msg: string) => void;
}

export const HomeListsTab: React.FC<HomeListsTabProps> = ({
  uid,
  area,
  lists,
  onStatusMessage,
}) => {
  const areaLists = useMemo(
    () => lists.filter((l) => l.areaId === area.id),
    [lists, area.id]
  );

  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [newListOpen, setNewListOpen] = useState(false);
  const [newListTitle, setNewListTitle] = useState('');
  const [newListRepeating, setNewListRepeating] = useState(false);
  const [creatingList, setCreatingList] = useState(false);

  // Sticky Add Item Bar state
  const [itemText, setItemText] = useState('');
  const [itemQty, setItemQty] = useState('');
  const [itemCategory, setItemCategory] = useState('');
  const [confirmDeleteListId, setConfirmDeleteListId] = useState<string | null>(null);

  useEffect(() => {
    if (areaLists.length === 0) {
      setSelectedListId(null);
      return;
    }
    if (!selectedListId || !areaLists.some((l) => l.id === selectedListId)) {
      setSelectedListId(areaLists[0].id);
    }
  }, [areaLists, selectedListId]);

  const activeList = useMemo(
    () => areaLists.find((l) => l.id === selectedListId) || null,
    [areaLists, selectedListId]
  );

  const handleCreateFromTemplate = async (templateKey: string) => {
    const spec = STARTER_LIST_TEMPLATES.find((t) => t.key === templateKey);
    if (!spec) return;
    const id = await createHomeList(uid, {
      areaId: area.id,
      title: spec.title,
      kind: spec.kind,
      isRepeating: spec.isRepeating,
      items: spec.items.map((i) => ({
        id: generateSafeId('li'),
        text: i.text,
        quantity: i.quantity || '',
        checked: false,
        category: i.category || '',
      })),
    });
    setSelectedListId(id);
    onStatusMessage(`Created "${spec.title}" list.`);
  };

  const handleCreateCustomList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListTitle.trim()) return;
    setCreatingList(true);
    try {
      const id = await createHomeList(uid, {
        areaId: area.id,
        title: newListTitle.trim(),
        kind: 'custom',
        isRepeating: newListRepeating,
        items: [],
      });
      setSelectedListId(id);
      setNewListTitle('');
      setNewListRepeating(false);
      setNewListOpen(false);
      onStatusMessage('List created.');
    } finally {
      setCreatingList(false);
    }
  };

  const handleAddSingleOrMultiItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeList || !itemText.trim()) return;

    const lines = parseMultilineListItems(itemText);
    if (lines.length === 0) return;

    const newItems: HomeListItem[] = lines.map((line) => ({
      id: generateSafeId('li'),
      text: line,
      quantity: lines.length === 1 ? itemQty.trim() : '',
      checked: false,
      category: itemCategory.trim(),
    }));

    await updateHomeList(activeList.id, {
      items: [...newItems, ...activeList.items],
    });
    setItemText('');
    setItemQty('');
    if (lines.length > 1) {
      onStatusMessage(`Added ${lines.length} items to ${activeList.title}.`);
    }
  };

  const handlePasteInAddInput = async (
    e: React.ClipboardEvent<HTMLInputElement>
  ) => {
    if (!activeList) return;
    const text = e.clipboardData.getData('text');
    if (!text || !text.includes('\n')) return;

    const lines = parseMultilineListItems(text);
    if (lines.length <= 1) return;

    e.preventDefault();
    const newItems: HomeListItem[] = lines.map((line) => ({
      id: generateSafeId('li'),
      text: line,
      quantity: '',
      checked: false,
      category: itemCategory.trim(),
    }));
    await updateHomeList(activeList.id, {
      items: [...newItems, ...activeList.items],
    });
    setItemText('');
    onStatusMessage(`Pasted ${lines.length} items into ${activeList.title}.`);
  };

  const handleToggleItem = async (itemId: string) => {
    if (!activeList) return;
    const next = activeList.items.map((i) =>
      i.id === itemId ? { ...i, checked: !i.checked } : i
    );
    await updateHomeList(activeList.id, { items: next });
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!activeList) return;
    await updateHomeList(activeList.id, {
      items: activeList.items.filter((i) => i.id !== itemId),
    });
  };

  const handleClearChecked = async () => {
    if (!activeList) return;
    const remaining = activeList.items.filter((i) => !i.checked);
    await updateHomeList(activeList.id, { items: remaining });
    onStatusMessage('Cleared checked items.');
  };

  const handleResetList = async () => {
    if (!activeList) return;
    await updateHomeList(activeList.id, {
      items: activeList.items.map((i) => ({ ...i, checked: false })),
    });
    onStatusMessage(`Reset "${activeList.title}" — all items unchecked.`);
  };

  const uncheckedItems = useMemo(
    () => (activeList ? activeList.items.filter((i) => !i.checked) : []),
    [activeList]
  );
  const checkedItems = useMemo(
    () => (activeList ? activeList.items.filter((i) => i.checked) : []),
    [activeList]
  );

  return (
    <div className="space-y-4">
      {/* List selector & template quick bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {areaLists.map((list) => {
            const openCount = list.items.filter((i) => !i.checked).length;
            const isActive = list.id === selectedListId;
            return (
              <button
                key={list.id}
                type="button"
                onClick={() => setSelectedListId(list.id)}
                className={`px-3 py-1.5 rounded-md text-xs font-medium shrink-0 border transition-colors flex items-center gap-1.5 ${
                  isActive
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span>{list.title}</span>
                <span
                  className={`tabular-nums ${
                    isActive ? 'opacity-75' : 'text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {openCount}
                </span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setNewListOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <Plus className="w-3.5 h-3.5" />
          New list
        </button>
      </div>

      {/* Inline New List & Templates Panel */}
      {(newListOpen || areaLists.length === 0) && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Start from a template
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STARTER_LIST_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.key}
                  type="button"
                  onClick={() => handleCreateFromTemplate(tpl.key)}
                  className="text-left p-2.5 rounded-md border border-slate-200 dark:border-slate-800 hover:border-teal-500 dark:hover:border-teal-500 transition-colors"
                >
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    {tpl.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {tpl.items.length} items{tpl.isRepeating ? ' · Repeating' : ''}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <form
            onSubmit={handleCreateCustomList}
            className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
          >
            <input
              type="text"
              placeholder="Or create a custom list (e.g. Costco run, Camping gear)..."
              value={newListTitle}
              onChange={(e) => setNewListTitle(e.target.value)}
              className="flex-1 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
            />
            <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 shrink-0">
              <input
                type="checkbox"
                checked={newListRepeating}
                onChange={(e) => setNewListRepeating(e.target.checked)}
                className="rounded border-slate-300 text-teal-600"
              />
              Repeating list
            </label>
            <button
              type="submit"
              disabled={creatingList || !newListTitle.trim()}
              className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-40"
            >
              Create
            </button>
          </form>
        </div>
      )}

      {/* Active List View */}
      {activeList && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
          {/* Header actions */}
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {activeList.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {uncheckedItems.length} left · {checkedItems.length} checked
                {activeList.isRepeating ? ' · Repeating list' : ''}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {checkedItems.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={handleResetList}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    title="Uncheck all items to reuse this list"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reset list
                  </button>
                  <button
                    type="button"
                    onClick={handleClearChecked}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    Clear checked
                  </button>
                </>
              )}

              {confirmDeleteListId === activeList.id ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteHomeList(activeList.id);
                      setConfirmDeleteListId(null);
                      onStatusMessage('List deleted.');
                    }}
                    className="px-2 py-1 rounded text-xs font-medium bg-rose-600 text-white"
                  >
                    Delete list
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteListId(null)}
                    className="p-1 text-slate-400"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteListId(activeList.id)}
                  className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                  title="Delete list"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Sticky Mobile-First Add Item Bar (supports multi-line paste!) */}
          <form
            onSubmit={handleAddSingleOrMultiItem}
            className="sticky top-0 z-10 bg-slate-50/95 dark:bg-slate-950/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800 p-3 space-y-2"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Add item (or paste a multi-line list)..."
                value={itemText}
                onChange={(e) => setItemText(e.target.value)}
                onPaste={handlePasteInAddInput}
                className="flex-1 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              />
              <button
                type="submit"
                disabled={!itemText.trim()}
                className="px-3.5 py-2 rounded-md text-xs font-semibold bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white shrink-0 transition-colors"
              >
                Add
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Qty (optional)"
                value={itemQty}
                onChange={(e) => setItemQty(e.target.value)}
                className="w-28 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
              />
              <input
                type="text"
                placeholder="Category (optional, e.g. Produce)"
                value={itemCategory}
                onChange={(e) => setItemCategory(e.target.value)}
                className="flex-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
              />
            </div>
          </form>

          {/* Items list */}
          {activeList.items.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-1.5">
              <ListChecks className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
              <p>This list is empty. Type an item above or paste several lines at once.</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {uncheckedItems.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                >
                  <button
                    type="button"
                    onClick={() => handleToggleItem(item.id)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    <span className="w-5 h-5 rounded border border-slate-300 dark:border-slate-600 shrink-0 flex items-center justify-center hover:border-teal-600" />
                    <div className="min-w-0 flex-1">
                      <span className="text-sm text-slate-900 dark:text-slate-100">
                        {item.text}
                      </span>
                      {(item.quantity || item.category) && (
                        <span className="ml-2 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                          {[item.quantity, item.category].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteItem(item.id)}
                    className="p-1 text-slate-300 dark:text-slate-600 hover:text-rose-500 transition-colors"
                    title="Remove item"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}

              {checkedItems.length > 0 && (
                <>
                  <div className="px-4 py-1.5 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Checked ({checkedItems.length})
                  </div>
                  {checkedItems.map((item) => (
                    <div
                      key={item.id}
                      className="px-4 py-2 flex items-center justify-between gap-3 opacity-65"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleItem(item.id)}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left"
                      >
                        <span className="w-5 h-5 rounded bg-teal-600 border border-teal-600 text-white shrink-0 flex items-center justify-center">
                          <Check className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="text-sm line-through text-slate-500 dark:text-slate-400">
                            {item.text}
                          </span>
                          {(item.quantity || item.category) && (
                            <span className="ml-2 text-xs text-slate-400 tabular-nums">
                              {[item.quantity, item.category].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1 text-slate-300 dark:text-slate-600 hover:text-rose-500"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
