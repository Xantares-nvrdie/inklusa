import { redirect } from "next/navigation";
import { StudentHandoverReport } from "@/components/student-handover-report";

export const metadata = { title: "Handover Report | INKLUSA" };

export default async function StudentHandoverPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    if (id === "general") redirect("/students/general");
    return <StudentHandoverReport id={id} />;
}
