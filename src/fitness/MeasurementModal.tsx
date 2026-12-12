import React, { useState } from 'react';
import { Lock, X } from 'lucide-react';
import { toLocalDateString } from '../utils/recurrence';
import {
  CreateMeasurementInput,
  FitnessMeasurementFields,
  FitnessWaistUnit,
  FitnessWeightUnit,
} from './types';

interface MeasurementModalProps {
  areaId: string;
  weightUnit: FitnessWeightUnit;
  enabledFields: FitnessMeasurementFields;
  onClose: () => void;
  onSave: (input: CreateMeasurementInput) => Promise<void>;
}

export const MeasurementModal: React.FC<MeasurementModalProps> = ({
  areaId,
  weightUnit,
  enabledFields,
  onClose,
  onSave,
}) => {
  const waistUnit: FitnessWaistUnit = weightUnit === 'kg' ? 'cm' : 'in';

  const [date, setDate] = useState(toLocalDateString(new Date()));
  const [weight, setWeight] = useState('');
  const [waist, setWaist] = useState('');
  const [bpSystolic, setBpSystolic] = useState('');
  const [bpDiastolic, setBpDiastolic] = useState('');
  const [restingHeartRate, setRestingHeartRate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const anyFieldEnabled =
    enabledFields.weight ||
    enabledFields.waist ||
    enabledFields.bloodPressure ||
    enabledFields.restingHeartRate;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hasValue =
      Boolean(weight.trim()) ||
      Boolean(waist.trim()) ||
      Boolean(bpSystolic.trim() && bpDiastolic.trim()) ||
      Boolean(restingHeartRate.trim());

    if (!hasValue) {
      setError('Enter at least one measurement before saving.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await onSave({
        areaId,
        date,
        weight: weight.trim() ? Number(weight) : null,
        weightUnit,
        waist: waist.trim() ? Number(waist) : null,
        waistUnit,
        bpSystolic: bpSystolic.trim() ? Number(bpSystolic) : null,
        bpDiastolic: bpDiastolic.trim() ? Number(bpDiastolic) : null,
        restingHeartRate: restingHeartRate.trim()
          ? Number(restingHeartRate)
          : null,
        notes: notes.trim(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              Log Body Measurement
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
              <Lock className="w-3 h-3" />
              Private to your account
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close measurement modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <p className="text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 px-3 py-2 rounded-lg">
              {error}
            </p>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
            />
          </div>

          {!anyFieldEnabled && (
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg">
              All measurement fields are currently turned off in Settings. Turn on
              the fields you want to track under Settings → Fitness.
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {enabledFields.weight && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Weight ({weightUnit})
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={1}
                  max={1500}
                  value={weight}
                  onChange={(e) => setWeight(e.target.value)}
                  placeholder={weightUnit === 'kg' ? '78.5' : '175.0'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            )}

            {enabledFields.waist && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Waist ({waistUnit})
                </label>
                <input
                  type="number"
                  step="0.1"
                  min={1}
                  max={300}
                  value={waist}
                  onChange={(e) => setWaist(e.target.value)}
                  placeholder={waistUnit === 'cm' ? '84.0' : '33.0'}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            )}

            {enabledFields.restingHeartRate && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Resting Heart Rate (bpm)
                </label>
                <input
                  type="number"
                  min={25}
                  max={240}
                  value={restingHeartRate}
                  onChange={(e) => setRestingHeartRate(e.target.value)}
                  placeholder="60"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            )}
          </div>

          {enabledFields.bloodPressure && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Blood Pressure (mmHg)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={40}
                  max={300}
                  value={bpSystolic}
                  onChange={(e) => setBpSystolic(e.target.value)}
                  placeholder="Systolic"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
                <span className="text-slate-400 font-semibold">/</span>
                <input
                  type="number"
                  min={20}
                  max={200}
                  value={bpDiastolic}
                  onChange={(e) => setBpDiastolic(e.target.value)}
                  placeholder="Diastolic"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums"
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              Notes (optional)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={2000}
              placeholder="Morning reading, before coffee…"
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 resize-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !anyFieldEnabled}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save Measurement'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
