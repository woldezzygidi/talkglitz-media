import { timingSafeEqual } from 'node:crypto';

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** For the hourly job: "Authorization: Bearer <STUDIO_SECRET>". */
export function machineAuthorized(req: Request): boolean {
  const secret = process.env.STUDIO_SECRET;
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  return Boolean(secret) && safeEqual(given, secret!);
}

export const unauthorized = () => Response.json({ ok: false, message: 'Not allowed.' }, { status: 401 });
