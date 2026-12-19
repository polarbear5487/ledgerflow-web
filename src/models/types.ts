export type AccountGroup = 'liquid' | 'nonLiquid' | 'liability';
export type TransactionKind = 'increase' | 'decrease' | 'transfer' | 'startingValue' | 'adjustment';
export type TransferRole = 'outgoing' | 'incoming';
export type CategoryScope = 'account' | 'transaction';
export type BudgetDirection = 'expenses' | 'income';
export type BudgetResetPeriod = 'weekly' | 'monthly' | 'yearly' | 'custom';
export type BudgetScopeType = 'allAccounts' | 'accountType' | 'accountCategory' | 'specificAccount';
export type GoalTrackBasis = 'totalNetWorth' | 'specificAccount';
export type RecurringFrequency = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly' | 'biennial' | 'custom';
export type PeriodMode = 'last' | 'calendar';

/** 所有金額以十進位字串儲存，計算時一律轉為 Decimal，杜絕浮點誤差 */
export interface Account {
  id: string;
  group: AccountGroup;
  categoryId: string;
  name: string;
  icon: string;
  iconColor: string;
  currency: string;
  tickerSymbol?: string;
  purchasePrice?: string;
  quantity?: string;
  latestMarketPrice?: string;
  marketPriceUpdatedAt?: string;
  marketPriceDate?: string;
  marketPriceSource?: 'twse' | 'finmind' | 'manual';
  balanceDate: string;
  isArchived: boolean;
  countInTotals: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  id: string;
  accountId: string;
  kind: TransactionKind;
  transferRole?: TransferRole;
  amount: string;
  currency: string;
  accountAmount: string;
  primaryAmount: string;
  exchangeRateSnapshot: string;
  percentChange?: string;
  categoryId?: string;
  subcategoryId?: string;
  merchantId?: string;
  note: string;
  dateTime: string;
  placeId?: string;
  placeName?: string;
  latitude?: string;
  longitude?: string;
  receiptId?: string;
  countInBudget: boolean;
  transferPairId?: string;
  recurringId?: string;
  unitPrice?: string;
  quantity?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  parentId?: string;
  scope: CategoryScope;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Merchant {
  id: string;
  name: string;
  defaultCategoryId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Budget {
  id: string;
  name: string;
  limitAmount: string;
  currency: string;
  direction: BudgetDirection;
  resetPeriod: BudgetResetPeriod;
  resetDay: number;
  followMonthStart?: boolean;
  startDate?: string;
  endDate?: string;
  scopeType: BudgetScopeType;
  scopeAccountGroup?: AccountGroup;
  scopeAccountCategoryId?: string;
  scopeAccountId?: string;
  filterCategoryIds: string[];
  filterMerchantIds: string[];
  excludeAccountIds: string[];
  excludeCategoryIds: string[];
  excludeMerchantIds: string[];
  notifyEnabled: boolean;
  isPaused: boolean;
  includeUpcoming: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Goal {
  id: string;
  currency?: string;
  coverColor?: string;
  coverImage?: string;
  completedAt?: string;
  name: string;
  targetAmount: string;
  trackBasis: GoalTrackBasis;
  accountId?: string;
  startDate: string;
  targetDate?: string;
  isCompleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RecurringTransaction {
  id: string;
  name?: string;
  isPaused?: boolean;
  countInBudget?: boolean;
  customUnit?: 'day' | 'week' | 'month' | 'year';
  frequency: RecurringFrequency;
  customInterval: number;
  accountId: string;
  direction: 'increase' | 'decrease';
  amount: string;
  percentChange?: string;
  categoryId?: string;
  merchantId?: string;
  note: string;
  startDate: string;
  endDate?: string;
  lastMaterializedDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  monthStartDay?: number;
  recurringReminders?: boolean;
  haptics?: boolean;
  theme?: 'light' | 'dark';
  primaryCurrency: string;
  periodMode: PeriodMode;
  hidePercentages: boolean;
  isProUnlocked: boolean;
  exchangeRatesToPrimary: Record<string, string>;
}

export interface LedgerStoreData {
  version: number;
  categoryVersion?: number;
  settings: AppSettings;
  accounts: Account[];
  transactions: Transaction[];
  categories: Category[];
  merchants: Merchant[];
  budgets: Budget[];
  goals: Goal[];
  recurrings: RecurringTransaction[];
}

export const SUPPORTED_CURRENCIES = ['TWD', 'USD', 'JPY', 'EUR', 'HKD', 'GBP'] as const;
