// Vercel function. vercel.json routes /mcp here.
import { handle } from "../lib/mcp.mjs";

export const GET = handle;
export const POST = handle;
export const DELETE = handle;
export const OPTIONS = handle;
