import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { students } from "./students";

/**
 * Teacher/GPK handover summary note for a student (one active note per student, upserted).
 * Strictly classroom-observation based (non-diagnostic).
 */
export const studentHandoverNotes = pgTable(
    "student_handover_notes",
    {
        id: uuid("id").primaryKey().defaultRandom(),
        studentId: uuid("student_id")
            .notNull()
            .unique()
            .references(() => students.id, { onDelete: "cascade" }),
        authorId: text("author_id")
            .notNull()
            .references(() => user.id, { onDelete: "cascade" }),
        academicPeriod: text("academic_period").notNull().default(""),
        note: text("note").notNull().default(""),
        updatedAt: timestamp("updated_at")
            .defaultNow()
            .$onUpdate(() => new Date())
            .notNull(),
    },
    (t) => ({
        studentIdx: index("student_handover_notes_student_idx").on(t.studentId),
    }),
);
