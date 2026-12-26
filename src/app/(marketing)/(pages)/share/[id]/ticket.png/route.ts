import renderTicket from "../opengraph-image";

/** The ticket picture at a fixed address (the link-preview one has a changing suffix), for the share page and "Download picture". */
export async function GET(_req: Request, ctx: RouteContext<"/share/[id]/ticket.png">) {
  return renderTicket({ params: ctx.params });
}
