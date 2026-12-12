import "dotenv/config";
import { ilike, like, or } from "drizzle-orm";
import { db } from "./index";
import { actionPlans, classes, session, students, user } from "./schema";

async function cleanJMeterData() {
    console.log("🧹 Memulai pembersihan data hasil testing JMeter dari database...");

    // 1. Hapus Action Plans buatan JMeter ([JMeter] smoke / [JMeter] load / Catatan JMeter)
    const deletedPlans = await db
        .delete(actionPlans)
        .where(or(like(actionPlans.goal, "[JMeter]%"), eqOrLikeNote()))
        .returning({ id: actionPlans.id, goal: actionPlans.goal });
    console.log(`   ✓ Action Plans JMeter dihapus : ${deletedPlans.length} baris`);

    // 2. Hapus Siswa buatan JMeter (JM Student ...)
    const deletedStudents = await db
        .delete(students)
        .where(like(students.name, "JM Student %"))
        .returning({ id: students.id, name: students.name });
    console.log(`   ✓ Students JMeter dihapus     : ${deletedStudents.length} baris`);

    // 3. Hapus Kelas buatan JMeter (JM Class ...)
    const deletedClasses = await db
        .delete(classes)
        .where(like(classes.name, "JM Class %"))
        .returning({ id: classes.id, name: classes.name });
    console.log(`   ✓ Classes JMeter dihapus      : ${deletedClasses.length} baris`);

    // 4. Hapus Akun Guru buatan JMeter (jmeter.*@inklusa.test / JM Teacher ...)
    const deletedUsers = await db
        .delete(user)
        .where(or(like(user.email, "jmeter.%@inklusa.test"), like(user.name, "JM Teacher %")))
        .returning({ id: user.id, email: user.email });
    console.log(`   ✓ Users JMeter dihapus        : ${deletedUsers.length} baris`);

    // 5. Hapus Session sisa JMeter (Apache-HttpClient / JMeter user-agent)
    const deletedSessions = await db
        .delete(session)
        .where(or(ilike(session.userAgent, "%Apache-HttpClient%"), ilike(session.userAgent, "%JMeter%")))
        .returning({ id: session.id });
    console.log(`   ✓ Sessions JMeter dihapus     : ${deletedSessions.length} baris`);

    console.log("✅ Database bersih dari seluruh data sampah pengujian JMeter!");
    process.exit(0);
}

function eqOrLikeNote() {
    return like(actionPlans.reflectionNote, "%JMeter%");
}

cleanJMeterData().catch((err) => {
    console.error("❌ Gagal membersihkan data JMeter:", err);
    process.exit(1);
});

