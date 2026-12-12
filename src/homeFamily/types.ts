export type MaintenanceCategory =
  | 'hvac'
  | 'plumbing'
  | 'vehicle'
  | 'yard'
  | 'appliances'
  | 'safety'
  | 'seasonal'
  | 'other';

export type MaintenanceIntervalUnit = 'days' | 'weeks' | 'months' | 'years';

export type MaintenanceStatusGroup = 'overdue' | 'due_soon' | 'later';

export interface MaintenanceCompletionEntry {
  id: string;
  date: string; // YYYY-MM-DD
  cost: number | null;
  mileage: number | null;
  notes: string;
}

export interface MaintenanceItem {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  category: MaintenanceCategory;
  intervalValue: number;
  intervalUnit: MaintenanceIntervalUnit;
  lastDone: string | null; // YYYY-MM-DD
  nextDue: string | null; // YYYY-MM-DD
  notes: string;
  cost: number | null; // estimated / last cost
  vendor: string;
  vehicleId: string | null;
  mileageInterval: number | null;
  lastMileage: number | null;
  nextDueMileage: number | null;
  history: MaintenanceCompletionEntry[];
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateMaintenanceItemInput {
  areaId: string;
  title: string;
  category: MaintenanceCategory;
  intervalValue: number;
  intervalUnit: MaintenanceIntervalUnit;
  lastDone?: string | null;
  nextDue?: string | null;
  notes?: string;
  cost?: number | null;
  vendor?: string;
  vehicleId?: string | null;
  mileageInterval?: number | null;
  lastMileage?: number | null;
  nextDueMileage?: number | null;
}

export interface UpdateMaintenanceItemInput {
  title?: string;
  category?: MaintenanceCategory;
  intervalValue?: number;
  intervalUnit?: MaintenanceIntervalUnit;
  lastDone?: string | null;
  nextDue?: string | null;
  notes?: string;
  cost?: number | null;
  vendor?: string;
  vehicleId?: string | null;
  mileageInterval?: number | null;
  lastMileage?: number | null;
  nextDueMileage?: number | null;
  history?: MaintenanceCompletionEntry[];
  archived?: boolean;
}

export interface VehicleServiceEntry {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  mileage: number | null;
  cost: number | null;
  vendor: string;
  notes: string;
}

export interface Vehicle {
  id: string;
  ownerId: string;
  areaId: string;
  name: string;
  year: number | null;
  mileage: number;
  notes: string;
  serviceHistory: VehicleServiceEntry[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateVehicleInput {
  areaId: string;
  name: string;
  year?: number | null;
  mileage: number;
  notes?: string;
}

export interface UpdateVehicleInput {
  name?: string;
  year?: number | null;
  mileage?: number;
  notes?: string;
  serviceHistory?: VehicleServiceEntry[];
}

export interface HomeListItem {
  id: string;
  text: string;
  quantity: string;
  checked: boolean;
  category: string;
}

export interface HomeList {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  kind: 'groceries' | 'hardware' | 'gifts' | 'packing' | 'custom';
  isRepeating: boolean;
  items: HomeListItem[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateHomeListInput {
  areaId: string;
  title: string;
  kind?: HomeList['kind'];
  isRepeating?: boolean;
  items?: HomeListItem[];
}

export interface UpdateHomeListInput {
  title?: string;
  kind?: HomeList['kind'];
  isRepeating?: boolean;
  items?: HomeListItem[];
}

// ============================================================================
// Family Module Types (strictly owner-only private)
// ============================================================================

export type ContactFrequency = 'weekly' | 'monthly' | 'quarterly' | 'none';

export interface GiftIdea {
  id: string;
  text: string;
  purchased: boolean;
}

export interface ContactLogEntry {
  id: string;
  date: string; // YYYY-MM-DD
  method: string; // call, text, visit, meal, card, other
  notes: string;
}

export interface Person {
  id: string;
  ownerId: string;
  areaId: string;
  name: string;
  relationship: string;
  birthday: string | null; // YYYY-MM-DD (use 1900 when year unknown if birthdayYearKnown is false)
  birthdayYearKnown: boolean;
  anniversary: string | null; // YYYY-MM-DD
  anniversaryYearKnown: boolean;
  contactPhone: string;
  contactEmail: string;
  address: string;
  notes: string; // strictly private: interests, sizes, allergies, etc.
  giftIdeas: GiftIdea[];
  contactFrequency: ContactFrequency;
  lastContacted: string | null; // YYYY-MM-DD
  contactSnoozedUntil: string | null; // YYYY-MM-DD
  contactLog: ContactLogEntry[];
  remindBirthdayWeekBefore: boolean;
  remindBirthdayOnDay: boolean;
  remindAnniversaryWeekBefore: boolean;
  remindAnniversaryOnDay: boolean;
  archived: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreatePersonInput {
  areaId: string;
  name: string;
  relationship?: string;
  birthday?: string | null;
  birthdayYearKnown?: boolean;
  anniversary?: string | null;
  anniversaryYearKnown?: boolean;
  contactPhone?: string;
  contactEmail?: string;
  address?: string;
  notes?: string;
  giftIdeas?: GiftIdea[];
  contactFrequency?: ContactFrequency;
  lastContacted?: string | null;
  remindBirthdayWeekBefore?: boolean;
  remindBirthdayOnDay?: boolean;
  remindAnniversaryWeekBefore?: boolean;
  remindAnniversaryOnDay?: boolean;
}

export interface UpdatePersonInput {
  name?: string;
  relationship?: string;
  birthday?: string | null;
  birthdayYearKnown?: boolean;
  anniversary?: string | null;
  anniversaryYearKnown?: boolean;
  contactPhone?: string;
  contactEmail?: string;
  address?: string;
  notes?: string;
  giftIdeas?: GiftIdea[];
  contactFrequency?: ContactFrequency;
  lastContacted?: string | null;
  contactSnoozedUntil?: string | null;
  contactLog?: ContactLogEntry[];
  remindBirthdayWeekBefore?: boolean;
  remindBirthdayOnDay?: boolean;
  remindAnniversaryWeekBefore?: boolean;
  remindAnniversaryOnDay?: boolean;
  archived?: boolean;
}

export type FamilyDateKind =
  | 'birthday'
  | 'anniversary'
  | 'milestone'
  | 'memorial'
  | 'tradition'
  | 'other';

export interface FamilyDateRecord {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  date: string; // YYYY-MM-DD
  yearKnown: boolean;
  repeatYearly: boolean;
  kind: FamilyDateKind;
  personId: string | null;
  remindWeekBefore: boolean;
  remindOnDay: boolean;
  notes: string;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateFamilyDateInput {
  areaId: string;
  title: string;
  date: string;
  yearKnown?: boolean;
  repeatYearly?: boolean;
  kind?: FamilyDateKind;
  personId?: string | null;
  remindWeekBefore?: boolean;
  remindOnDay?: boolean;
  notes?: string;
}

export interface UpdateFamilyDateInput {
  title?: string;
  date?: string;
  yearKnown?: boolean;
  repeatYearly?: boolean;
  kind?: FamilyDateKind;
  personId?: string | null;
  remindWeekBefore?: boolean;
  remindOnDay?: boolean;
  notes?: string;
}

export interface FamilyPlan {
  id: string;
  ownerId: string;
  areaId: string;
  title: string;
  date: string; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  involvedPeople: string[];
  location: string;
  notes: string;
  linkedTaskId: string | null; // Parent Task ID whose subtasks form the plan checklist
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface CreateFamilyPlanInput {
  areaId: string;
  title: string;
  date: string;
  endDate?: string | null;
  involvedPeople?: string[];
  location?: string;
  notes?: string;
  linkedTaskId?: string | null;
}

export interface UpdateFamilyPlanInput {
  title?: string;
  date?: string;
  endDate?: string | null;
  involvedPeople?: string[];
  location?: string;
  notes?: string;
  linkedTaskId?: string | null;
}

// ============================================================================
// Metadata & Starter Sets
// ============================================================================

export const MAINTENANCE_CATEGORY_META: Record<
  MaintenanceCategory,
  { label: string; color: string }
> = {
  hvac: { label: 'HVAC', color: '#0284c7' },
  plumbing: { label: 'Plumbing', color: '#0d9488' },
  vehicle: { label: 'Vehicle', color: '#4f46e5' },
  yard: { label: 'Yard', color: '#16a34a' },
  appliances: { label: 'Appliances', color: '#d97706' },
  safety: { label: 'Safety', color: '#dc2626' },
  seasonal: { label: 'Seasonal', color: '#9333ea' },
  other: { label: 'Other', color: '#64748b' },
};

export const CONTACT_FREQUENCY_LABELS: Record<ContactFrequency, string> = {
  weekly: 'Weekly',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  none: 'No schedule',
};

export interface StarterMaintenanceSpec {
  key: string;
  title: string;
  category: MaintenanceCategory;
  intervalValue: number;
  intervalUnit: MaintenanceIntervalUnit;
  mileageInterval?: number | null;
  notes: string;
  akronSeasonal?: boolean;
  /** Optional target calendar month/day (MM-DD) for seasonal items */
  seasonalMonthDay?: string;
}

export const STARTER_MAINTENANCE_ITEMS: StarterMaintenanceSpec[] = [
  {
    key: 'furnace_filter',
    title: 'Change furnace filter',
    category: 'hvac',
    intervalValue: 3,
    intervalUnit: 'months',
    notes: 'Check filter size and airflow arrow before sliding in the new MERV filter.',
  },
  {
    key: 'smoke_co_detectors',
    title: 'Test smoke and carbon monoxide detectors',
    category: 'safety',
    intervalValue: 6,
    intervalUnit: 'months',
    notes: 'Press test button on each floor and replace 9V/AA backup batteries as needed.',
  },
  {
    key: 'car_oil',
    title: 'Service car oil & filter',
    category: 'vehicle',
    intervalValue: 6,
    intervalUnit: 'months',
    mileageInterval: 5000,
    notes: 'Full synthetic oil change, filter, fluid top-off, and multi-point inspection.',
  },
  {
    key: 'rotate_tires',
    title: 'Rotate tires & check tread/pressure',
    category: 'vehicle',
    intervalValue: 6,
    intervalUnit: 'months',
    mileageInterval: 6000,
    notes: 'Check tire pressure (especially ahead of Ohio cold snaps) and uneven wear.',
  },
  {
    key: 'clean_gutters',
    title: 'Clean gutters and downspouts',
    category: 'yard',
    intervalValue: 6,
    intervalUnit: 'months',
    notes: 'Clear leaves after fall drop and again in spring; verify downspouts drain away from foundation.',
    akronSeasonal: true,
    seasonalMonthDay: '11-15',
  },
  {
    key: 'flush_water_heater',
    title: 'Flush water heater tank',
    category: 'plumbing',
    intervalValue: 1,
    intervalUnit: 'years',
    notes: 'Drain sediment from tank bottom and check temperature/pressure relief valve.',
  },
  {
    key: 'vehicle_registration',
    title: 'Renew Ohio vehicle registration (BMV)',
    category: 'vehicle',
    intervalValue: 1,
    intervalUnit: 'years',
    notes: 'Check Summit County E-Check requirement if due this year before renewing tags.',
  },
  // Akron, Ohio Seasonal Prep (Winter & Spring)
  {
    key: 'akron_shutoff_faucets',
    title: 'Shut off outdoor faucets & drain spigots',
    category: 'seasonal',
    intervalValue: 1,
    intervalUnit: 'years',
    notes: 'Akron winter prep: disconnect hoses, close interior shut-off valves, open exterior spigots to drain before first hard freeze.',
    akronSeasonal: true,
    seasonalMonthDay: '10-20',
  },
  {
    key: 'akron_fall_furnace_check',
    title: 'Fall furnace inspection & tune-up',
    category: 'hvac',
    intervalValue: 1,
    intervalUnit: 'years',
    notes: 'Akron winter prep: test heat cycle, clean flame sensor, check humidifier pad before freezing temps.',
    akronSeasonal: true,
    seasonalMonthDay: '10-01',
  },
  {
    key: 'akron_snow_tires_on',
    title: 'Install snow tires (winter swap)',
    category: 'vehicle',
    intervalValue: 1,
    intervalUnit: 'years',
    notes: 'Akron winter prep: mount winter tires and stash ice scraper & emergency blanket in trunk.',
    akronSeasonal: true,
    seasonalMonthDay: '11-10',
  },
  {
    key: 'akron_snow_tires_off',
    title: 'Swap snow tires back to all-seasons',
    category: 'vehicle',
    intervalValue: 1,
    intervalUnit: 'years',
    notes: 'Akron spring prep: remove winter tires once daytime highs consistently stay above 45°F.',
    akronSeasonal: true,
    seasonalMonthDay: '04-10',
  },
  {
    key: 'akron_spring_prep',
    title: 'Spring outdoor water, sump pump & A/C prep',
    category: 'seasonal',
    intervalValue: 1,
    intervalUnit: 'years',
    notes: 'Akron spring prep: turn outdoor spigots back on, test basement sump pump ahead of spring rain, clear debris around A/C condenser.',
    akronSeasonal: true,
    seasonalMonthDay: '04-15',
  },
];

export interface StarterListTemplate {
  key: string;
  title: string;
  kind: HomeList['kind'];
  isRepeating: boolean;
  items: Array<{ text: string; quantity?: string; category?: string }>;
}

export const STARTER_LIST_TEMPLATES: StarterListTemplate[] = [
  {
    key: 'groceries',
    title: 'Groceries',
    kind: 'groceries',
    isRepeating: false,
    items: [
      { text: 'Milk', quantity: '1 gal', category: 'Dairy' },
      { text: 'Eggs', quantity: '1 doz', category: 'Dairy' },
      { text: 'Bananas & apples', quantity: '', category: 'Produce' },
      { text: 'Bread', quantity: '1 loaf', category: 'Bakery' },
    ],
  },
  {
    key: 'hardware',
    title: 'Hardware store',
    kind: 'hardware',
    isRepeating: false,
    items: [
      { text: 'Furnace filters', quantity: '2', category: 'HVAC' },
      { text: 'AA & 9V batteries', quantity: '1 pack', category: 'Electrical' },
    ],
  },
  {
    key: 'gifts',
    title: 'Gift ideas',
    kind: 'gifts',
    isRepeating: false,
    items: [
      { text: 'Thank-you cards & stamps', quantity: '1 box', category: 'General' },
    ],
  },
  {
    key: 'packing',
    title: 'Packing (Weekend trip)',
    kind: 'packing',
    isRepeating: true,
    items: [
      { text: 'Phone & watch chargers', quantity: '1', category: 'Tech' },
      { text: 'Toiletries & medications', quantity: '1 bag', category: 'Essentials' },
      { text: 'Clothes & extra layers', quantity: '', category: 'Clothing' },
      { text: 'Rain jacket / umbrella', quantity: '1', category: 'Weather' },
      { text: 'Reusable water bottle', quantity: '1', category: 'Travel' },
    ],
  },
];

export const WEEKLY_FAMILY_CHECKIN_SUBTASKS = [
  'Review this week’s schedule, pickups, and appointments',
  'Check household needs, meals, and errands',
  'Share wins and things to celebrate together',
];
