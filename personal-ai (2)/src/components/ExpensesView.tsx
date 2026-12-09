import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Trash2,
  Pencil,
  Check,
  X,
  ArrowDownLeft,
  ArrowUpRight,
} from 'lucide-react';
import { usePersona } from '../context/PersonaContext';
import type { ExpenseItem } from '../types/persona';

const INCOME_PREFIX = '[INCOME] ';
const CATEGORIES: Array<{ value: ExpenseItem['category']; label: string }> = [
  { value: 'food', label: 'Food' },
  { value: 'transport', label: 'Transport' },
  { value: 'education', label: 'Education' },
  { value: 'utilities', label: 'Utilities' },
  { value: 'software', label: 'Software' },
  { value: 'health', label: 'Health' },
  { value: 'other', label: 'Other / Income' },
];

function isIncomeItem(item: ExpenseItem): boolean {
  return item.notes.startsWith(INCOME_PREFIX);
}

function cleanNotes(notes: string): string {
  return notes.startsWith(INCOME_PREFIX) ? notes.slice(INCOME_PREFIX.length) : notes;
}

export function ExpensesView() {
  const { expenses, addExpense, editExpense, removeExpense, pushToast } = usePersona();

  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseItem['category']>('food');
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'expense' | 'income'>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editAmount, setEditAmount] = useState('');
  const [editCategory, setEditCategory] = useState<ExpenseItem['category']>('food');
  const [editDate, setEditDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editIsIncome, setEditIsIncome] = useState(false);

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!title.trim() || !Number.isFinite(numeric) || numeric <= 0 || submitting) return;
    setSubmitting(true);
    try {
      const encodedNotes =
        txType === 'income'
          ? `${INCOME_PREFIX}${notes.trim()}`.slice(0, 500)
          : notes.trim().slice(0, 500);
      await addExpense({
        title: title.trim().slice(0, 140),
        amount: Math.round(numeric * 100) / 100,
        category,
        expenseDate,
        notes: encodedNotes,
      });
      setTitle('');
      setAmount('');
      setNotes('');
      pushToast('success', txType === 'income' ? 'Income added.' : 'Expense added.');
    } finally {
      setSubmitting(false);
    }
  };

  const startEditing = (item: ExpenseItem) => {
    const income = isIncomeItem(item);
    setEditingId(item.id);
    setEditTitle(item.title);
    setEditAmount(String(item.amount));
    setEditCategory(item.category);
    setEditDate(item.expenseDate);
    setEditNotes(cleanNotes(item.notes));
    setEditIsIncome(income);
  };

  const saveEdit = async (id: string) => {
    const numeric = Number(editAmount);
    if (!editTitle.trim() || !Number.isFinite(numeric) || numeric <= 0) return;
    const encodedNotes = editIsIncome
      ? `${INCOME_PREFIX}${editNotes.trim()}`.slice(0, 500)
      : editNotes.trim().slice(0, 500);
    await editExpense(id, {
      title: editTitle.trim().slice(0, 140),
      amount: Math.round(numeric * 100) / 100,
      category: editCategory,
      expenseDate: editDate,
      notes: encodedNotes,
    });
    setEditingId(null);
    pushToast('success', 'Transaction updated.');
  };

  const totals = useMemo(() => {
    let totalIncome = 0;
    let totalExpense = 0;
    for (const item of expenses) {
      if (isIncomeItem(item)) totalIncome += item.amount;
      else totalExpense += item.amount;
    }
    return {
      totalIncome,
      totalExpense,
      balance: totalIncome - totalExpense,
    };
  }, [expenses]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...expenses]
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate))
      .filter((item) => {
        const income = isIncomeItem(item);
        if (filterType === 'income' && !income) return false;
        if (filterType === 'expense' && income) return false;
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          cleanNotes(item.notes).toLowerCase().includes(q)
        );
      });
  }, [expenses, search, filterType]);

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Basic Spending Overview Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5">
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Total Income</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#059669] dark:text-[#00D68F] mt-1">
            +{totals.totalIncome.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5">
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Total Expenses</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-[#E11D48] dark:text-[#FF5C70] mt-1">
            -{totals.totalExpense.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-5">
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5]">Net Balance</p>
          <p className="font-mono text-2xl font-semibold tabular-nums text-slate-900 dark:text-[#F4F7FF] mt-1">
            {totals.balance >= 0 ? '+' : ''}
            {totals.balance.toFixed(2)}
          </p>
        </div>
      </section>

      {/* Add Expense / Add Income Form */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
            Record Transaction
          </h2>
          <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-100/80 dark:bg-[#090E1C]">
            <button
              type="button"
              onClick={() => {
                setTxType('expense');
                if (category === 'other') setCategory('food');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                txType === 'expense' ? 'bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)]' : 'text-slate-600 dark:text-[#8EA6C5]'
              }`}
            >
              Add Expense
            </button>
            <button
              type="button"
              onClick={() => {
                setTxType('income');
                setCategory('other');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                txType === 'income' ? 'bg-[#00D68F] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(0,214,143,0.24)]' : 'text-slate-600 dark:text-[#8EA6C5]'
              }`}
            >
              Add Income
            </button>
          </div>
        </div>

        <form onSubmit={handleAddTransaction} className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
          <input
            type="text"
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={txType === 'income' ? 'Income source (e.g. Monthly Salary)' : 'Expense title (e.g. Groceries)'}
            className="sm:col-span-4 px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          />
          <input
            type="number"
            step="0.01"
            min="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
            className="sm:col-span-2 px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as ExpenseItem['category'])}
            className="sm:col-span-2 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            className="sm:col-span-2 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          />
          <button
            type="submit"
            disabled={submitting || !title.trim() || !amount}
            className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)] font-semibold hover:bg-blue-700 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Save
          </button>
          <input
            type="text"
            maxLength={300}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note..."
            className="sm:col-span-12 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
          />
        </form>
      </section>

      {/* Search, Filter & Transaction History */}
      <section className="rounded-xl border border-slate-200 dark:border-[#263851] bg-white/90 dark:bg-[#14243A]/90 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F4F7FF]">
            Transaction History ({filteredTransactions.length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search transactions..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
              />
            </div>
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-[#263851] bg-slate-100/80 dark:bg-[#090E1C] text-xs">
              {(['all', 'expense', 'income'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  className={`px-2.5 py-1 rounded-md capitalize cursor-pointer ${
                    filterType === t ? 'bg-[#38D9FF] text-[#090E1C] font-semibold shadow-[0_0_16px_rgba(56,217,255,0.24)]' : 'text-slate-600 dark:text-[#8EA6C5]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-[#8EA6C5] py-6 text-center">
            No transactions recorded yet. Add an expense or income entry above.
          </p>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-[#263851]">
            {filteredTransactions.map((item) => {
              const income = isIncomeItem(item);
              const isEditing = editingId === item.id;
              const noteText = cleanNotes(item.notes);

              if (isEditing) {
                return (
                  <div key={item.id} className="py-3.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center text-xs">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={editAmount}
                      onChange={(e) => setEditAmount(e.target.value)}
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                    />
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value as ExpenseItem['category'])}
                      className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      className="sm:col-span-2 px-2 py-1.5 rounded-lg border border-slate-300 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                    />
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Note"
                      className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-[#263851] bg-slate-50 dark:bg-[#090E1C]"
                    />
                    <div className="sm:col-span-1 flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => void saveEdit(item.id)}
                        aria-label="Save edit"
                        className="p-1.5 rounded-lg nx-btn-cyan cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel edit"
                        className="p-1.5 rounded-lg border border-slate-300 dark:border-[#263851] text-slate-500 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              }

              return (
                <div key={item.id} className="py-3.5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        income
                          ? 'bg-[#00D68F]/12 text-[#059669] dark:text-[#00D68F]'
                          : 'bg-rose-500/12 text-[#E11D48] dark:text-[#FF5C70]'
                      }`}
                    >
                      {income ? (
                        <ArrowDownLeft className="w-4 h-4" />
                      ) : (
                        <ArrowUpRight className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-[#F4F7FF] truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-[#8EA6C5] truncate">
                        {item.category} · {item.expenseDate}
                        {noteText ? ` · ${noteText}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`font-mono text-sm font-semibold tabular-nums ${
                        income
                          ? 'text-[#059669] dark:text-[#00D68F]'
                          : 'text-slate-900 dark:text-[#F4F7FF]'
                      }`}
                    >
                      {income ? '+' : '-'}
                      {item.amount.toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEditing(item)}
                      aria-label="Edit transaction"
                      className="text-slate-400 hover:text-[#38D9FF] cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void removeExpense(item.id)}
                      aria-label="Delete transaction"
                      className="text-slate-400 hover:text-[#FF5C70] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
