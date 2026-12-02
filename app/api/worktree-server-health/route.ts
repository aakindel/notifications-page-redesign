import fs from "node:fs";

export const dynamic = "force-dynamic";

export function GET() {
  if (process.env.NEXT_WORKTREE !== "1")
    return new Response(null, { status: 404 });
  return Response.json(
    {
      role: "worktree",
      root: fs.realpathSync(process.cwd()),
      runId: process.env.WORKTREE_RUN_ID,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
