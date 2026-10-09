import { redirect } from "next/navigation";

/** The AI Tips page is public: members go to the same page. */
export default function MemberTips() {
  redirect("/tips");
}
