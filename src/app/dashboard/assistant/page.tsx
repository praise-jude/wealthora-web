import type { Metadata } from "next";
import { FaRobot } from "react-icons/fa6";
import { AssistantChat } from "@/components/dashboard/AssistantChat";
import { EmptyState } from "@/components/ui/EmptyState";
import { requireUser } from "@/server/auth";
import { assistantReady, chatHistory, questionsToday } from "@/server/assistant";
import { getSettings } from "@/server/settings";
import { aiOff } from "@/server/gamecontrols";

export const metadata: Metadata = { title: "Ask Wealthora" };
export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const user = await requireUser();
  const cfg = await getSettings();
  const on = assistantReady() && cfg.aiDailyQuestions > 0 && !(await aiOff("assistant"));
  const [history, used] = on ? await Promise.all([chatHistory(user.id, 8), questionsToday(user.id)]) : [[], 0];

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="m-0 flex items-center gap-2 text-2xl font-extrabold">
          <FaRobot className="text-orange" aria-hidden /> Ask Wealthora
        </h1>
        <p className="m-0 max-w-2xl text-sm leading-relaxed text-body">
          Your betting assistant. It explains odds and bet types, looks through the matches open right now, and can suggest picks you load into your slip with one tap.
          You always decide. In English, Pidgin, Yorùbá, Hausa or Igbo.
        </p>
      </div>
      {on ? (
        <AssistantChat history={history} left={Math.max(0, cfg.aiDailyQuestions - used)} />
      ) : (
        <EmptyState icon={<FaRobot />} title="Ask Wealthora is taking a break" body="Our betting assistant will be back shortly." />
      )}
    </>
  );
}
