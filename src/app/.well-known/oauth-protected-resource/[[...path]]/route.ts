import { mcp } from "@/lib/mcp/app";

// Tells an AI app where people sign in for /mcp and /mcp/admin.

export const dynamic = "force-dynamic";

export const GET = (req: Request) => mcp.handle(req);
export const OPTIONS = GET;
