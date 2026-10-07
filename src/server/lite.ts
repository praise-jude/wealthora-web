import "server-only";
import { cookies } from "next/headers";

/** Data saver is switched on in this browser. */
export const isLite = async () => (await cookies()).get("lite")?.value === "1";
