import { adminOnlyOps } from "./admin";
import { childOps } from "./children";
import { generalOps } from "./general";
import { recordOps } from "./records";

const shared = (door: "user" | "admin") => [...generalOps(door), ...childOps(door), ...recordOps(door)];

export const userOps = shared("user");
export const adminOps = [...shared("admin"), ...adminOnlyOps];
