import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Car,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  DollarSign,
  Edit2,
  Gauge,
  History,
  Plus,
  Sparkles,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { Area, Task } from '../types/planner';
import { NotificationPreferences, ReminderRecord } from '../types/reminders';
import { formatReadableDate } from '../utils/plannerUtils';
import {
  MAINTENANCE_CATEGORY_META,
  MaintenanceCategory,
  MaintenanceIntervalUnit,
  MaintenanceItem,
  STARTER_MAINTENANCE_ITEMS,
  StarterMaintenanceSpec,
  Vehicle,
} from './types';
import {
  addDaysYMD,
  computeItemAnnualCosts,
  computeMaintenanceAnnualCosts,
  evaluateMaintenanceStatus,
  formatIntervalLabel,
  getNextSeasonalDate,
} from './homeFamilyStats';
import {
  completeMaintenanceItem,
  createMaintenanceItem,
  createVehicle,
  deleteMaintenanceItem,
  deleteVehicle,
  ensureDueMaintenanceTask,
  seedStarterMaintenanceItems,
  updateMaintenanceItem,
  updateVehicle,
} from './homeFamilyRepository';

interface HomeMaintenanceTabProps {
  uid: string;
  area: Area;
  todayStr: string;
  items: MaintenanceItem[];
  vehicles: Vehicle[];
  allTasks: Task[];
  reminders: ReminderRecord[];
  notificationPrefs: NotificationPreferences;
  onStatusMessage: (msg: string) => void;
}

const CURRENCY_FMT = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 2,
});

export const HomeMaintenanceTab: React.FC<HomeMaintenanceTabProps> = ({
  uid,
  area,
  todayStr,
  items,
  vehicles,
  allTasks,
  reminders,
  notificationPrefs,
  onStatusMessage,
}) => {
  const [subView, setSubView] = useState<'schedule' | 'vehicles'>('schedule');
  const [categoryFilter, setCategoryFilter] = useState<MaintenanceCategory | 'all'>('all');
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Record<string, boolean>>({});

  // Add / Edit Maintenance Item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MaintenanceItem | null>(null);
  const [fTitle, setFTitle] = useState('');
  const [fCategory, setFCategory] = useState<MaintenanceCategory>('hvac');
  const [fIntervalValue, setFIntervalValue] = useState('3');
  const [fIntervalUnit, setFIntervalUnit] = useState<MaintenanceIntervalUnit>('months');
  const [fLastDone, setFLastDone] = useState('');
  const [fNextDue, setFNextDue] = useState('');
  const [fCost, setFCost] = useState('');
  const [fVendor, setFVendor] = useState('');
  const [fNotes, setFNotes] = useState('');
  const [fVehicleId, setFVehicleId] = useState('');
  const [fMileageInterval, setFMileageInterval] = useState('');
  const [fNextDueMileage, setFNextDueMileage] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  // Mark Done modal
  const [markDoneItem, setMarkDoneItem] = useState<MaintenanceItem | null>(null);
  const [doneDate, setDoneDate] = useState(todayStr);
  const [doneCost, setDoneCost] = useState('');
  const [doneMileage, setDoneMileage] = useState('');
  const [doneNotes, setDoneNotes] = useState('');
  const [markingDone, setMarkingDone] = useState(false);

  // Starter Set modal
  const [starterOpen, setStarterOpen] = useState(false);
  const [starterDrafts, setStarterDrafts] = useState<
    Array<StarterMaintenanceSpec & { selected: boolean; nextDue: string }>
  >([]);
  const [seedingStarter, setSeedingStarter] = useState(false);

  // Vehicle Add / Edit modal & inline odometer update
  const [vehicleModalOpen, setVehicleModalOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vName, setVName] = useState('');
  const [vYear, setVYear] = useState('');
  const [vMileage, setVMileage] = useState('');
  const [vNotes, setVNotes] = useState('');
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [mileageDrafts, setMileageDrafts] = useState<Record<string, string>>({});
  const [mileageAlerts, setMileageAlerts] = useState<string[]>([]);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(null);
  const [confirmDeleteVehicleId, setConfirmDeleteVehicleId] = useState<string | null>(null);

  const areaItems = useMemo(
    () => items.filter((i) => i.areaId === area.id && !i.archived),
    [items, area.id]
  );

  const areaVehicles = useMemo(
    () => vehicles.filter((v) => v.areaId === area.id),
    [vehicles, area.id]
  );

  const vehiclesById = useMemo(
    () => new Map(areaVehicles.map((v) => [v.id, v])),
    [areaVehicles]
  );

  const vehicleMileageMap = useMemo(
    () => new Map(areaVehicles.map((v) => [v.id, v.mileage])),
    [areaVehicles]
  );

  const filteredItems = useMemo(
    () =>
      categoryFilter === 'all'
        ? areaItems
        : areaItems.filter((i) => i.category === categoryFilter),
    [areaItems, categoryFilter]
  );

  const grouped = useMemo(() => {
    const overdue: Array<{ item: MaintenanceItem; evalRes: ReturnType<typeof evaluateMaintenanceStatus> }> = [];
    const dueSoon: Array<{ item: MaintenanceItem; evalRes: ReturnType<typeof evaluateMaintenanceStatus> }> = [];
    const later: Array<{ item: MaintenanceItem; evalRes: ReturnType<typeof evaluateMaintenanceStatus> }> = [];

    for (const item of filteredItems) {
      const evalRes = evaluateMaintenanceStatus(item, todayStr, vehicleMileageMap);
      if (evalRes.group === 'overdue') overdue.push({ item, evalRes });
      else if (evalRes.group === 'due_soon') dueSoon.push({ item, evalRes });
      else later.push({ item, evalRes });
    }
    return { overdue, dueSoon, later };
  }, [filteredItems, todayStr, vehicleMileageMap]);

  const annualCosts = useMemo(
    () => computeMaintenanceAnnualCosts(areaItems),
    [areaItems]
  );
  const currentYear = Number(todayStr.slice(0, 4));
  const currentYearCost =
    annualCosts.find((c) => c.year === currentYear)?.total ?? 0;

  const openStarterModal = () => {
    const existingLower = new Set(areaItems.map((i) => i.title.trim().toLowerCase()));
    setStarterDrafts(
      STARTER_MAINTENANCE_ITEMS.map((spec) => ({
        ...spec,
        selected: !existingLower.has(spec.title.trim().toLowerCase()),
        nextDue: spec.seasonalMonthDay
          ? getNextSeasonalDate(spec.seasonalMonthDay, todayStr)
          : addDaysYMD(todayStr, 14),
      }))
    );
    setStarterOpen(true);
  };

  const handleAcceptStarter = async () => {
    const chosen = starterDrafts.filter((d) => d.selected && d.title.trim());
    if (chosen.length === 0) {
      setStarterOpen(false);
      return;
    }
    setSeedingStarter(true);
    try {
      await seedStarterMaintenanceItems(
        uid,
        area.id,
        chosen,
        todayStr,
        areaVehicles[0]?.id ?? null
      );
      setStarterOpen(false);
      onStatusMessage(`Added ${chosen.length} maintenance items.`);
    } finally {
      setSeedingStarter(false);
    }
  };

  const openNewItemModal = () => {
    setEditingItem(null);
    setFTitle('');
    setFCategory('hvac');
    setFIntervalValue('3');
    setFIntervalUnit('months');
    setFLastDone('');
    setFNextDue(addDaysYMD(todayStr, 30));
    setFCost('');
    setFVendor('');
    setFNotes('');
    setFVehicleId('');
    setFMileageInterval('');
    setFNextDueMileage('');
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: MaintenanceItem) => {
    setEditingItem(item);
    setFTitle(item.title);
    setFCategory(item.category);
    setFIntervalValue(String(item.intervalValue));
    setFIntervalUnit(item.intervalUnit);
    setFLastDone(item.lastDone || '');
    setFNextDue(item.nextDue || '');
    setFCost(item.cost !== null ? String(item.cost) : '');
    setFVendor(item.vendor);
    setFNotes(item.notes);
    setFVehicleId(item.vehicleId || '');
    setFMileageInterval(item.mileageInterval !== null ? String(item.mileageInterval) : '');
    setFNextDueMileage(item.nextDueMileage !== null ? String(item.nextDueMileage) : '');
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fTitle.trim()) return;
    setSavingItem(true);
    try {
      const parsedInterval = Math.max(1, parseInt(fIntervalValue, 10) || 1);
      const parsedCost = fCost.trim() ? Number(fCost) : null;
      const parsedMileageInterval = fMileageInterval.trim()
        ? parseInt(fMileageInterval, 10)
        : null;
      const linkedVehicle = fVehicleId ? vehiclesById.get(fVehicleId) : null;
      let parsedNextDueMileage = fNextDueMileage.trim()
        ? parseInt(fNextDueMileage, 10)
        : null;
      if (
        parsedNextDueMileage === null &&
        parsedMileageInterval !== null &&
        linkedVehicle
      ) {
        parsedNextDueMileage = linkedVehicle.mileage + parsedMileageInterval;
      }

      if (editingItem) {
        await updateMaintenanceItem(editingItem.id, {
          title: fTitle.trim(),
          category: fCategory,
          intervalValue: parsedInterval,
          intervalUnit: fIntervalUnit,
          lastDone: fLastDone || null,
          nextDue: fNextDue || null,
          cost: parsedCost,
          vendor: fVendor.trim(),
          notes: fNotes.trim(),
          vehicleId: fVehicleId || null,
          mileageInterval: parsedMileageInterval,
          nextDueMileage: parsedNextDueMileage,
        });
        onStatusMessage('Maintenance item updated.');
      } else {
        await createMaintenanceItem(uid, {
          areaId: area.id,
          title: fTitle.trim(),
          category: fCategory,
          intervalValue: parsedInterval,
          intervalUnit: fIntervalUnit,
          lastDone: fLastDone || null,
          nextDue: fNextDue || null,
          cost: parsedCost,
          vendor: fVendor.trim(),
          notes: fNotes.trim(),
          vehicleId: fVehicleId || null,
          mileageInterval: parsedMileageInterval,
          lastMileage: linkedVehicle ? linkedVehicle.mileage : null,
          nextDueMileage: parsedNextDueMileage,
        });
        onStatusMessage('Maintenance item added.');
      }
      setItemModalOpen(false);
    } finally {
      setSavingItem(false);
    }
  };

  const openMarkDoneModal = (item: MaintenanceItem) => {
    setMarkDoneItem(item);
    setDoneDate(todayStr);
    setDoneCost(item.cost !== null ? String(item.cost) : '');
    const linkedVeh = item.vehicleId ? vehiclesById.get(item.vehicleId) : null;
    setDoneMileage(linkedVeh ? String(linkedVeh.mileage) : '');
    setDoneNotes('');
  };

  const handleConfirmMarkDone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!markDoneItem) return;
    setMarkingDone(true);
    try {
      const linkedVeh = markDoneItem.vehicleId
        ? vehiclesById.get(markDoneItem.vehicleId) || null
        : null;
      const res = await completeMaintenanceItem(
        markDoneItem,
        {
          date: doneDate || todayStr,
          cost: doneCost.trim() ? Number(doneCost) : null,
          mileage: doneMileage.trim() ? Number(doneMileage) : null,
          notes: doneNotes.trim(),
        },
        linkedVeh
      );
      setMarkDoneItem(null);
      onStatusMessage(
        `Logged "${markDoneItem.title}". Next due ${formatReadableDate(res.nextDue, todayStr)}.`
      );
    } finally {
      setMarkingDone(false);
    }
  };

  const openNewVehicleModal = () => {
    setEditingVehicle(null);
    setVName('');
    setVYear(String(currentYear));
    setVMileage('');
    setVNotes('');
    setVehicleModalOpen(true);
  };

  const openEditVehicleModal = (veh: Vehicle) => {
    setEditingVehicle(veh);
    setVName(veh.name);
    setVYear(veh.year ? String(veh.year) : '');
    setVMileage(String(veh.mileage));
    setVNotes(veh.notes);
    setVehicleModalOpen(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vName.trim()) return;
    setSavingVehicle(true);
    try {
      const parsedYear = vYear.trim() ? parseInt(vYear, 10) : null;
      const parsedMileage = Math.max(0, parseInt(vMileage, 10) || 0);
      if (editingVehicle) {
        await updateVehicle(editingVehicle.id, {
          name: vName.trim(),
          year: parsedYear,
          mileage: parsedMileage,
          notes: vNotes.trim(),
        });
        onStatusMessage(`Updated ${vName.trim()}.`);
      } else {
        await createVehicle(uid, {
          areaId: area.id,
          name: vName.trim(),
          year: parsedYear,
          mileage: parsedMileage,
          notes: vNotes.trim(),
        });
        onStatusMessage(`Added ${vName.trim()}.`);
      }
      setVehicleModalOpen(false);
    } finally {
      setSavingVehicle(false);
    }
  };

  const handleQuickUpdateMileage = async (veh: Vehicle) => {
    const raw = mileageDrafts[veh.id];
    const parsed = parseInt(raw || '', 10);
    if (!Number.isFinite(parsed) || parsed < 0) return;

    await updateVehicle(veh.id, { mileage: parsed });
    setMileageDrafts((prev) => {
      const next = { ...prev };
      delete next[veh.id];
      return next;
    });

    // Check mileage-based maintenance items for this vehicle and trigger reminders/tasks
    const dueNow: string[] = [];
    const linked = areaItems.filter(
      (i) => i.vehicleId === veh.id && i.nextDueMileage !== null
    );
    for (const item of linked) {
      if (item.nextDueMileage !== null && parsed >= item.nextDueMileage) {
        dueNow.push(
          `${veh.name}: ${item.title} is due at ${item.nextDueMileage.toLocaleString()} mi (now ${parsed.toLocaleString()} mi)`
        );
        await ensureDueMaintenanceTask(
          uid,
          item,
          todayStr,
          allTasks,
          reminders,
          notificationPrefs,
          `Triggered by odometer update on ${veh.name}: ${parsed.toLocaleString()} mi (due at ${item.nextDueMileage.toLocaleString()} mi).`
        );
      } else if (
        item.nextDueMileage !== null &&
        item.nextDueMileage - parsed <= 500
      ) {
        dueNow.push(
          `${veh.name}: ${item.title} is due in ${(item.nextDueMileage - parsed).toLocaleString()} mi`
        );
      }
    }

    if (dueNow.length > 0) {
      setMileageAlerts(dueNow);
      onStatusMessage(
        `Updated ${veh.name} to ${parsed.toLocaleString()} mi — ${dueNow.length} service reminder(s) triggered.`
      );
    } else {
      onStatusMessage(`Updated ${veh.name} odometer to ${parsed.toLocaleString()} mi.`);
    }
  };

  const renderGroup = (
    title: string,
    rows: Array<{ item: MaintenanceItem; evalRes: ReturnType<typeof evaluateMaintenanceStatus> }>,
    accentClass: string
  ) => {
    if (rows.length === 0) return null;
    return (
      <section className="space-y-2">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1.5">
          <h3 className={`text-xs font-semibold uppercase tracking-wider ${accentClass}`}>
            {title}
          </h3>
          <span className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums">
            {rows.length}
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
          {rows.map(({ item, evalRes }) => {
            const catMeta = MAINTENANCE_CATEGORY_META[item.category];
            const veh = item.vehicleId ? vehiclesById.get(item.vehicleId) : null;
            const historyExpanded = Boolean(expandedHistoryIds[item.id]);
            const itemAnnual = computeItemAnnualCosts(item);

            return (
              <div key={item.id} className="p-3.5 sm:p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: catMeta.color }}
                      />
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {item.title}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{catMeta.label}</span>
                      <span>·</span>
                      <span>{formatIntervalLabel(item.intervalValue, item.intervalUnit)}</span>
                      {item.nextDue && (
                        <>
                          <span>·</span>
                          <span
                            className={
                              evalRes.group === 'overdue'
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : evalRes.group === 'due_soon'
                                ? 'text-amber-600 dark:text-amber-400 font-medium'
                                : ''
                            }
                          >
                            Due {formatReadableDate(item.nextDue, todayStr)}
                          </span>
                        </>
                      )}
                      {veh && (
                        <>
                          <span>·</span>
                          <span>{veh.name}</span>
                        </>
                      )}
                      {item.nextDueMileage !== null && (
                        <>
                          <span>·</span>
                          <span
                            className={
                              evalRes.dueByMileage
                                ? 'text-rose-600 dark:text-rose-400 font-medium'
                                : ''
                            }
                          >
                            {item.nextDueMileage.toLocaleString()} mi
                            {evalRes.milesRemaining !== null
                              ? evalRes.milesRemaining <= 0
                                ? ` (${Math.abs(evalRes.milesRemaining).toLocaleString()} mi over)`
                                : ` (${evalRes.milesRemaining.toLocaleString()} mi left)`
                              : ''}
                          </span>
                        </>
                      )}
                      {item.lastDone && (
                        <>
                          <span>·</span>
                          <span>Last {formatReadableDate(item.lastDone, todayStr)}</span>
                        </>
                      )}
                      {item.vendor && (
                        <>
                          <span>·</span>
                          <span>{item.vendor}</span>
                        </>
                      )}
                    </div>
                    {item.notes && (
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                        {item.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openMarkDoneModal(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white transition-colors"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Mark done
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditItemModal(item)}
                      className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      title="Edit item"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    {confirmDeleteItemId === item.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={async () => {
                            await deleteMaintenanceItem(item.id);
                            setConfirmDeleteItemId(null);
                            onStatusMessage('Maintenance item deleted.');
                          }}
                          className="px-2 py-1 rounded text-xs font-medium bg-rose-600 text-white hover:bg-rose-700"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteItemId(null)}
                          className="p-1 text-slate-400 hover:text-slate-600"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteItemId(item.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                        title="Delete item"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* History toggle */}
                {item.history.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedHistoryIds((prev) => ({
                          ...prev,
                          [item.id]: !prev[item.id],
                        }))
                      }
                      className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      {historyExpanded ? (
                        <ChevronDown className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" />
                      )}
                      <History className="w-3.5 h-3.5" />
                      <span className="tabular-nums">
                        {item.history.length} completion{item.history.length === 1 ? '' : 's'}
                      </span>
                      {itemAnnual.length > 0 && (
                        <span className="tabular-nums text-slate-400 dark:text-slate-500">
                          · {itemAnnual.map((a) => `${a.year}: ${CURRENCY_FMT.format(a.total)}`).join(' · ')}
                        </span>
                      )}
                    </button>

                    {historyExpanded && (
                      <div className="mt-2 space-y-1.5 pl-4 border-l border-slate-200 dark:border-slate-800">
                        {item.history.map((entry) => (
                          <div
                            key={entry.id}
                            className="flex flex-wrap items-baseline justify-between gap-2 text-xs"
                          >
                            <div className="text-slate-700 dark:text-slate-300 tabular-nums">
                              <span className="font-medium">
                                {formatReadableDate(entry.date, todayStr)}
                              </span>
                              {entry.mileage !== null && (
                                <span className="text-slate-500 dark:text-slate-400">
                                  {' '}· {entry.mileage.toLocaleString()} mi
                                </span>
                              )}
                              {entry.notes && (
                                <span className="text-slate-500 dark:text-slate-400">
                                  {' '}· {entry.notes}
                                </span>
                              )}
                            </div>
                            {entry.cost !== null && (
                              <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                                {CURRENCY_FMT.format(entry.cost)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-5">
      {/* Top toolbar & summary strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 bg-slate-50 dark:bg-slate-900/60 w-fit">
          <button
            type="button"
            onClick={() => setSubView('schedule')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
              subView === 'schedule'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            Schedule
            <span className="tabular-nums text-slate-400">{areaItems.length}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('vehicles')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 ${
              subView === 'vehicles'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Car className="w-3.5 h-3.5" />
            Vehicles
            <span className="tabular-nums text-slate-400">{areaVehicles.length}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={openStarterModal}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
            Starter set (Akron, OH)
          </button>
          {subView === 'schedule' ? (
            <button
              type="button"
              onClick={openNewItemModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add item
            </button>
          ) : (
            <button
              type="button"
              onClick={openNewVehicleModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Add vehicle
            </button>
          )}
        </div>
      </div>

      {/* Mileage Alert Banner */}
      {mileageAlerts.length > 0 && (
        <div className="border border-amber-300 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 rounded-lg p-3 flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" />
              Vehicle service due based on updated mileage
            </div>
            {mileageAlerts.map((msg, i) => (
              <p key={i} className="text-xs text-amber-700 dark:text-amber-300/90">
                {msg}
              </p>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setMileageAlerts([])}
            className="text-amber-600 hover:text-amber-800 dark:text-amber-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {subView === 'schedule' ? (
        <>
          {/* Compact KPI & Cost Summary */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Overdue
              </div>
              <div
                className={`mt-1 text-xl font-semibold tabular-nums ${
                  grouped.overdue.length > 0
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-100'
                }`}
              >
                {grouped.overdue.length}
              </div>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Due in 30 days
              </div>
              <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {grouped.dueSoon.length}
              </div>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {currentYear} Spend
              </div>
              <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {CURRENCY_FMT.format(currentYearCost)}
              </div>
            </div>
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-3 bg-white dark:bg-slate-900">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Tracked items
              </div>
              <div className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                {areaItems.length}
              </div>
            </div>
          </div>

          {/* Category filter row */}
          {areaItems.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 transition-colors ${
                  categoryFilter === 'all'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                All
              </button>
              {(Object.keys(MAINTENANCE_CATEGORY_META) as MaintenanceCategory[]).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium shrink-0 transition-colors ${
                    categoryFilter === cat
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {MAINTENANCE_CATEGORY_META[cat].label}
                </button>
              ))}
            </div>
          )}

          {areaItems.length === 0 ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center space-y-3">
              <Wrench className="w-7 h-7 mx-auto text-teal-600 dark:text-teal-400" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Set up your Home Maintenance Schedule
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Start with our Akron, Ohio starter set (furnace filter, smoke detectors, oil & tires, gutters, winter faucet shutoff, snow tire swaps) or add your own custom schedule.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={openStarterModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Review & add starter set
                </button>
                <button
                  type="button"
                  onClick={openNewItemModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add custom item
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {renderGroup('Overdue', grouped.overdue, 'text-rose-600 dark:text-rose-400')}
              {renderGroup('Due Soon (Next 30 Days)', grouped.dueSoon, 'text-amber-600 dark:text-amber-400')}
              {renderGroup('Later', grouped.later, 'text-slate-500 dark:text-slate-400')}

              {/* Yearly Cost Breakdown */}
              {annualCosts.length > 0 && (
                <section className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2.5">
                    <DollarSign className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                    Annual Maintenance Spend
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {annualCosts.map((row) => (
                      <div
                        key={row.year}
                        className="border border-slate-100 dark:border-slate-800 rounded-md px-3 py-2"
                      >
                        <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {row.year} · {row.count} logged
                        </div>
                        <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
                          {CURRENCY_FMT.format(row.total)}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      ) : (
        /* Vehicles Subview */
        <div className="space-y-4">
          {areaVehicles.length === 0 ? (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-6 bg-white dark:bg-slate-900 text-center space-y-3">
              <Car className="w-7 h-7 mx-auto text-indigo-600 dark:text-indigo-400" />
              <div className="space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Track your vehicles & mileage-based service
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Add your car or truck to log odometer updates, track oil changes and tire rotations by mileage, and keep full service history.
                </p>
              </div>
              <button
                type="button"
                onClick={openNewVehicleModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Add vehicle
              </button>
            </div>
          ) : (
            areaVehicles.map((veh) => {
              const linkedItems = areaItems.filter((i) => i.vehicleId === veh.id);
              const draftVal = mileageDrafts[veh.id] ?? '';
              return (
                <div
                  key={veh.id}
                  className="border border-slate-200 dark:border-slate-800 rounded-lg p-4 bg-white dark:bg-slate-900 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <Car className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {veh.year ? `${veh.year} ` : ''}
                          {veh.name}
                        </h3>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-200">
                          <Gauge className="w-3.5 h-3.5" />
                          {veh.mileage.toLocaleString()} miles
                        </span>
                        <span>·</span>
                        <span>{linkedItems.length} linked schedule{linkedItems.length === 1 ? '' : 's'}</span>
                        <span>·</span>
                        <span>{veh.serviceHistory.length} service record{veh.serviceHistory.length === 1 ? '' : 's'}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          placeholder="New mileage"
                          value={draftVal}
                          onChange={(e) =>
                            setMileageDrafts((prev) => ({ ...prev, [veh.id]: e.target.value }))
                          }
                          className="w-32 px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                        />
                        <button
                          type="button"
                          disabled={!draftVal.trim()}
                          onClick={() => handleQuickUpdateMileage(veh)}
                          className="px-2.5 py-1.5 rounded-md text-xs font-medium bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white transition-colors"
                        >
                          Update
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditVehicleModal(veh)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        title="Edit vehicle"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      {confirmDeleteVehicleId === veh.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteVehicle(veh.id);
                              setConfirmDeleteVehicleId(null);
                              onStatusMessage('Vehicle deleted.');
                            }}
                            className="px-2 py-1 rounded text-xs font-medium bg-rose-600 text-white"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteVehicleId(null)}
                            className="p-1 text-slate-400"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteVehicleId(veh.id)}
                          className="p-1.5 rounded-md text-slate-400 hover:text-rose-600"
                          title="Delete vehicle"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {veh.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{veh.notes}</p>
                  )}

                  {/* Linked mileage maintenance items */}
                  {linkedItems.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Scheduled Maintenance
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-md">
                        {linkedItems.map((li) => {
                          const evalRes = evaluateMaintenanceStatus(li, todayStr, vehicleMileageMap);
                          return (
                            <div
                              key={li.id}
                              className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div>
                                <span className="font-medium text-slate-800 dark:text-slate-200">
                                  {li.title}
                                </span>
                                <span className="text-slate-400 ml-2 tabular-nums">
                                  {li.nextDue ? `Due ${formatReadableDate(li.nextDue, todayStr)}` : ''}
                                  {li.nextDueMileage !== null
                                    ? ` · ${li.nextDueMileage.toLocaleString()} mi`
                                    : ''}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                {evalRes.group === 'overdue' && (
                                  <span className="text-rose-600 dark:text-rose-400 font-medium">
                                    Due now
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openMarkDoneModal(li)}
                                  className="text-teal-600 dark:text-teal-400 hover:underline font-medium"
                                >
                                  Mark done
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Service history */}
                  {veh.serviceHistory.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        Service History
                      </div>
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-md">
                        {veh.serviceHistory.slice(0, 10).map((s) => (
                          <div
                            key={s.id}
                            className="px-3 py-2 flex items-baseline justify-between gap-2 text-xs"
                          >
                            <div>
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {s.title}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 ml-2 tabular-nums">
                                {formatReadableDate(s.date, todayStr)}
                                {s.mileage !== null ? ` · ${s.mileage.toLocaleString()} mi` : ''}
                                {s.vendor ? ` · ${s.vendor}` : ''}
                              </span>
                              {s.notes && (
                                <div className="text-slate-500 dark:text-slate-400 mt-0.5">
                                  {s.notes}
                                </div>
                              )}
                            </div>
                            {s.cost !== null && (
                              <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                                {CURRENCY_FMT.format(s.cost)}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Mark Done Modal */}
      {markDoneItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmMarkDone}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Log Maintenance Completed
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {markDoneItem.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMarkDoneItem(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Date completed
                </label>
                <input
                  type="date"
                  value={doneDate}
                  onChange={(e) => setDoneDate(e.target.value)}
                  required
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Cost (optional)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={doneCost}
                  onChange={(e) => setDoneCost(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>

            {(markDoneItem.vehicleId || markDoneItem.category === 'vehicle') && (
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Odometer mileage (optional)
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="e.g. 64500"
                  value={doneMileage}
                  onChange={(e) => setDoneMileage(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Note (optional)
              </label>
              <textarea
                rows={2}
                placeholder="Filter size, shop name, observations..."
                value={doneNotes}
                onChange={(e) => setDoneNotes(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setMarkDoneItem(null)}
                className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={markingDone}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50"
              >
                {markingDone ? 'Saving...' : 'Mark done & schedule next'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add/Edit Maintenance Item Modal */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveItem}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 my-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingItem ? 'Edit Maintenance Item' : 'New Maintenance Item'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Change furnace filter"
                  value={fTitle}
                  onChange={(e) => setFTitle(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={fCategory}
                    onChange={(e) => setFCategory(e.target.value as MaintenanceCategory)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {(Object.keys(MAINTENANCE_CATEGORY_META) as MaintenanceCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {MAINTENANCE_CATEGORY_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Every
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={fIntervalValue}
                    onChange={(e) => setFIntervalValue(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Unit
                  </label>
                  <select
                    value={fIntervalUnit}
                    onChange={(e) => setFIntervalUnit(e.target.value as MaintenanceIntervalUnit)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="days">Days</option>
                    <option value="weeks">Weeks</option>
                    <option value="months">Months</option>
                    <option value="years">Years</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Last done (optional)
                  </label>
                  <input
                    type="date"
                    value={fLastDone}
                    onChange={(e) => setFLastDone(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Next due
                  </label>
                  <input
                    type="date"
                    value={fNextDue}
                    onChange={(e) => setFNextDue(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Estimated cost (optional)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    placeholder="0.00"
                    value={fCost}
                    onChange={(e) => setFCost(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Vendor / contact (optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Summit HVAC"
                    value={fVendor}
                    onChange={(e) => setFVendor(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {/* Optional Vehicle & Mileage link */}
              {(fCategory === 'vehicle' || areaVehicles.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Vehicle (optional)
                    </label>
                    <select
                      value={fVehicleId}
                      onChange={(e) => setFVehicleId(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                    >
                      <option value="">None</option>
                      {areaVehicles.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.year ? `${v.year} ` : ''}
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Every N miles
                    </label>
                    <input
                      type="number"
                      min={100}
                      placeholder="e.g. 5000"
                      value={fMileageInterval}
                      onChange={(e) => setFMileageInterval(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Next due mileage
                    </label>
                    <input
                      type="number"
                      min={0}
                      placeholder="Auto from vehicle"
                      value={fNextDueMileage}
                      onChange={(e) => setFNextDueMileage(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Notes
                </label>
                <textarea
                  rows={2}
                  placeholder="Part numbers, instructions, specs..."
                  value={fNotes}
                  onChange={(e) => setFNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingItem}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 disabled:opacity-50"
              >
                {savingItem ? 'Saving...' : editingItem ? 'Save changes' : 'Add item'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Starter Set Modal (Core + Akron, Ohio Seasonal) */}
      {starterOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Home Maintenance Starter Set (Akron, Ohio)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Uncheck anything you don’t need or adjust next due dates before adding.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setStarterOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 px-5">
              {starterDrafts.map((draft, idx) => (
                <div key={draft.key} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <label className="flex items-start gap-2.5 flex-1 min-w-0 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.selected}
                      onChange={(e) =>
                        setStarterDrafts((prev) =>
                          prev.map((d, i) =>
                            i === idx ? { ...d, selected: e.target.checked } : d
                          )
                        )
                      }
                      className="mt-1 rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) =>
                          setStarterDrafts((prev) =>
                            prev.map((d, i) =>
                              i === idx ? { ...d, title: e.target.value } : d
                            )
                          )
                        }
                        className="w-full text-xs font-medium text-slate-900 dark:text-slate-100 bg-transparent border-b border-transparent focus:border-slate-300 dark:focus:border-slate-700 focus:outline-none"
                      />
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {MAINTENANCE_CATEGORY_META[draft.category].label} ·{' '}
                        {formatIntervalLabel(draft.intervalValue, draft.intervalUnit)}
                        {draft.mileageInterval ? ` · ${draft.mileageInterval.toLocaleString()} mi` : ''}
                        {draft.akronSeasonal ? ' · Akron seasonal' : ''}
                      </div>
                    </div>
                  </label>

                  <div className="flex items-center gap-1.5 pl-6 sm:pl-0 shrink-0">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <input
                      type="date"
                      value={draft.nextDue}
                      onChange={(e) =>
                        setStarterDrafts((prev) =>
                          prev.map((d, i) =>
                            i === idx ? { ...d, nextDue: e.target.value } : d
                          )
                        )
                      }
                      className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-700 dark:text-slate-200"
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/50">
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {starterDrafts.filter((d) => d.selected).length} selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setStarterOpen(false)}
                  className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={seedingStarter || starterDrafts.filter((d) => d.selected).length === 0}
                  onClick={handleAcceptStarter}
                  className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-teal-600 hover:bg-teal-700 text-white disabled:opacity-50"
                >
                  {seedingStarter ? 'Adding...' : 'Add selected items'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Vehicle Modal */}
      {vehicleModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveVehicle}
            className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {editingVehicle ? 'Edit Vehicle' : 'Add Vehicle'}
              </h3>
              <button
                type="button"
                onClick={() => setVehicleModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Vehicle name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Honda CR-V"
                  value={vName}
                  onChange={(e) => setVName(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Year
                  </label>
                  <input
                    type="number"
                    min={1900}
                    max={2100}
                    placeholder="2021"
                    value={vYear}
                    onChange={(e) => setVYear(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    Current mileage
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    placeholder="52400"
                    value={vMileage}
                    onChange={(e) => setVMileage(e.target.value)}
                    className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  Notes (VIN, tire size, oil type)
                </label>
                <textarea
                  rows={2}
                  value={vNotes}
                  onChange={(e) => setVNotes(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setVehicleModalOpen(false)}
                className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingVehicle}
                className="px-3.5 py-1.5 rounded-md text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 disabled:opacity-50"
              >
                {savingVehicle ? 'Saving...' : editingVehicle ? 'Save' : 'Add vehicle'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
