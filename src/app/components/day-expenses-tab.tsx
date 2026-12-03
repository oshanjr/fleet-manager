"use client";

import { useMemo, useState } from "react";
import {
  addExpenseAction,
  updateExpenseAction,
  deleteExpenseAction,
  addMaintenanceAction,
  updateMaintenanceAction,
  deleteMaintenanceAction,
  upsertTripExpensesAction,
  deleteRouteLogAction,
  addCrewAction,
  updateCrewAction,
  deleteCrewAction,
  addSalaryPaymentAction,
  updateSalaryPaymentAction,
  deleteSalaryPaymentAction,
} from "@/app/actions/fleet";
import {
  Bus,
  CrewMember,
  Employee,
  Expense,
  MaintenanceItem,
  RouteLog,
  SalaryPayment,
  formatLKR,
  downloadCSV,
} from "@/lib/fleet-calc";

const inputCls =
  "mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none";

type ExpenseSource = "other" | "repair" | "trip" | "advance" | "salary";

type UnifiedRow = {
  uid: string;
  source: ExpenseSource;
  sourceLabel: string;
  badgeCls: string;
  recordId: string;
  title: string;
  targetName: string;
  details: string;
  amount: number;
};

export default function DayExpensesTab({
  buses,
  routeLogs,
  maintenanceRecords,
  expenses,
  crewRoster,
  employees,
  salaryPayments,
  expenseCategories,
  todayStr,
  onChanged,
}: {
  buses: Bus[];
  routeLogs: RouteLog[];
  maintenanceRecords: MaintenanceItem[];
  expenses: Expense[];
  crewRoster: CrewMember[];
  employees: Employee[];
  salaryPayments: SalaryPayment[];
  expenseCategories: string[];
  todayStr: string;
  onChanged: () => Promise<void>;
}) {
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [source, setSource] = useState<ExpenseSource>("other");
  const [editing, setEditing] = useState<UnifiedRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Form fields for each expense type
  const [otherForm, setOtherForm] = useState({
    category: expenseCategories[0] || "Other",
    description: "",
    amount: "",
    paidTo: "",
    busId: "",
  });

  const [repairForm, setRepairForm] = useState({
    busId: buses[0]?.id || "",
    serviceType: "",
    vendorName: "",
    cost: "",
    odometerKm: "",
    notes: "",
  });

  const [tripForm, setTripForm] = useState({
    busId: buses[0]?.id || "",
    fuelCost: "",
    roadFees: "",
    standFees: "",
    otherExpenses: "",
    notes: "",
  });

  const [advForm, setAdvForm] = useState({
    employeeId: employees[0]?.id || "",
    employeeName: employees[0]?.name || "",
    role: (employees[0]?.role || "DRIVER") as "DRIVER" | "CONDUCTOR",
    busId: employees[0]?.busId || "",
    dailyWage: "0",
    advanceTaken: "",
    status: "PRESENT" as "PRESENT" | "HALF_DAY" | "ABSENT",
  });

  const [salForm, setSalForm] = useState({
    employeeId: employees[0]?.id || "",
    periodMonth: todayStr.slice(0, 7),
    grossEarned: "0",
    bonus: "0",
    deductions: "0",
    netPaid: "",
    paymentMethod: "Cash",
    notes: "",
  });

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((p) => (p === msg ? "" : p)), 4000);
  };

  const resetForm = () => {
    setEditing(null);
    setError("");
    setOtherForm({
      category: expenseCategories[0] || "Other",
      description: "",
      amount: "",
      paidTo: "",
      busId: "",
    });
    setRepairForm({
      busId: buses[0]?.id || "",
      serviceType: "",
      vendorName: "",
      cost: "",
      odometerKm: "",
      notes: "",
    });
    setTripForm({
      busId: buses[0]?.id || "",
      fuelCost: "",
      roadFees: "",
      standFees: "",
      otherExpenses: "",
      notes: "",
    });
    const firstEmp = employees[0];
    setAdvForm({
      employeeId: firstEmp?.id || "",
      employeeName: firstEmp?.name || "",
      role: firstEmp?.role || "DRIVER",
      busId: firstEmp?.busId || "",
      dailyWage: "0",
      advanceTaken: "",
      status: "PRESENT",
    });
    setSalForm({
      employeeId: firstEmp?.id || "",
      periodMonth: selectedDate.slice(0, 7),
      grossEarned: "0",
      bonus: "0",
      deductions: "0",
      netPaid: "",
      paymentMethod: "Cash",
      notes: "",
    });
  };

  // Build unified day expenses list
  const dayData = useMemo(() => {
    const rows: UnifiedRow[] = [];
    let tripTotal = 0;
    let repairTotal = 0;
    let otherTotal = 0;
    let staffDayTotal = 0;
    let salaryTotal = 0;

    for (const l of routeLogs) {
      if (l.date !== selectedDate) continue;
      const road = l.roadFees ?? l.tollFees;
      const stand = l.standFees ?? 0;
      const other = l.otherExpenses ?? 0;
      const amt = l.fuelCost + road + stand + other;
      if (amt <= 0 && !l.notes) continue;
      tripTotal += amt;
      rows.push({
        uid: `trip-${l.id}`,
        source: "trip",
        sourceLabel: "Trip Cost",
        badgeCls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
        recordId: l.id,
        title: `Fuel ${formatLKR(l.fuelCost)} • Road ${formatLKR(road)} • Stand ${formatLKR(stand)}`,
        targetName: l.busReg,
        details: other > 0 ? `Other: ${formatLKR(other)}${l.notes ? " — " + l.notes : ""}` : l.notes || "—",
        amount: amt,
      });
    }

    for (const m of maintenanceRecords) {
      if (m.date !== selectedDate) continue;
      repairTotal += m.cost;
      rows.push({
        uid: `repair-${m.id}`,
        source: "repair",
        sourceLabel: "Repair / Service",
        badgeCls: "bg-amber-500/15 text-amber-300 border-amber-500/30",
        recordId: m.id,
        title: m.type,
        targetName: m.busReg,
        details: `${m.vendor}${m.notes ? " — " + m.notes : ""}`,
        amount: m.cost,
      });
    }

    for (const e of expenses) {
      if (e.date !== selectedDate) continue;
      otherTotal += e.amount;
      rows.push({
        uid: `other-${e.id}`,
        source: "other",
        sourceLabel: "Other Expense",
        badgeCls: "bg-rose-500/15 text-rose-300 border-rose-500/30",
        recordId: e.id,
        title: `${e.category}: ${e.description}`,
        targetName: e.busReg || "All Buses",
        details: e.paidTo || "—",
        amount: e.amount,
      });
    }

    for (const c of crewRoster) {
      if (c.date !== selectedDate) continue;
      if (c.wage <= 0 && c.advance <= 0) continue;
      const amt = c.advance > 0 ? c.advance : c.wage;
      staffDayTotal += c.wage;
      rows.push({
        uid: `advance-${c.id}`,
        source: "advance",
        sourceLabel: "Staff Pay / Adv",
        badgeCls: "bg-purple-500/15 text-purple-300 border-purple-500/30",
        recordId: c.id,
        title: c.advance > 0 ? `Advance ${formatLKR(c.advance)} (Wage: ${formatLKR(c.wage)})` : `Day Wage: ${formatLKR(c.wage)}`,
        targetName: `${c.name} (${c.role})`,
        details: c.assignedBus,
        amount: amt,
      });
    }

    for (const p of salaryPayments) {
      if (p.paymentDate !== selectedDate) continue;
      salaryTotal += p.netPaid;
      rows.push({
        uid: `salary-${p.id}`,
        source: "salary",
        sourceLabel: "Salary Paid",
        badgeCls: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
        recordId: p.id,
        title: `Salary (${p.periodMonth})`,
        targetName: p.employeeName,
        details: `${p.paymentMethod}${p.notes ? " — " + p.notes : ""}`,
        amount: p.netPaid,
      });
    }

    return {
      rows,
      tripTotal,
      repairTotal,
      otherTotal,
      staffDayTotal,
      salaryTotal,
      grandTotal: tripTotal + repairTotal + otherTotal + salaryTotal,
    };
  }, [selectedDate, routeLogs, maintenanceRecords, expenses, crewRoster, salaryPayments]);

  const handleEditRow = (row: UnifiedRow) => {
    setError("");
    setEditing(row);
    setSource(row.source);

    if (row.source === "other") {
      const e = expenses.find((x) => x.id === row.recordId);
      if (e) {
        setOtherForm({
          category: e.category,
          description: e.description,
          amount: String(e.amount),
          paidTo: e.paidTo,
          busId: e.busId || "",
        });
      }
    } else if (row.source === "repair") {
      const m = maintenanceRecords.find((x) => x.id === row.recordId);
      if (m) {
        setRepairForm({
          busId: m.busId,
          serviceType: m.type,
          vendorName: m.vendor,
          cost: String(m.cost),
          odometerKm: m.odometerKm ? String(m.odometerKm) : "",
          notes: m.notes || "",
        });
      }
    } else if (row.source === "trip") {
      const l = routeLogs.find((x) => x.id === row.recordId);
      if (l) {
        setTripForm({
          busId: l.busId,
          fuelCost: String(l.fuelCost),
          roadFees: String(l.roadFees ?? l.tollFees),
          standFees: String(l.standFees ?? 0),
          otherExpenses: String(l.otherExpenses ?? 0),
          notes: l.notes || "",
        });
      }
    } else if (row.source === "advance") {
      const c = crewRoster.find((x) => x.id === row.recordId);
      if (c) {
        setAdvForm({
          employeeId: c.employeeId || "",
          employeeName: c.name,
          role: c.role,
          busId: c.busId || "",
          dailyWage: String(c.wage),
          advanceTaken: String(c.advance),
          status: (c.status ?? "PRESENT") as "PRESENT" | "HALF_DAY" | "ABSENT",
        });
      }
    } else if (row.source === "salary") {
      const p = salaryPayments.find((x) => x.id === row.recordId);
      if (p) {
        setSalForm({
          employeeId: p.employeeId,
          periodMonth: p.periodMonth,
          grossEarned: String(p.grossEarned),
          bonus: String(p.bonus),
          deductions: String(p.deductions),
          netPaid: String(p.netPaid),
          paymentMethod: p.paymentMethod,
          notes: p.notes,
        });
      }
    }
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDeleteRow = async (row: UnifiedRow) => {
    if (!confirm(`Delete this ${row.sourceLabel} (${formatLKR(row.amount)})?`)) return;
    let res: { success: boolean; error?: string } = { success: false, error: "Unknown type" };
    if (row.source === "other") res = await deleteExpenseAction(row.recordId);
    else if (row.source === "repair") res = await deleteMaintenanceAction(row.recordId);
    else if (row.source === "trip") res = await deleteRouteLogAction(row.recordId);
    else if (row.source === "advance") res = await deleteCrewAction(row.recordId);
    else if (row.source === "salary") res = await deleteSalaryPaymentAction(row.recordId);

    if (!res.success) return alert(res.error || "Failed to delete");
    await onChanged();
    flash("Deleted.");
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");

    let res: { success: boolean; error?: string } = { success: false, error: "Invalid form" };

    if (source === "other") {
      const payload = {
        date: selectedDate,
        category: otherForm.category,
        description: otherForm.description,
        amount: Number(otherForm.amount) || 0,
        paidTo: otherForm.paidTo,
        busId: otherForm.busId || undefined,
      };
      res =
        editing?.source === "other"
          ? await updateExpenseAction(editing.recordId, payload)
          : await addExpenseAction(payload);
    } else if (source === "repair") {
      const payload = {
        busId: repairForm.busId,
        date: selectedDate,
        serviceType: repairForm.serviceType,
        vendorName: repairForm.vendorName,
        cost: Number(repairForm.cost) || 0,
        odometerKm: repairForm.odometerKm,
        notes: repairForm.notes,
      };
      res =
        editing?.source === "repair"
          ? await updateMaintenanceAction(editing.recordId, payload)
          : await addMaintenanceAction(payload);
    } else if (source === "trip") {
      res = await upsertTripExpensesAction({
        busId: tripForm.busId,
        date: selectedDate,
        fuelCost: Number(tripForm.fuelCost) || 0,
        roadFees: Number(tripForm.roadFees) || 0,
        standFees: Number(tripForm.standFees) || 0,
        otherExpenses: Number(tripForm.otherExpenses) || 0,
        notes: tripForm.notes,
      });
    } else if (source === "advance") {
      const payload = {
        employeeId: advForm.employeeId || undefined,
        employeeName: advForm.employeeName,
        role: advForm.role,
        dailyWage: Number(advForm.dailyWage) || 0,
        advanceTaken: Number(advForm.advanceTaken) || 0,
        busId: advForm.busId || undefined,
        date: selectedDate,
        status: advForm.status,
      };
      res =
        editing?.source === "advance"
          ? await updateCrewAction(editing.recordId, payload)
          : await addCrewAction(payload);
    } else if (source === "salary") {
      const payload = {
        employeeId: salForm.employeeId,
        paymentDate: selectedDate,
        periodMonth: salForm.periodMonth,
        grossEarned: Number(salForm.grossEarned) || 0,
        bonus: Number(salForm.bonus) || 0,
        deductions: Number(salForm.deductions) || 0,
        netPaid: Number(salForm.netPaid) || 0,
        paymentMethod: salForm.paymentMethod,
        notes: salForm.notes,
      };
      res =
        editing?.source === "salary"
          ? await updateSalaryPaymentAction(editing.recordId, payload)
          : await addSalaryPaymentAction(payload);
    }

    setSaving(false);
    if (!res.success) return setError(res.error || "Failed to save");
    await onChanged();
    flash(editing ? "Updated! Synced to its section." : "Saved! Automatically added to its section.");
    resetForm();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
        <div>
          <h2 className="text-lg font-bold text-white">💸 All Day Expenses</h2>
          <p className="text-xs text-slate-400">
            Pay, record, and edit every expense for the day in one place — automatically saves to Trips, Repairs, Other Expenses, or Staff Pay.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              setSelectedDate(e.target.value);
              resetForm();
            }}
            className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
          />
          <button
            onClick={() =>
              downloadCSV(`day-expenses-${selectedDate}.csv`, [
                ["Date", "Type", "Bus / Staff", "Item", "Details", "Amount (Rs.)"],
                ...dayData.rows.map((r) => [selectedDate, r.sourceLabel, r.targetName, r.title, r.details, r.amount]),
                ["", "", "", "", "TOTAL", dayData.grandTotal],
              ])
            }
            className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            ⬇ CSV
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          ✓ {notice}
        </div>
      )}

      {/* Inline Unified Expense Entry Form */}
      <div className={`rounded-2xl border p-5 space-y-4 ${editing ? "border-amber-500/40 bg-slate-900" : "border-slate-800 bg-slate-900/60"}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <h3 className="text-sm font-bold text-white">
            {editing ? `Edit ${editing.sourceLabel}` : `Record Expense for ${selectedDate}`}
          </h3>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-700"
            >
              Cancel Edit
            </button>
          )}
        </div>

        {/* Type Selector */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["other", "🧾 Other Expense"],
              ["repair", "🔧 Bus Repair"],
              ["trip", "⛽ Trip Fuel / Road / Stand"],
              ["advance", "💵 Staff Advance / Day Pay"],
              ["salary", "💳 Pay Staff Salary"],
            ] as [ExpenseSource, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              disabled={!!editing && editing.source !== k}
              onClick={() => {
                setSource(k);
                setError("");
              }}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-all disabled:opacity-40 ${
                source === k
                  ? "bg-amber-500 text-slate-950 font-bold"
                  : "border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSave} className="space-y-3">
          {source === "other" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-slate-300">Category</label>
                <select
                  value={otherForm.category}
                  onChange={(e) => setOtherForm({ ...otherForm, category: e.target.value })}
                  className={inputCls}
                >
                  {(expenseCategories.includes(otherForm.category)
                    ? expenseCategories
                    : [...expenseCategories, otherForm.category]
                  ).map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Description *</label>
                <input
                  required
                  value={otherForm.description}
                  onChange={(e) => setOtherForm({ ...otherForm, description: e.target.value })}
                  placeholder="e.g. Depot rent / tyre"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Amount (Rs.) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={otherForm.amount}
                  onChange={(e) => setOtherForm({ ...otherForm, amount: e.target.value })}
                  placeholder="0.00"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Bus (optional)</label>
                <select
                  value={otherForm.busId}
                  onChange={(e) => setOtherForm({ ...otherForm, busId: e.target.value })}
                  className={inputCls}
                >
                  <option value="">All Buses</option>
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.regNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Paid To</label>
                <input
                  value={otherForm.paidTo}
                  onChange={(e) => setOtherForm({ ...otherForm, paidTo: e.target.value })}
                  placeholder="Optional"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {source === "repair" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-slate-300">Bus *</label>
                <select
                  required
                  value={repairForm.busId}
                  onChange={(e) => setRepairForm({ ...repairForm, busId: e.target.value })}
                  className={inputCls}
                >
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.regNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">What Was Done *</label>
                <input
                  required
                  value={repairForm.serviceType}
                  onChange={(e) => setRepairForm({ ...repairForm, serviceType: e.target.value })}
                  placeholder="e.g. Brake pad change"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Garage / Shop</label>
                <input
                  value={repairForm.vendorName}
                  onChange={(e) => setRepairForm({ ...repairForm, vendorName: e.target.value })}
                  placeholder="e.g. Lanka Auto"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Cost (Rs.) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  value={repairForm.cost}
                  onChange={(e) => setRepairForm({ ...repairForm, cost: e.target.value })}
                  placeholder="0.00"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Notes</label>
                <input
                  value={repairForm.notes}
                  onChange={(e) => setRepairForm({ ...repairForm, notes: e.target.value })}
                  placeholder="Optional"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {source === "trip" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-slate-300">Bus *</label>
                <select
                  required
                  value={tripForm.busId}
                  onChange={(e) => setTripForm({ ...tripForm, busId: e.target.value })}
                  className={inputCls}
                >
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.regNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Fuel (Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={tripForm.fuelCost}
                  onChange={(e) => setTripForm({ ...tripForm, fuelCost: e.target.value })}
                  placeholder="0"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Road Fees (Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={tripForm.roadFees}
                  onChange={(e) => setTripForm({ ...tripForm, roadFees: e.target.value })}
                  placeholder="0"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Stand Fees (Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={tripForm.standFees}
                  onChange={(e) => setTripForm({ ...tripForm, standFees: e.target.value })}
                  placeholder="0"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Other Spend (Rs.)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={tripForm.otherExpenses}
                  onChange={(e) => setTripForm({ ...tripForm, otherExpenses: e.target.value })}
                  placeholder="0"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Notes</label>
                <input
                  value={tripForm.notes}
                  onChange={(e) => setTripForm({ ...tripForm, notes: e.target.value })}
                  placeholder="Optional"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {source === "advance" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-slate-300">Staff *</label>
                <select
                  value={advForm.employeeId}
                  onChange={(e) => {
                    const emp = employees.find((x) => x.id === e.target.value);
                    if (emp) {
                      setAdvForm({
                        ...advForm,
                        employeeId: emp.id,
                        employeeName: emp.name,
                        role: emp.role,
                        busId: emp.busId || "",
                      });
                    } else {
                      setAdvForm({ ...advForm, employeeId: "" });
                    }
                  }}
                  className={inputCls}
                >
                  <option value="">-- Custom --</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Name *</label>
                <input
                  required
                  value={advForm.employeeName}
                  onChange={(e) => setAdvForm({ ...advForm, employeeName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Bus</label>
                <select
                  value={advForm.busId}
                  onChange={(e) => setAdvForm({ ...advForm, busId: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Unassigned</option>
                  {buses.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.regNumber}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Day Wage (Rs.)</label>
                <input
                  type="number"
                  min="0"
                  value={advForm.dailyWage}
                  onChange={(e) => setAdvForm({ ...advForm, dailyWage: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Advance Paid (Rs.)</label>
                <input
                  type="number"
                  min="0"
                  value={advForm.advanceTaken}
                  onChange={(e) => setAdvForm({ ...advForm, advanceTaken: e.target.value })}
                  placeholder="0"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          {source === "salary" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-slate-300">Staff *</label>
                <select
                  required
                  value={salForm.employeeId}
                  onChange={(e) => setSalForm({ ...salForm, employeeId: e.target.value })}
                  className={inputCls}
                >
                  <option value="">Select Staff...</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.role})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">For Month *</label>
                <input
                  type="month"
                  required
                  value={salForm.periodMonth}
                  onChange={(e) => setSalForm({ ...salForm, periodMonth: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Amount Paid (Rs.) *</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={salForm.netPaid}
                  onChange={(e) => setSalForm({ ...salForm, netPaid: e.target.value })}
                  placeholder="0.00"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Method</label>
                <select
                  value={salForm.paymentMethod}
                  onChange={(e) => setSalForm({ ...salForm, paymentMethod: e.target.value })}
                  className={inputCls}
                >
                  <option value="Cash">Cash</option>
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="Cheque">Cheque</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-300">Notes</label>
                <input
                  value={salForm.notes}
                  onChange={(e) => setSalForm({ ...salForm, notes: e.target.value })}
                  placeholder="Optional"
                  className={inputCls}
                />
              </div>
            </div>
          )}

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 shadow-md shadow-amber-500/20"
            >
              {saving ? "Saving..." : editing ? "Save Changes" : "Save Expense"}
            </button>
          </div>
        </form>
      </div>

      {/* Day Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-[11px] text-slate-400">Trip Fuel / Road / Stand</div>
          <div className="mt-1 text-lg font-bold text-sky-400">{formatLKR(dayData.tripTotal)}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-[11px] text-slate-400">Bus Repairs</div>
          <div className="mt-1 text-lg font-bold text-amber-400">{formatLKR(dayData.repairTotal)}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-[11px] text-slate-400">Other Expenses</div>
          <div className="mt-1 text-lg font-bold text-rose-400">{formatLKR(dayData.otherTotal)}</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
          <div className="text-[11px] text-slate-400">Salaries Paid Today</div>
          <div className="mt-1 text-lg font-bold text-emerald-400">{formatLKR(dayData.salaryTotal)}</div>
        </div>
        <div className="col-span-2 sm:col-span-1 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4">
          <div className="text-[11px] text-rose-300 font-semibold">Total Day Spend</div>
          <div className="mt-1 text-lg font-extrabold text-white">{formatLKR(dayData.grandTotal)}</div>
        </div>
      </div>

      {/* Unified Day Expenses Table */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
        <h3 className="text-sm font-bold text-white">
          All Expenses on {selectedDate} ({dayData.rows.length})
        </h3>
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider border-b border-slate-800">
              <tr>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Bus / Staff</th>
                <th className="py-3 px-3">Item</th>
                <th className="py-3 px-3">Details</th>
                <th className="py-3 px-3 text-right">Amount</th>
                <th className="py-3 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 text-slate-200">
              {dayData.rows.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No expenses recorded for {selectedDate} yet.
                  </td>
                </tr>
              )}
              {dayData.rows.map((r) => (
                <tr key={r.uid} className="hover:bg-slate-800/40">
                  <td className="py-3 px-3 whitespace-nowrap">
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${r.badgeCls}`}>
                      {r.sourceLabel}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-medium text-white whitespace-nowrap">{r.targetName}</td>
                  <td className="py-3 px-3">{r.title}</td>
                  <td className="py-3 px-3 text-slate-400">{r.details}</td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-rose-300 whitespace-nowrap">
                    {formatLKR(r.amount)}
                  </td>
                  <td className="py-3 px-3 text-right whitespace-nowrap space-x-1.5">
                    <button
                      onClick={() => handleEditRow(r)}
                      className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-amber-400 hover:bg-slate-700"
                    >
                      ✏️ Edit
                    </button>
                    <button
                      onClick={() => handleDeleteRow(r)}
                      className="rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-semibold text-rose-400 hover:bg-rose-500/20"
                    >
                      🗑️ Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
