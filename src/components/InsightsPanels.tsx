"use client";

import { useState } from "react";
import {
  ArrowRight,
  BarChart3,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  computeSplits,
  formatMoney,
  type SummaryStats,
} from "@/lib/audit";
import type { PolicyConfig, QAResponse, Receipt } from "@/lib/types";

interface InsightsPanelsProps {
  receipts: Receipt[];
  targetCurrency: string;
  summary: SummaryStats;
  policy: PolicyConfig;
  people: string[];
  excludeDuplicates: boolean;
  onPolicyChange: (policy: PolicyConfig) => void;
  onPeopleChange: (people: string[]) => void;
  onUpdateReceipt: (id: string, field: keyof Receipt, value: unknown) => void;
  onJumpToReceipt: (id: string) => void;
}

const SAMPLE_QUESTIONS = [
  "How much did we spend in total and by category?",
  "Which receipts have issues or policy violations?",
  "How much did we spend on Meals?",
  "Which receipt cost the most?",
];

export function InsightsPanels({
  receipts,
  targetCurrency,
  summary,
  policy,
  people,
  excludeDuplicates,
  onPolicyChange,
  onPeopleChange,
  onUpdateReceipt,
  onJumpToReceipt,
}: InsightsPanelsProps) {
  const [tab, setTab] = useState<"qa" | "analytics" | "split">("qa");
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const [qaHistory, setQaHistory] = useState<{ q: string; res: QAResponse }[]>([]);
  const [newPerson, setNewPerson] = useState("");

  const receiptMap = new Map(receipts.map((r) => [r.id, r]));
  const split = computeSplits(receipts, people, excludeDuplicates);

  async function submitQuestion(qText: string) {
    const trimmed = qText.trim();
    if (!trimmed || asking) return;
    setAsking(true);
    setQaError(null);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: trimmed,
          receipts: receipts.map(({ previewDataUrl: _omit, ...rest }) => rest),
          targetCurrency,
          policy,
          excludeDuplicates,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to answer question");
      setQaHistory((prev) => [{ q: trimmed, res: data as QAResponse }, ...prev]);
      setQuestion("");
    } catch (err) {
      setQaError(err instanceof Error ? err.message : "Failed to ask question");
    } finally {
      setAsking(false);
    }
  }

  function addPerson() {
    const clean = newPerson.trim();
    if (!clean || people.includes(clean)) return;
    onPeopleChange([...people, clean]);
    setNewPerson("");
  }

  function removePerson(name: string) {
    if (people.length <= 1) return;
    onPeopleChange(people.filter((p) => p !== name));
  }

  const maxCat = Math.max(...summary.byCategory.map((c) => c.amount), 1);
  const maxWeek = Math.max(...summary.byWeek.map((w) => w.amount), 1);

  return (
    <section className="rounded-xl border border-slate-200 bg-white shadow-xs print:hidden">
      {/* Tabs */}
      <div className="flex flex-wrap border-b border-slate-200 px-2 pt-2">
        <button
          type="button"
          onClick={() => setTab("qa")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            tab === "qa"
              ? "border-slate-900 text-slate-900"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          Ask Spending Q&A
        </button>
        <button
          type="button"
          onClick={() => setTab("analytics")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            tab === "analytics"
              ? "border-slate-900 text-slate-900"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <BarChart3 className="h-4 w-4" />
          Charts & Policy
        </button>
        <button
          type="button"
          onClick={() => setTab("split")}
          className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition ${
            tab === "split"
              ? "border-slate-900 text-slate-900"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          <Users className="h-4 w-4" />
          Split Costs
        </button>
      </div>

      <div className="p-4">
        {/* Q&A TAB */}
        {tab === "qa" && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitQuestion(question);
              }}
              className="flex gap-2"
            >
              <input
                id="qa-question-input"
                name="qaQuestion"
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder='Ask anything, e.g. "How much did we spend on lodging?"'
                className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
              <button
                type="submit"
                disabled={asking || !question.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
                {asking ? "Checking..." : "Ask"}
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_QUESTIONS.map((sq) => (
                <button
                  key={sq}
                  type="button"
                  disabled={asking || receipts.length === 0}
                  onClick={() => submitQuestion(sq)}
                  className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                >
                  {sq}
                </button>
              ))}
            </div>

            {qaError && (
              <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
                {qaError}
              </div>
            )}

            {qaHistory.length > 0 && (
              <div className="space-y-3">
                {qaHistory.map((item, idx) => (
                  <div key={idx} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                    <div className="text-xs font-semibold text-slate-500">Q: {item.q}</div>
                    <p className="mt-1.5 whitespace-pre-line text-sm text-slate-900">
                      {item.res.answer}
                    </p>

                    {item.res.breakdown.length > 0 && (
                      <div className="mt-3 space-y-1">
                        {item.res.breakdown.map((b, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => onJumpToReceipt(b.receiptId)}
                            className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs hover:border-blue-400 hover:bg-blue-50"
                          >
                            <span className="flex items-center gap-2">
                              <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-white">
                                {b.receiptId}
                              </span>
                              <span className="text-slate-700">{b.label}</span>
                            </span>
                            <span className="font-mono font-semibold text-slate-900">
                              {b.amount}
                            </span>
                          </button>
                        ))}
                        {item.res.verifiedCitedTotal !== null &&
                          item.res.verifiedCitedTotal !== undefined && (
                            <div className="flex items-center justify-between rounded-md bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-800">
                              <span>
                                Verified sum ({item.res.citedReceiptIds.length} cited receipt
                                {item.res.citedReceiptIds.length === 1 ? "" : "s"})
                              </span>
                              <span className="font-mono">
                                {formatMoney(item.res.verifiedCitedTotal, targetCurrency)}
                              </span>
                            </div>
                          )}
                      </div>
                    )}

                    {item.res.citedReceiptIds.length > 0 && item.res.breakdown.length === 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {item.res.citedReceiptIds.map((id) => {
                          const r = receiptMap.get(id);
                          return (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onJumpToReceipt(id)}
                              className="rounded-md bg-white px-2 py-1 text-xs font-medium text-blue-700 ring-1 ring-blue-200 hover:bg-blue-50"
                            >
                              {id} · {r?.merchant || r?.fileName || "View receipt"}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ANALYTICS & POLICY TAB */}
        {tab === "analytics" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* By Category */}
            <div>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Spending by Category ({targetCurrency})
              </h2>
              {summary.byCategory.length === 0 ? (
                <p className="text-xs text-slate-400">No converted receipts yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {summary.byCategory.map((c) => (
                    <div key={c.category}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {c.category} ({c.count})
                        </span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatMoney(c.amount, targetCurrency)}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-slate-900"
                          style={{ width: `${Math.max(4, (c.amount / maxCat) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* By Week */}
            <div>
              <h2 className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Spending by Week ({targetCurrency})
              </h2>
              {summary.byWeek.length === 0 ? (
                <p className="text-xs text-slate-400">No dated receipts yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {summary.byWeek.map((w) => (
                    <div key={w.week}>
                      <div className="mb-1 flex justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {w.week} ({w.count})
                        </span>
                        <span className="font-mono font-semibold text-slate-900">
                          {formatMoney(w.amount, targetCurrency)}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-600"
                          style={{ width: `${Math.max(4, (w.amount / maxWeek) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Spending Policy Controls */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
              <div className="mb-3 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Spending Policy Rules
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
                  <input
                    id="policy-enabled"
                    name="policyEnabled"
                    type="checkbox"
                    checked={policy.enabled}
                    onChange={(e) =>
                      onPolicyChange({ ...policy, enabled: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  Active
                </label>
              </div>

              <div className="space-y-2.5 text-xs">
                <label className="block">
                  <span className="text-slate-600">Max per Meal ({targetCurrency})</span>
                  <input
                    id="policy-max-meal"
                    name="policyMaxMeal"
                    type="number"
                    min={0}
                    step="any"
                    value={policy.maxMealAmount ?? ""}
                    placeholder="No limit"
                    onChange={(e) =>
                      onPolicyChange({
                        ...policy,
                        maxMealAmount: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                  />
                </label>

                <label className="block">
                  <span className="text-slate-600">Max Single Receipt ({targetCurrency})</span>
                  <input
                    id="policy-max-single"
                    name="policyMaxSingle"
                    type="number"
                    min={0}
                    step="any"
                    value={policy.maxSingleExpense ?? ""}
                    placeholder="No limit"
                    onChange={(e) =>
                      onPolicyChange({
                        ...policy,
                        maxSingleExpense: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                    className="mt-1 w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                  />
                </label>

                <label className="flex cursor-pointer items-center gap-2 pt-1 text-slate-700">
                  <input
                    id="policy-block-alcohol"
                    name="policyBlockAlcohol"
                    type="checkbox"
                    checked={policy.blockAlcohol}
                    onChange={(e) =>
                      onPolicyChange({ ...policy, blockAlcohol: e.target.checked })
                    }
                    className="rounded border-slate-300"
                  />
                  Flag receipts containing alcohol
                </label>
              </div>
            </div>
          </div>
        )}

        {/* SPLIT COSTS TAB */}
        {tab === "split" && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Trip / Team Members
              </h2>
              <div className="mb-3 flex flex-wrap gap-1.5">
                {people.map((p) => (
                  <span
                    key={p}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-800"
                  >
                    {p}
                    {people.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove ${p}`}
                        onClick={() => removePerson(p)}
                        className="text-slate-500 hover:text-rose-600"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  id="split-new-person"
                  name="splitNewPerson"
                  type="text"
                  value={newPerson}
                  onChange={(e) => setNewPerson(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addPerson();
                    }
                  }}
                  placeholder="Add person name..."
                  className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
                <button
                  type="button"
                  onClick={addPerson}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>

              <div className="mt-4 overflow-hidden rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-2 font-medium">Member</th>
                      <th className="px-3 py-2 font-medium">Paid</th>
                      <th className="px-3 py-2 font-medium">Share</th>
                      <th className="px-3 py-2 font-medium">Net Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {split.balances.map((b) => (
                      <tr key={b.person}>
                        <td className="px-3 py-2 font-medium text-slate-800">{b.person}</td>
                        <td className="px-3 py-2 font-mono">{formatMoney(b.paid, targetCurrency)}</td>
                        <td className="px-3 py-2 font-mono">
                          {formatMoney(b.share, targetCurrency)}
                        </td>
                        <td
                          className={`px-3 py-2 font-mono font-semibold ${
                            b.net > 0.01
                              ? "text-emerald-700"
                              : b.net < -0.01
                                ? "text-rose-700"
                                : "text-slate-500"
                          }`}
                        >
                          {b.net > 0 ? "+" : ""}
                          {formatMoney(b.net, targetCurrency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                Who Owes Whom
              </h2>
              <p className="mb-3 text-xs text-slate-500">
                Assign &ldquo;Paid By&rdquo; on each receipt below to calculate exact reimbursements.
              </p>
              {split.settlements.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                  Everyone is settled up (or add more members / receipts).
                </div>
              ) : (
                <ul className="space-y-2">
                  {split.settlements.map((s, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
                    >
                      <span className="flex items-center gap-2 font-medium text-slate-800">
                        <span>{s.from}</span>
                        <ArrowRight className="h-4 w-4 text-slate-400" />
                        <span>{s.to}</span>
                      </span>
                      <span className="font-mono font-bold text-emerald-700">
                        {formatMoney(s.amount, targetCurrency)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}

              {receipts.some((r) => r.fx) && (
                <div className="mt-4 border-t border-slate-200 pt-3">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                    Per-Receipt Participants (click to toggle who shares)
                  </div>
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                    {receipts
                      .filter((r) => r.fx)
                      .map((r) => {
                        const activeMembers =
                          r.splitAmong && r.splitAmong.length > 0
                            ? r.splitAmong.filter((p) => people.includes(p))
                            : people;
                        const effective = activeMembers.length > 0 ? activeMembers : people;
                        return (
                          <div
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                          >
                            <span className="truncate font-medium text-slate-700">
                              <span className="mr-1.5 font-mono text-[10px] text-slate-500">
                                {r.id}
                              </span>
                              {r.merchant ?? r.fileName}
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {people.map((member) => {
                                const selected = effective.includes(member);
                                return (
                                  <button
                                    key={member}
                                    type="button"
                                    onClick={() => {
                                      const next = selected
                                        ? effective.filter((m) => m !== member)
                                        : [...effective, member];
                                      if (next.length === 0) return;
                                      onUpdateReceipt(
                                        r.id,
                                        "splitAmong",
                                        next.length === people.length ? [] : next
                                      );
                                    }}
                                    className={`rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
                                      selected
                                        ? "bg-slate-900 text-white"
                                        : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                                    }`}
                                  >
                                    {member}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
