"use client";

import {
    AlertTriangle,
    Calendar,
    CheckCircle2,
    FileText,
    Printer,
    Save,
    ShieldCheck,
    Sparkles,
    UserRound,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { BackLink } from "@/components/ui/back-link";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useLanguage } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

type PeriodKey = "all" | "30d" | "6m";

interface BilingualText {
    en: string;
    id: string;
}

interface StrategySummary {
    slug: string;
    title: BilingualText;
    category: string;
    helpfulCount: number;
    limitedCount: number;
    total: number;
    effectivenessRate: number;
    latestNote: string | null;
    lastTriedAt: string;
}

interface RecentPlanItem {
    id: string;
    barrierCategory: string;
    barrierTitle: string;
    interventionSlug: string;
    interventionTitle: BilingualText;
    status: "PLANNED" | "TRYING" | "COMPLETED";
    reflectionResult: "VERY_HELPFUL" | "HELPFUL" | "SOME_CHANGE" | "NOT_HELPFUL" | null;
    reflectionReason: string | null;
    reflectionNote: string | null;
    teacherName: string | null;
    createdAt: string;
    reflectedAt: string | null;
}

interface HandoverNoteData {
    id: string;
    academicPeriod: string;
    note: string;
    updatedAt: string;
    authorName: string | null;
}

interface HandoverReportData {
    student: {
        id: string;
        name: string;
        className: string | null;
    };
    generatedBy: string;
    generatedAt: string;
    summary: {
        totalPlans: number;
        completedPlans: number;
        helpfulCount: number;
        limitedCount: number;
        successRate: number | null;
    };
    topBarriers: { title: string; category: string; count: number }[];
    effectiveStrategies: StrategySummary[];
    ineffectiveStrategies: StrategySummary[];
    recentPlans: RecentPlanItem[];
    handoverNote: HandoverNoteData | null;
}

function getFromDateIso(period: PeriodKey): string | null {
    if (period === "all") return null;
    const now = new Date();
    if (period === "30d") {
        now.setDate(now.getDate() - 30);
    } else {
        now.setMonth(now.getMonth() - 6);
    }
    return now.toISOString();
}

export function StudentHandoverReport({ id }: { id: string }) {
    const { locale, t } = useLanguage();
    const h = t.handover;

    const [period, setPeriod] = useState<PeriodKey>("all");
    const [report, setReport] = useState<HandoverReportData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const [academicPeriod, setAcademicPeriod] = useState("");
    const [note, setNote] = useState("");
    const [saving, setSaving] = useState(false);

    const dateFormatter = useMemo(
        () =>
            new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
                day: "numeric",
                month: "short",
                year: "numeric",
            }),
        [locale],
    );

    const loadReport = useCallback(
        async (selectedPeriod: PeriodKey) => {
            setLoading(true);
            setError(null);
            try {
                const from = getFromDateIso(selectedPeriod);
                const query = from ? `?from=${encodeURIComponent(from)}` : "";
                const data = await api<HandoverReportData>(`/students/${id}/handover${query}`);
                setReport(data);
                setAcademicPeriod(data.handoverNote?.academicPeriod ?? "");
                setNote(data.handoverNote?.note ?? "");
            } catch {
                setError(h.loadError);
            } finally {
                setLoading(false);
            }
        },
        [id, h.loadError],
    );

    useEffect(() => {
        loadReport(period);
    }, [loadReport, period]);

    const handleSaveNote = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const saved = await api<HandoverNoteData>(`/students/${id}/handover-note`, {
                method: "PUT",
                body: JSON.stringify({ academicPeriod, note }),
            });
            setReport((prev) => (prev ? { ...prev, handoverNote: saved } : prev));
            toast.success(h.noteSaved);
        } catch {
            toast.error(h.noteSaveError);
        } finally {
            setSaving(false);
        }
    };

    const formatOutcome = (plan: RecentPlanItem) => {
        if (plan.status === "COMPLETED" && plan.reflectionResult) {
            switch (plan.reflectionResult) {
                case "VERY_HELPFUL":
                    return { label: h.resultVeryHelpful, tone: "bg-primary-soft text-primary-strong" };
                case "HELPFUL":
                    return { label: h.resultHelpful, tone: "bg-primary-soft text-primary-strong" };
                case "SOME_CHANGE":
                    return { label: h.resultSomeChange, tone: "bg-accent-soft text-[#9a5612]" };
                case "NOT_HELPFUL":
                    return { label: h.resultNotHelpful, tone: "bg-[#fbe9e7] text-danger" };
            }
        }
        if (plan.status === "TRYING") {
            return { label: h.statusTrying, tone: "bg-sky-soft text-sky" };
        }
        return { label: h.statusPlanned, tone: "bg-surface-2 text-muted" };
    };

    const periodOptions: { key: PeriodKey; label: string }[] = [
        { key: "all", label: h.periodAll },
        { key: "30d", label: h.period30Days },
        { key: "6m", label: h.periodSemester },
    ];

    if (loading && !report) {
        return (
            <div className="mx-auto w-full max-w-4xl space-y-6">
                <div className="h-10 w-48 animate-pulse rounded-full bg-surface-2" />
                <div className="h-[520px] animate-pulse rounded-card bg-surface-2" />
            </div>
        );
    }

    if (error || !report) {
        return (
            <div className="mx-auto w-full max-w-4xl space-y-6">
                <BackLink href={`/students/${id}`} label={h.backToProfile} />
                <Card className="p-8 text-center">
                    <p className="text-muted">{error ?? h.loadError}</p>
                </Card>
            </div>
        );
    }

    const activePeriodLabel = periodOptions.find((o) => o.key === period)?.label ?? h.periodAll;

    return (
        <div className="mx-auto w-full max-w-4xl space-y-6 print:max-w-none print:space-y-0">
            {/* Screen-only toolbar */}
            <div className="space-y-4 print:hidden">
                <BackLink href={`/students/${id}`} label={h.backToProfile} />

                <div className="flex flex-col gap-3 rounded-card border border-white/60 p-4 glass sm:flex-row sm:items-center sm:justify-between sm:p-5">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted mr-1">
                            <Calendar size={14} aria-hidden="true" />
                            {h.periodLabel}:
                        </span>
                        {periodOptions.map((opt) => (
                            <button
                                key={opt.key}
                                type="button"
                                onClick={() => setPeriod(opt.key)}
                                className={cn(
                                    "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                                    period === opt.key
                                        ? "bg-primary text-white shadow-soft"
                                        : "bg-surface-2 text-muted hover:text-foreground",
                                )}
                            >
                                {opt.label}
                            </button>
                        ))}
                    </div>

                    <Button
                        type="button"
                        onClick={() => window.print()}
                        className="w-full sm:w-auto shrink-0"
                        size="sm"
                    >
                        <Printer size={16} aria-hidden="true" />
                        <span>{h.printBtn}</span>
                    </Button>
                </div>
            </div>

            {/* Printable A4 Report Sheet */}
            <article className="rounded-card border border-line bg-surface p-6 shadow-soft sm:p-10 space-y-7 print:rounded-none print:border-0 print:p-0 print:shadow-none print:space-y-5">
                {/* Report Header */}
                <header className="border-b border-line pb-5 space-y-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div className="space-y-1">
                            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-primary-strong">
                                <FileText size={15} aria-hidden="true" />
                                <span>INKLUSA</span>
                            </div>
                            <h1 className="text-2xl font-bold text-foreground sm:text-3xl print:text-2xl">{h.title}</h1>
                            <p className="text-sm text-muted">{h.subtitle}</p>
                        </div>

                        <div className="rounded-2xl bg-surface-2 px-4 py-3 text-sm sm:min-w-[230px] print:border print:border-line">
                            <div className="flex items-center gap-2 font-bold text-foreground">
                                <UserRound size={16} className="text-primary-strong shrink-0" aria-hidden="true" />
                                <span className="truncate">{report.student.name}</span>
                            </div>
                            <dl className="mt-1.5 space-y-0.5 text-xs text-muted">
                                {report.student.className && (
                                    <div className="flex justify-between gap-2">
                                        <dt>{h.classLabel}:</dt>
                                        <dd className="font-semibold text-foreground">{report.student.className}</dd>
                                    </div>
                                )}
                                <div className="flex justify-between gap-2">
                                    <dt>{h.periodLabel}:</dt>
                                    <dd className="font-semibold text-foreground">
                                        {academicPeriod.trim() || activePeriodLabel}
                                    </dd>
                                </div>
                                <div className="flex justify-between gap-2">
                                    <dt>{h.preparedBy}:</dt>
                                    <dd className="font-semibold text-foreground truncate">{report.generatedBy}</dd>
                                </div>
                                <div className="flex justify-between gap-2">
                                    <dt>{h.printedOn}:</dt>
                                    <dd className="font-semibold text-foreground">
                                        {dateFormatter.format(new Date(report.generatedAt))}
                                    </dd>
                                </div>
                            </dl>
                        </div>
                    </div>

                    <div className="flex items-start gap-2.5 rounded-xl bg-primary-soft/60 px-3.5 py-2.5 text-xs text-primary-strong print:border print:border-primary/20">
                        <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                        <p>{h.disclaimer}</p>
                    </div>
                </header>

                {/* KPI Summary Strip */}
                <section className="grid grid-cols-3 gap-3 sm:gap-4 print-avoid-break">
                    <div className="rounded-2xl border border-line bg-surface-2/60 p-4 text-center">
                        <p className="text-xs font-medium text-muted">{h.totalPlans}</p>
                        <p className="mt-1 text-2xl font-bold text-foreground sm:text-3xl">
                            {report.summary.totalPlans}
                        </p>
                    </div>
                    <div className="rounded-2xl border border-line bg-surface-2/60 p-4 text-center">
                        <p className="text-xs font-medium text-muted">{h.completedReflections}</p>
                        <p className="mt-1 text-2xl font-bold text-foreground sm:text-3xl">
                            {report.summary.completedPlans}
                        </p>
                    </div>
                    <div className="rounded-2xl border border-line bg-primary-soft/50 p-4 text-center">
                        <p className="text-xs font-medium text-primary-strong">{h.effectivenessRate}</p>
                        <p className="mt-1 text-2xl font-bold text-primary-strong sm:text-3xl">
                            {report.summary.successRate !== null ? `${report.summary.successRate}%` : "—"}
                        </p>
                    </div>
                </section>

                {/* Top Observed Barriers */}
                <section className="space-y-3 print-avoid-break">
                    <h2 className="text-base font-bold text-foreground sm:text-lg">{h.topBarriersTitle}</h2>
                    {report.topBarriers.length > 0 ? (
                        <div className="flex flex-wrap gap-2">
                            {report.topBarriers.map((b) => (
                                <span
                                    key={`${b.category}-${b.title}`}
                                    className="inline-flex items-center gap-2 rounded-full border border-line bg-surface-2 px-3.5 py-1.5 text-xs font-medium text-foreground"
                                >
                                    <span>{b.title}</span>
                                    <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary text-[11px] font-bold text-white px-1.5">
                                        {b.count}
                                    </span>
                                </span>
                            ))}
                        </div>
                    ) : (
                        <p className="text-sm text-muted">{t.students.noData}</p>
                    )}
                </section>

                {/* Effective vs Needs Adjustment Strategies */}
                <section className="grid grid-cols-1 gap-4 md:grid-cols-2 print:grid-cols-2">
                    {/* Effective */}
                    <div className="rounded-2xl border border-primary/25 bg-primary-soft/25 p-4 sm:p-5 space-y-3 print-avoid-break">
                        <h2 className="flex items-center gap-2 text-base font-bold text-primary-strong">
                            <Sparkles size={17} aria-hidden="true" />
                            <span>{h.effectiveTitle}</span>
                        </h2>
                        {report.effectiveStrategies.length > 0 ? (
                            <ul className="space-y-3">
                                {report.effectiveStrategies.map((s) => (
                                    <li
                                        key={s.slug}
                                        className="rounded-xl border border-line bg-surface p-3 space-y-1.5"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <p className="text-sm font-semibold text-foreground leading-snug">
                                                {s.title[locale]}
                                            </p>
                                            <span className="shrink-0 rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-bold text-primary-strong">
                                                {s.effectivenessRate}% ({s.helpfulCount}/{s.total})
                                            </span>
                                        </div>
                                        {s.latestNote && (
                                            <p className="text-xs text-muted italic leading-relaxed">
                                                “{s.latestNote}”
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-xs text-muted">{h.effectiveEmpty}</p>
                        )}
                    </div>

                    {/* Needs adjustment */}
                    <div className="rounded-2xl border border-accent/35 bg-accent-soft/30 p-4 sm:p-5 space-y-3 print-avoid-break">
                        <h2 className="flex items-center gap-2 text-base font-bold text-[#9a5612]">
                            <AlertTriangle size={17} aria-hidden="true" />
                            <span>{h.ineffectiveTitle}</span>
                        </h2>
                        {report.ineffectiveStrategies.length > 0 ? (
                            <ul className="space-y-3">
                                {report.ineffectiveStrategies.map((s) => (
                                    <li
                                        key={s.slug}
                                        className="rounded-xl border border-line bg-surface p-3 space-y-1.5"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <p className="text-sm font-semibold text-foreground leading-snug">
                                                {s.title[locale]}
                                            </p>
                                            <span className="shrink-0 rounded-full bg-accent-soft px-2.5 py-0.5 text-xs font-bold text-[#9a5612]">
                                                {s.effectivenessRate}% ({s.helpfulCount}/{s.total})
                                            </span>
                                        </div>
                                        {s.latestNote && (
                                            <p className="text-xs text-muted italic leading-relaxed">
                                                “{s.latestNote}”
                                            </p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <p className="text-xs text-muted">{h.ineffectiveEmpty}</p>
                        )}
                    </div>
                </section>

                {/* Homeroom Teacher / GPK Handover Notes */}
                <section className="rounded-2xl border border-line bg-surface-2/40 p-4 sm:p-5 space-y-3 print-avoid-break">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                            <CheckCircle2 size={17} className="text-primary-strong" aria-hidden="true" />
                            <span>{h.teacherNoteTitle}</span>
                        </h2>
                        {report.handoverNote?.updatedAt && (
                            <span className="text-xs text-muted">
                                {h.lastUpdatedBy} {report.handoverNote.authorName ?? report.generatedBy} •{" "}
                                {dateFormatter.format(new Date(report.handoverNote.updatedAt))}
                            </span>
                        )}
                    </div>

                    {/* Interactive form on screen */}
                    <form onSubmit={handleSaveNote} className="space-y-3 print:hidden">
                        <p className="text-xs text-muted">{h.teacherNoteHint}</p>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <label className="block space-y-1">
                                <span className="text-xs font-semibold text-foreground">{h.academicPeriodLabel}</span>
                                <input
                                    type="text"
                                    value={academicPeriod}
                                    onChange={(e) => setAcademicPeriod(e.target.value)}
                                    maxLength={60}
                                    placeholder={h.academicPeriodPlaceholder}
                                    className="w-full rounded-xl border border-line bg-surface px-3.5 py-2 text-sm text-foreground placeholder:text-muted/70 focus:border-primary focus:outline-none"
                                />
                            </label>
                        </div>

                        <textarea
                            rows={4}
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            maxLength={2000}
                            placeholder={h.teacherNotePlaceholder}
                            className="w-full rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted/70 focus:border-primary focus:outline-none resize-y"
                        />

                        <div className="flex items-center justify-between gap-3">
                            <span className="text-xs text-muted">{note.length}/2000</span>
                            <Button type="submit" size="sm" variant="soft" disabled={saving}>
                                <Save size={15} aria-hidden="true" />
                                <span>{saving ? h.savingNote : h.saveNoteBtn}</span>
                            </Button>
                        </div>
                    </form>

                    {/* Clean read-only text when printed */}
                    <div className="hidden print:block text-sm text-foreground whitespace-pre-wrap leading-relaxed">
                        {note.trim() ? (
                            note.trim()
                        ) : (
                            <span className="italic text-muted">{h.teacherNoteEmptyPrint}</span>
                        )}
                    </div>
                </section>

                {/* Recent Intervention Log */}
                <section className="space-y-3 print-avoid-break">
                    <h2 className="text-base font-bold text-foreground sm:text-lg">{h.recentHistoryTitle}</h2>
                    {report.recentPlans.length > 0 ? (
                        <div className="overflow-x-auto rounded-2xl border border-line">
                            <table className="w-full text-left text-xs sm:text-sm">
                                <thead className="bg-surface-2 text-xs uppercase text-muted">
                                    <tr>
                                        <th className="px-3.5 py-2.5 font-semibold">{h.colDate}</th>
                                        <th className="px-3.5 py-2.5 font-semibold">{h.colBarrier}</th>
                                        <th className="px-3.5 py-2.5 font-semibold">{h.colStrategy}</th>
                                        <th className="px-3.5 py-2.5 font-semibold">{h.colResult}</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-line">
                                    {report.recentPlans.map((plan) => {
                                        const outcome = formatOutcome(plan);
                                        return (
                                            <tr key={plan.id} className="bg-surface">
                                                <td className="whitespace-nowrap px-3.5 py-2.5 text-muted">
                                                    {dateFormatter.format(new Date(plan.createdAt))}
                                                </td>
                                                <td className="px-3.5 py-2.5 font-medium text-foreground">
                                                    {plan.barrierTitle}
                                                </td>
                                                <td className="px-3.5 py-2.5 text-foreground">
                                                    {plan.interventionTitle[locale]}
                                                </td>
                                                <td className="whitespace-nowrap px-3.5 py-2.5">
                                                    <span
                                                        className={cn(
                                                            "inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold",
                                                            outcome.tone,
                                                        )}
                                                    >
                                                        {outcome.label}
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    ) : (
                        <p className="text-sm text-muted">{h.recentHistoryEmpty}</p>
                    )}
                </section>

                {/* Signature Footer */}
                <footer className="grid grid-cols-2 gap-8 border-t border-line pt-6 text-center text-xs text-muted print-avoid-break">
                    <div className="space-y-14">
                        <p className="font-semibold text-foreground">{h.signOutgoing}</p>
                        <div className="mx-auto w-44 border-b border-foreground/40 pt-2" />
                        <p className="-mt-11 font-medium text-foreground">{report.generatedBy}</p>
                    </div>
                    <div className="space-y-14">
                        <p className="font-semibold text-foreground">{h.signIncoming}</p>
                        <div className="mx-auto w-44 border-b border-foreground/40 pt-2" />
                        <p className="-mt-11 text-muted">( ........................................ )</p>
                    </div>
                </footer>
            </article>
        </div>
    );
}
