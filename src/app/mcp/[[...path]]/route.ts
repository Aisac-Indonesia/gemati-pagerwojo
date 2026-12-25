import { mcp } from "@/lib/mcp/app";

// /mcp        tools for the signed-in person's own data
// /mcp/admin  tools for administrators, with a permission of its own
// …and the sign-in and connections page below them. See docs/MCP.md.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export const GET = (req: Request) => mcp.handle(req);
export const POST = GET;
export const DELETE = GET;
export const OPTIONS = GET;
