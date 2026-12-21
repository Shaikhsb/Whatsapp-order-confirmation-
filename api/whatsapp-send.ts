import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface FirebasePublicConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId: string;
}

function loadFirebaseConfig(): FirebasePublicConfig {
  let fileCfg: Partial<FirebasePublicConfig> = {};
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    fileCfg = JSON.parse(raw) as Partial<FirebasePublicConfig>;
  } catch {
    fileCfg = {};
  }
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || fileCfg.projectId || '';
  const apiKey = process.env.FIREBASE_WEB_API_KEY?.trim() || fileCfg.apiKey || '';
  const firestoreDatabaseId =
    process.env.FIREBASE_DATABASE_ID?.trim() || fileCfg.firestoreDatabaseId || '(default)';
  return { projectId, apiKey, firestoreDatabaseId };
}

function sendJson(res: ServerResponse, code: number, payload: unknown) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const existingBody = (req as IncomingMessage & { body?: unknown }).body;
  if (existingBody && typeof existingBody === 'object' && !Buffer.isBuffer(existingBody)) {
    return existingBody as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 32 * 1024) {
      throw new Error('Payload too large');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function str(val: unknown, max: number): string {
  return typeof val === 'string' ? val.trim().slice(0, max) : '';
}

function sanitizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  return digits;
}

async function verifyFirebaseUser(
  idToken: string,
  apiKey: string
): Promise<{ uid: string; emailVerified: boolean } | null> {
  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    users?: Array<{ localId?: string; emailVerified?: boolean }>;
  };
  const user = data.users?.[0];
  if (!user?.localId) return null;
  return { uid: user.localId, emailVerified: Boolean(user.emailVerified) };
}

async function verifyConfirmationOwnership(
  cfg: FirebasePublicConfig,
  idToken: string,
  uid: string,
  confirmToken: string
): Promise<boolean> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    cfg.projectId
  )}/databases/${encodeURIComponent(
    cfg.firestoreDatabaseId
  )}/documents/confirmations/${encodeURIComponent(confirmToken)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!res.ok) return false;
  const doc = (await res.json()) as {
    fields?: { ownerId?: { stringValue?: string } };
  };
  return doc.fields?.ownerId?.stringValue === uid;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!accessToken || !phoneNumberId) {
    sendJson(res, 503, {
      error:
        'Official WhatsApp Cloud API is not configured yet. Add your Meta WhatsApp environment variables in Vercel.',
    });
    return;
  }

  const authHeader = req.headers.authorization || '';
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    sendJson(res, 401, { error: 'Sign in required.' });
    return;
  }

  const fbCfg = loadFirebaseConfig();
  if (!fbCfg.projectId || !fbCfg.apiKey) {
    sendJson(res, 500, { error: 'Firebase configuration missing on server.' });
    return;
  }

  const verifiedUser = await verifyFirebaseUser(idToken, fbCfg.apiKey);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    sendJson(res, 401, { error: 'Verified account required.' });
    return;
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid request body.' });
    return;
  }

  const to = sanitizePhone(str(body.to, 32));
  const confirmToken = str(body.confirmToken, 64);
  const orderNumber = str(body.orderNumber, 40);
  const shopName = str(body.shopName, 100) || 'Online Store';
  const bodyText = str(body.bodyText, 1000);

  if (!to) {
    sendJson(res, 400, { error: 'Invalid customer phone number.' });
    return;
  }
  if (!/^c_[a-f0-9]{32}$/.test(confirmToken)) {
    sendJson(res, 400, { error: 'Invalid order confirmation token.' });
    return;
  }
  if (!bodyText) {
    sendJson(res, 400, { error: 'Message text is required.' });
    return;
  }

  const ownsConfirmation = await verifyConfirmationOwnership(
    fbCfg,
    idToken,
    verifiedUser.uid,
    confirmToken
  );
  if (!ownsConfirmation) {
    sendJson(res, 403, { error: 'You do not have permission to send this order.' });
    return;
  }

  const footerText = `${shopName}${orderNumber ? ` · #${orderNumber}` : ''}`.slice(0, 60);
  const waPayload = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'interactive',
    interactive: {
      type: 'button',
      header: {
        type: 'text',
        text: orderNumber ? `Order #${orderNumber}` : 'Order Confirmation',
      },
      body: {
        text: bodyText,
      },
      footer: {
        text: footerText,
      },
      action: {
        buttons: [
          {
            type: 'reply',
            reply: {
              id: `CONFIRM:${confirmToken}`,
              title: 'Confirm Order',
            },
          },
          {
            type: 'reply',
            reply: {
              id: `CANCEL:${confirmToken}`,
              title: 'Cancel Order',
            },
          },
        ],
      },
    },
  };

  try {
    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(waPayload),
      }
    );

    const metaJson = (await metaRes.json()) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string; code?: number };
    };

    if (!metaRes.ok) {
      const code = metaJson.error?.code;
      const friendly =
        code === 131047
          ? 'This customer has not messaged your WhatsApp number in the last 24 hours. Use the regular WhatsApp button instead.'
          : metaJson.error?.message || 'WhatsApp API could not send this message.';
      sendJson(res, 400, { error: friendly, code });
      return;
    }

    const messageId = metaJson.messages?.[0]?.id || '';
    sendJson(res, 200, { ok: true, messageId });
  } catch {
    sendJson(res, 502, { error: 'Could not reach Meta WhatsApp API. Please try again.' });
  }
}
