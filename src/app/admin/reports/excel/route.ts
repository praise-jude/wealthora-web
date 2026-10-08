import { audit } from "@/server/audit";
import { clientIp, getCurrentUser } from "@/server/auth";
import { businessWorkbook } from "@/server/bizreport";
import { can } from "@/server/rbac";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The business workbook (.xlsx) for the last N days: summary, daily profit, deposits vs withdrawals, top players, agents, games, promotions. */
export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !can(user.role, "reports.export")) return new Response("Not allowed", { status: 403 });
  const asked = Number(new URL(req.url).searchParams.get("days"));
  const days = [1, 7, 30, 90, 365].includes(asked) ? asked : 30;
  const { file, name } = await businessWorkbook(days);
  await audit({ actor: user, action: `downloaded the business report (Excel, ${days} days)`, ip: await clientIp() }).catch(() => {});
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
}
