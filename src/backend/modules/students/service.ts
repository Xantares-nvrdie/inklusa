import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { db } from "@/db";
import { actionPlans, classes, knowledgeInterventions, studentHandoverNotes, students, user } from "@/db/schema";

function parseDate(raw?: string): Date | null {
    if (!raw) return null;
    const d = new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
}

export const StudentService = {
    /** Classes with their students, loaded in one query (drizzle relational query). */
    listClasses() {
        return db.query.classes.findMany({
            orderBy: asc(classes.createdAt),
            with: { students: { orderBy: asc(students.createdAt) } },
        });
    },

    list() {
        return db.query.students.findMany({
            orderBy: asc(students.createdAt),
            with: { class: true },
        });
    },

    getById(id: string) {
        return db.query.students.findFirst({
            where: eq(students.id, id),
            with: { class: true },
        });
    },

    /** Idempotent: returns the existing class when the name is already taken. */
    async createClass(name: string) {
        const clean = name.trim();
        const [existing] = await db.select().from(classes).where(eq(classes.name, clean)).limit(1);
        if (existing) return existing;
        const [row] = await db.insert(classes).values({ name: clean }).returning();
        return row;
    },

    async updateClass(id: string, name: string) {
        const [row] = await db.update(classes).set({ name: name.trim() }).where(eq(classes.id, id)).returning();
        return row;
    },

    async deleteClass(id: string) {
        await db.delete(classes).where(eq(classes.id, id));
    },

    /** Idempotent: returns the existing student when the name already exists in the class. */
    async createStudent(classId: string, name: string) {
        const clean = name.trim();
        const [existing] = await db
            .select()
            .from(students)
            .where(and(eq(students.classId, classId), eq(students.name, clean)))
            .limit(1);
        if (existing) return existing;
        const [row] = await db.insert(students).values({ classId, name: clean }).returning();
        return row;
    },

    async updateStudent(id: string, name: string) {
        const [row] = await db.update(students).set({ name: name.trim() }).where(eq(students.id, id)).returning();
        return row;
    },

    async deleteStudent(id: string) {
        await db.delete(students).where(eq(students.id, id));
    },

    /** Aggregated handover report for class transition / GPK coordination. */
    async getHandoverReport(id: string, generatedBy: string, range?: { from?: string; to?: string }) {
        const student = await db.query.students.findFirst({
            where: eq(students.id, id),
            with: { class: true },
        });
        if (!student) return null;

        const fromDate = parseDate(range?.from);
        const toDate = parseDate(range?.to);

        const conditions = [eq(actionPlans.studentId, id)];
        if (fromDate) conditions.push(gte(actionPlans.createdAt, fromDate));
        if (toDate) conditions.push(lte(actionPlans.createdAt, toDate));

        const [plans, catalog, handoverRows] = await Promise.all([
            db.query.actionPlans.findMany({
                where: and(...conditions),
                orderBy: desc(actionPlans.createdAt),
                with: { teacher: true },
            }),
            db.select().from(knowledgeInterventions),
            db
                .select({
                    id: studentHandoverNotes.id,
                    academicPeriod: studentHandoverNotes.academicPeriod,
                    note: studentHandoverNotes.note,
                    updatedAt: studentHandoverNotes.updatedAt,
                    authorName: user.name,
                })
                .from(studentHandoverNotes)
                .leftJoin(user, eq(studentHandoverNotes.authorId, user.id))
                .where(eq(studentHandoverNotes.studentId, id))
                .limit(1),
        ]);
        const handoverRow = handoverRows[0] ?? null;

        const titleBySlug = new Map(catalog.map((item) => [item.slug, item.data.title]));
        const fallbackTitle = (slug: string) => ({
            en: slug.replace(/-/g, " "),
            id: slug.replace(/-/g, " "),
        });

        let completedPlans = 0;
        let helpfulCount = 0;
        let limitedCount = 0;

        const barrierMap = new Map<string, { title: string; category: string; count: number }>();
        const strategyMap = new Map<
            string,
            {
                slug: string;
                title: { en: string; id: string };
                category: string;
                helpfulCount: number;
                limitedCount: number;
                total: number;
                latestNote: string | null;
                lastTriedAt: string;
            }
        >();

        for (const p of plans) {
            const bKey = `${p.barrierCategory}::${p.barrierTitle}`;
            const existingBarrier = barrierMap.get(bKey);
            if (existingBarrier) {
                existingBarrier.count += 1;
            } else {
                barrierMap.set(bKey, {
                    title: p.barrierTitle,
                    category: p.barrierCategory,
                    count: 1,
                });
            }

            if (p.status === "COMPLETED" && p.reflectionResult) {
                completedPlans += 1;
                const isHelpful = p.reflectionResult === "VERY_HELPFUL" || p.reflectionResult === "HELPFUL";
                if (isHelpful) helpfulCount += 1;
                else limitedCount += 1;

                const current = strategyMap.get(p.interventionSlug);
                const noteCandidate = p.reflectionNote?.trim() || p.reflectionReason?.trim() || null;
                if (current) {
                    current.total += 1;
                    if (isHelpful) current.helpfulCount += 1;
                    else current.limitedCount += 1;
                    if (!current.latestNote && noteCandidate) current.latestNote = noteCandidate;
                } else {
                    strategyMap.set(p.interventionSlug, {
                        slug: p.interventionSlug,
                        title: titleBySlug.get(p.interventionSlug) ?? fallbackTitle(p.interventionSlug),
                        category: p.barrierCategory,
                        helpfulCount: isHelpful ? 1 : 0,
                        limitedCount: isHelpful ? 0 : 1,
                        total: 1,
                        latestNote: noteCandidate,
                        lastTriedAt: (p.reflectedAt ?? p.createdAt).toISOString(),
                    });
                }
            }
        }

        const topBarriers = Array.from(barrierMap.values())
            .sort((a, b) => b.count - a.count)
            .slice(0, 5);

        const strategiesWithRate = Array.from(strategyMap.values()).map((s) => ({
            ...s,
            effectivenessRate: Math.round((s.helpfulCount / s.total) * 100),
        }));

        const effectiveStrategies = strategiesWithRate
            .filter((s) => s.helpfulCount > 0 && s.effectivenessRate >= 50)
            .sort((a, b) => b.effectivenessRate - a.effectivenessRate || b.helpfulCount - a.helpfulCount);

        const ineffectiveStrategies = strategiesWithRate
            .filter((s) => s.limitedCount > 0 && s.effectivenessRate < 50)
            .sort((a, b) => a.effectivenessRate - b.effectivenessRate || b.limitedCount - a.limitedCount);

        const recentPlans = plans.slice(0, 10).map((p) => ({
            id: p.id,
            barrierCategory: p.barrierCategory,
            barrierTitle: p.barrierTitle,
            interventionSlug: p.interventionSlug,
            interventionTitle: titleBySlug.get(p.interventionSlug) ?? fallbackTitle(p.interventionSlug),
            status: p.status,
            reflectionResult: p.reflectionResult,
            reflectionReason: p.reflectionReason,
            reflectionNote: p.reflectionNote,
            teacherName: p.teacher?.name ?? null,
            createdAt: p.createdAt.toISOString(),
            reflectedAt: p.reflectedAt ? p.reflectedAt.toISOString() : null,
        }));

        return {
            student: {
                id: student.id,
                name: student.name,
                className: student.class?.name ?? null,
            },
            generatedBy,
            generatedAt: new Date().toISOString(),
            summary: {
                totalPlans: plans.length,
                completedPlans,
                helpfulCount,
                limitedCount,
                successRate: completedPlans > 0 ? Math.round((helpfulCount / completedPlans) * 100) : null,
            },
            topBarriers,
            effectiveStrategies,
            ineffectiveStrategies,
            recentPlans,
            handoverNote: handoverRow
                ? {
                      id: handoverRow.id,
                      academicPeriod: handoverRow.academicPeriod,
                      note: handoverRow.note,
                      updatedAt: handoverRow.updatedAt.toISOString(),
                      authorName: handoverRow.authorName ?? null,
                  }
                : null,
        };
    },

    async upsertHandoverNote(studentId: string, authorId: string, payload: { academicPeriod?: string; note: string }) {
        const student = await db.select({ id: students.id }).from(students).where(eq(students.id, studentId)).limit(1);
        if (student.length === 0) return null;

        const academicPeriod = (payload.academicPeriod ?? "").trim();
        const note = payload.note.trim();

        const [row] = await db
            .insert(studentHandoverNotes)
            .values({
                studentId,
                authorId,
                academicPeriod,
                note,
            })
            .onConflictDoUpdate({
                target: studentHandoverNotes.studentId,
                set: {
                    authorId,
                    academicPeriod,
                    note,
                    updatedAt: new Date(),
                },
            })
            .returning();

        const [author] = await db.select({ name: user.name }).from(user).where(eq(user.id, authorId)).limit(1);

        return {
            id: row.id,
            academicPeriod: row.academicPeriod,
            note: row.note,
            updatedAt: row.updatedAt.toISOString(),
            authorName: author?.name ?? null,
        };
    },
};
