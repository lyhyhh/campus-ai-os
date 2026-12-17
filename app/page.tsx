import { redirect } from "next/navigation";
import { Workbench } from "@/components/workbench/workbench";
import { modelStatus } from "@/lib/model/config";
import { readSession } from "@/lib/session";
import { listSkills } from "@/lib/skills/registry";
import { listTasks } from "@/lib/tasks";

export const dynamic = "force-dynamic";

export default async function Home() {
  const user = await readSession();
  if (!user) redirect("/login");
  const [tasks, skills] = await Promise.all([listTasks(user), listSkills(user)]);
  const boot = `document.documentElement.classList.toggle("dark",${user.preferences.theme === "dark"});document.documentElement.classList.toggle("light",${user.preferences.theme !== "dark"});document.documentElement.dataset.font=${JSON.stringify(user.preferences.fontSize)};`;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: boot }} />
      <Workbench initialSession={{ user, model: await modelStatus() }} initialTasks={tasks} initialSkills={skills.installed} />
    </>
  );
}
