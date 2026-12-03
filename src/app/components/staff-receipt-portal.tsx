"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { logoutAction } from "@/app/actions/auth";
import { getStaffPortalDataAction, saveStaffReceiptAction } from "@/app/actions/fleet";
import { SessionUser } from "@/lib/auth";
import { todayLK } from "@/lib/dates";
import { formatLKR } from "@/lib/fleet-calc";

const inputCls =
  "mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none";

interface StaffOption {
  id: string;
  name: string;
  role: "DRIVER" | "CONDUCTOR";
  busId: string | null;
  salaryType: "PER_TURN" | "DAILY" | "MONTHLY";
  baseSalary: number;
  fullTurnBonus: number;
}

interface StaffReceipt {
  id: string;
  date: string;
  turnCollections: number[];
  totalCollection: number;
  fuelCost: number;
  driverId: string;
  conductorId: string;
  driverPay: number;
  conductorPay: number;
  standFees: number;
  roadFees: number;
  otherExpenses: number;
  notes: string;
}

export default function StaffReceiptPortal({ initialUser }: { initialUser: SessionUser }) {
  const router = useRouter();
  const todayStr = todayLK();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);

  const [employee, setEmployee] = useState<{
    id: string;
    name: string;
    role: string;
    phone: string;
  } | null>(null);
  const [bus, setBus] = useState<{
    id: string;
    regNumber: string;
    route: string;
    turnsPerDay: number;
  } | null>(null);
  const [receipts, setReceipts] = useState<StaffReceipt[]>([]);
  const [drivers, setDrivers] = useState<StaffOption[]>([]);
  const [conductors, setConductors] = useState<StaffOption[]>([]);

  // Receipt form state
  const [date, setDate] = useState(todayStr);
  const [turns, setTurns] = useState<string[]>(["", "", "", "", "", ""]);
  const [fuelCost, setFuelCost] = useState("");
  const [driverId, setDriverId] = useState("");
  const [conductorId, setConductorId] = useState("");
  const [driverPay, setDriverPay] = useState("");
  const [conductorPay, setConductorPay] = useState("");
  const [standFees, setStandFees] = useState(""); // T. Keeper
  const [roadFees, setRoadFees] = useState("");
  const [otherExpenses, setOtherExpenses] = useState("");
  const [notes, setNotes] = useState("");

  const makeBlankTurns = (count: number) =>
    Array.from({ length: Math.max(2, count) }, () => "");

  const loadPortal = async () => {
    setLoading(true);
    const res = await getStaffPortalDataAction();
    setLoading(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    setEmployee(res.data.employee);
    setBus(res.data.bus);
    setDrivers(res.data.drivers);
    setConductors(res.data.conductors);
    setReceipts(res.data.receipts);

    const busId = res.data.bus?.id;
    const assignedDriver = res.data.drivers.find((d) => d.busId === busId);
    const assignedConductor = res.data.conductors.find((c) => c.busId === busId);

    const targetLen = Math.max(res.data.bus?.turnsPerDay ?? 6, 2);
    const todayRec = res.data.receipts.find((r) => r.date === date);
    if (todayRec) {
      fillFormFromReceipt(todayRec, targetLen, assignedDriver?.id || "", assignedConductor?.id || "");
    } else {
      setTurns(makeBlankTurns(targetLen));
      setDriverId(assignedDriver?.id || "");
      setConductorId(assignedConductor?.id || "");
    }
  };

  useEffect(() => {
    loadPortal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fillFormFromReceipt = (
    r: StaffReceipt,
    minTurns = 2,
    fallbackDriverId?: string,
    fallbackConductorId?: string
  ) => {
    setDate(r.date);
    const len = Math.max(r.turnCollections.length, minTurns);
    const arr = Array.from({ length: len }, (_, i) =>
      r.turnCollections[i] !== undefined ? String(r.turnCollections[i]) : ""
    );
    setTurns(arr);
    setFuelCost(r.fuelCost ? String(r.fuelCost) : "");
    setDriverId(
      r.driverId || fallbackDriverId || drivers.find((d) => d.busId === bus?.id)?.id || ""
    );
    setConductorId(
      r.conductorId || fallbackConductorId || conductors.find((c) => c.busId === bus?.id)?.id || ""
    );
    setDriverPay(r.driverPay ? String(r.driverPay) : "");
    setConductorPay(r.conductorPay ? String(r.conductorPay) : "");
    setStandFees(r.standFees ? String(r.standFees) : "");
    setRoadFees(r.roadFees ? String(r.roadFees) : "");
    setOtherExpenses(r.otherExpenses ? String(r.otherExpenses) : "");
    setNotes(r.notes || "");
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleDateChange = (newDate: string) => {
    setDate(newDate);
    const existing = receipts.find((r) => r.date === newDate);
    const targetLen = Math.max(bus?.turnsPerDay ?? 6, 2);
    if (existing) {
      fillFormFromReceipt(existing, targetLen);
    } else {
      setTurns(makeBlankTurns(targetLen));
      setFuelCost("");
      setDriverId(drivers.find((d) => d.busId === bus?.id)?.id || "");
      setConductorId(conductors.find((c) => c.busId === bus?.id)?.id || "");
      setDriverPay("");
      setConductorPay("");
      setStandFees("");
      setRoadFees("");
      setOtherExpenses("");
      setNotes("");
    }
  };

  const totals = useMemo(() => {
    const cashIn = turns.reduce((s, v) => s + (Number(v) || 0), 0);
    const diesel = Number(fuelCost) || 0;
    const drv = Number(driverPay) || 0;
    const cond = Number(conductorPay) || 0;
    const tk = Number(standFees) || 0;
    const road = Number(roadFees) || 0;
    const other = Number(otherExpenses) || 0;
    const totalExp = diesel + drv + cond + tk + road + other;
    const balance = cashIn - totalExp;
    return { cashIn, totalExp, balance };
  }, [turns, fuelCost, driverPay, conductorPay, standFees, roadFees, otherExpenses]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const res = await saveStaffReceiptAction({
      date,
      turnCollections: turns.map((v) => Number(v) || 0),
      fuelCost: Number(fuelCost) || 0,
      driverId: driverId || undefined,
      conductorId: conductorId || undefined,
      driverPay: Number(driverPay) || 0,
      conductorPay: Number(conductorPay) || 0,
      standFees: Number(standFees) || 0,
      roadFees: Number(roadFees) || 0,
      otherExpenses: Number(otherExpenses) || 0,
      notes,
    });
    setSaving(false);
    if (!res.success) {
      setError(res.error);
      return;
    }
    await loadPortal();
    setNotice(`Receipt saved for ${date}!`);
    setTimeout(() => setNotice(""), 4000);
  };

  const handleLogout = async () => {
    await logoutAction();
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur-md px-4 py-3">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-white">Bus Daily Receipt</h1>
            <p className="text-xs text-slate-400">
              {employee?.name || initialUser.name} ({employee?.role || initialUser.crewRole}) •{" "}
              <span className="text-amber-400 font-mono">
                {bus ? `${bus.regNumber} — ${bus.route}` : "No Bus Assigned"}
              </span>
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
          >
            Log Out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl p-4 space-y-6">
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-400">Loading your bus details...</div>
        ) : !bus ? (
          <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6 text-center space-y-2">
            <div className="text-base font-bold text-amber-300">No Bus Assigned</div>
            <p className="text-xs text-slate-300">
              Your account is active, but no bus is assigned to you yet. Please ask the owner to assign your bus in <strong>Staff &amp; Salaries</strong>.
            </p>
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
                {error}
              </div>
            )}
            {notice && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300">
                ✓ {notice}
              </div>
            )}

            {/* Printed Receipt Style Entry Form */}
            <form
              onSubmit={handleSave}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5 space-y-5 shadow-xl"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="text-xs text-slate-400">Bus No. / Route</div>
                  <div className="text-lg font-extrabold text-amber-400 font-mono">
                    {bus.regNumber}{" "}
                    <span className="text-xs font-sans font-normal text-slate-300">({bus.route})</span>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-300">Date</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => handleDateChange(e.target.value)}
                    className="mt-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              {/* Turn Collections */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white">Turn Cash Collections (Rs.)</h2>
                  <button
                    type="button"
                    onClick={() => setTurns((t) => [...t, ""])}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-amber-400 hover:bg-slate-700"
                  >
                    + Add Turn
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {turns.map((val, idx) => (
                    <div key={idx}>
                      <label className="text-xs text-slate-400">Turn {idx + 1}</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={val}
                        onChange={(e) => {
                          const next = [...turns];
                          next[idx] = e.target.value;
                          setTurns(next);
                        }}
                        placeholder="0"
                        className={inputCls}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-bold">
                  <span className="text-emerald-300">Total Cash In</span>
                  <span className="font-mono text-white">{formatLKR(totals.cashIn)}</span>
                </div>
              </div>

              {/* Expenses matching Receipt */}
              <div className="space-y-3 border-t border-slate-800 pt-4">
                <h2 className="text-sm font-bold text-white">Day Expenses (Rs.)</h2>

                {/* Auto-selected Assigned Driver & Conductor */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-300 font-semibold">Driver (Assigned)</label>
                    <select
                      value={driverId}
                      onChange={(e) => setDriverId(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">-- Select Driver --</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} {d.busId === bus.id ? "★" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-semibold">Conductor (Assigned)</label>
                    <select
                      value={conductorId}
                      onChange={(e) => setConductorId(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">-- Select Conductor --</option>
                      {conductors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.busId === bus.id ? "★" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-300 font-semibold">Diesel</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={fuelCost}
                      onChange={(e) => setFuelCost(e.target.value)}
                      placeholder="0"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-semibold">Driver</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={driverPay}
                      onChange={(e) => setDriverPay(e.target.value)}
                      placeholder="0"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-semibold">Conductor</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={conductorPay}
                      onChange={(e) => setConductorPay(e.target.value)}
                      placeholder="0"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-semibold">T. Keeper / Stand</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={standFees}
                      onChange={(e) => setStandFees(e.target.value)}
                      placeholder="0"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-semibold">Road Fees</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={roadFees}
                      onChange={(e) => setRoadFees(e.target.value)}
                      placeholder="0"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-300 font-semibold">Other Exe</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={otherExpenses}
                      onChange={(e) => setOtherExpenses(e.target.value)}
                      placeholder="0"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-slate-400">Notes (optional)</label>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional remarks..."
                    className={inputCls}
                  />
                </div>
              </div>

              {/* Balance Summary */}
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 space-y-2 text-sm">
                <div className="flex justify-between text-slate-400 text-xs">
                  <span>Total Cash In:</span>
                  <span className="font-mono text-emerald-400">{formatLKR(totals.cashIn)}</span>
                </div>
                <div className="flex justify-between text-slate-400 text-xs">
                  <span>Total Expenses:</span>
                  <span className="font-mono text-rose-400">-{formatLKR(totals.totalExp)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-800 pt-2 text-base font-extrabold">
                  <span className="text-white">Balance:</span>
                  <span className={`font-mono ${totals.balance >= 0 ? "text-amber-400" : "text-rose-400"}`}>
                    {formatLKR(totals.balance)}
                  </span>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-amber-500 py-3.5 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50 shadow-lg shadow-amber-500/20"
              >
                {saving ? "Saving Receipt..." : `Save Receipt (${date})`}
              </button>
            </form>

            {/* Recent Receipts for Assigned Bus */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
              <h3 className="text-sm font-bold text-white">Recent Receipts — {bus.regNumber}</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 px-3 text-right">Total</th>
                      <th className="py-2 px-3 text-right">Diesel</th>
                      <th className="py-2 px-3 text-right">Staff/Other</th>
                      <th className="py-2 px-3 text-right">Balance</th>
                      <th className="py-2 pl-3 text-right">Edit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {receipts.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500">
                          No receipts entered yet.
                        </td>
                      </tr>
                    ) : (
                      receipts.map((r) => {
                        const otherExp =
                          r.driverPay + r.conductorPay + r.standFees + r.roadFees + r.otherExpenses;
                        const bal = r.totalCollection - (r.fuelCost + otherExp);
                        return (
                          <tr key={r.id} className="hover:bg-slate-800/30">
                            <td className="py-2.5 pr-3 font-mono text-slate-300">{r.date}</td>
                            <td className="py-2.5 px-3 text-right font-semibold text-emerald-400">
                              {formatLKR(r.totalCollection)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-rose-300">
                              {formatLKR(r.fuelCost)}
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-300">
                              {formatLKR(otherExp)}
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-amber-400">
                              {formatLKR(bal)}
                            </td>
                            <td className="py-2.5 pl-3 text-right">
                              <button
                                onClick={() => fillFormFromReceipt(r)}
                                className="rounded bg-slate-800 px-2 py-1 text-amber-400 hover:bg-slate-700"
                              >
                                Edit
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
