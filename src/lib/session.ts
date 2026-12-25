import "server-only";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { forActing } from "@/lib/mcp/kit/acting";
import type { Me } from "@/lib/mcp/person";

const secret = new TextEncoder().encode(
  process.env.SESSION_SECRET || "dev_secret_change_me"
);
const COOKIE = "gemati_session";

export type SessionUser = {
  id: number;
  username: string;
  nama: string;
  role: "admin" | "ppkbd" | "kader";
  desa_id: number | null;
  desa_nama?: string | null;
};

export async function encryptSession(payload: SessionUser): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(secret);
}

export async function decryptSession(token?: string): Promise<SessionUser | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret);
    return payload as unknown as SessionUser;
  } catch {
    return null;
  }
}

export async function setSessionCookie(user: SessionUser) {
  const token = await encryptSession(user);
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 8,
  });
}

export async function clearSessionCookie() {
  const jar = await cookies();
  jar.delete(COOKIE);
}

async function cookieSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  return decryptSession(jar.get(COOKIE)?.value);
}

// Selama sebuah tool MCP berjalan (lib/mcp), orang yang menyambungkan AI-nya.
export const getSession = forActing(cookieSession, async (p: Me): Promise<SessionUser> => ({
  id: p.uid,
  username: p.username,
  nama: p.name,
  role: p.role,
  desa_id: p.desa_id,
  desa_nama: p.desa_nama,
}));

export const SESSION_COOKIE = COOKIE;
