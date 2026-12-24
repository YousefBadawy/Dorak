import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { normalizePhone } from '../auth/phone';
import { clientIp, parse, type AppCtx } from '../http';

const phoneField = z.string().max(32).transform((v, ctx) => {
  const p = normalizePhone(v);
  if (!p) {
    ctx.addIssue({ code: 'custom', message: 'invalid_phone' });
    return z.NEVER;
  }
  return p;
});

export const authRoutes = async (app: FastifyInstance, ctx: AppCtx) => {
  const limited = { config: { rateLimit: { max: ctx.config.rateLimit.auth, timeWindow: '10 minutes' } } };

  /** Step 1 of login: send a 6-digit code to the phone. */
  app.post('/api/auth/otp/request', limited, async (req) => {
    const { phone } = parse(z.object({ phone: phoneField }), req.body);
    const r = await ctx.auth.requestCode(phone, clientIp(req, ctx.config.isProd));
    return { ok: true, phone, channel: r.channel, expiresIn: r.expiresIn, ...(r.devCode ? { devCode: r.devCode } : {}) };
  });

  /** Step 2: check the code and get a session (creates the account on first login). */
  app.post('/api/auth/otp/verify', limited, async (req) => {
    const b = parse(z.object({ phone: phoneField, code: z.string().regex(/^\d{6}$/), name: z.string().max(80).optional() }), req.body);
    const session = await ctx.auth.verifyCode(b.phone, b.code, { name: b.name, userAgent: req.headers['user-agent'] });
    return { ok: true, ...session };
  });

  app.post('/api/auth/refresh', limited, async (req) => {
    const { refreshToken } = parse(z.object({ refreshToken: z.string().min(20).max(200) }), req.body);
    return { ok: true, ...(await ctx.auth.refresh(refreshToken, req.headers['user-agent'])) };
  });

  app.post('/api/auth/logout', async (req) => {
    const b = parse(z.object({ refreshToken: z.string().max(200).optional() }), req.body ?? {});
    if (b.refreshToken) await ctx.auth.logout(b.refreshToken);
    return { ok: true };
  });
};
