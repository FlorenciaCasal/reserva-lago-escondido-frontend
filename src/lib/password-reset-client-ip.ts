import { createHmac } from "node:crypto";

export function signedPasswordResetClientHeaders(request: Request, path: string): Record<string, string> {
  const secret = process.env.PASSWORD_RESET_IP_SIGNING_KEY;
  // Vercel sustituye esta cabecera por la IP real del visitante. Fuera de Vercel no se confía en ella.
  if (process.env.VERCEL !== "1" || !secret || secret.length < 32) return {};
  const ip = request.headers.get("x-vercel-forwarded-for")?.trim();
  if (!ip || !/^[0-9a-fA-F:.]{2,45}$/.test(ip)) return {};
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const payload = `${request.method}\n${path}\n${timestamp}\n${ip}`;
  return {
    "X-Password-Reset-Client-IP": ip,
    "X-Password-Reset-Timestamp": timestamp,
    "X-Password-Reset-Signature": createHmac("sha256", secret).update(payload).digest("hex"),
  };
}
