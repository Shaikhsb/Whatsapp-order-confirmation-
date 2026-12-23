import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';

export const config = {
  api: {
    bodyParser: false,
  },
};

interface FirebasePublicConfig {
  projectId: string;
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
  return {
    projectId: process.env.FIREBASE_PROJECT_ID?.trim() || fileCfg.projectId || '',
    firestoreDatabaseId:
      process.env.FIREBASE_DATABASE_ID?.trim() || fileCfg.firestoreDatabaseId || '(default)',
  };
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function sendText(res: ServerResponse, code: number, text: string) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end(text);
}

function sendJson(res: ServerResponse, code: number, payload: unknown) {
  res.statusCode = code;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

async function readRawBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > 256 * 1024) {
      throw new Error('Payload too large');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function hashMessageId(waMsgId: string): string {
  const digest = crypto.createHash('sha256').update(waMsgId).digest('hex').slice(0, 32);
  return `wa_${digest}`;
}

function classifyReplyText(text: string): 'confirmed' | 'cancelled' | null {
  const clean = text.trim().toLowerCase().replace(/[.!?,،۔]+$/g, '');
  const confirmWords = new Set([
    'yes',
    'y',
    'confirm',
    'confirmed',
    'ok',
    'okay',
    'haan',
    'han',
    'ji',
    'jee',
    'ji haan',
    'g',
    'جی',
    'جی ہاں',
    'ہاں',
    'کنفرم',
    // Arabic
    'نعم',
    'تأكيد',
    'تاكيد',
    'موافق',
    'تم',
    // Hindi
    'हाँ',
    'हां',
    'जी',
    'कन्फर्म',
    // Spanish
    'si',
    'sí',
    'confirmar',
    'confirmado',
  ]);
  const cancelWords = new Set([
    'no',
    'n',
    'cancel',
    'cancelled',
    'canceled',
    'nahi',
    'nahin',
    'nope',
    'نہیں',
    'منسوخ',
    'کینسل',
    // Arabic
    'لا',
    'إلغاء',
    'الغاء',
    // Hindi
    'नहीं',
    'रद्द',
    'कैंसल',
    // Spanish
    'cancelar',
    'cancelado',
  ]);
  if (confirmWords.has(clean)) return 'confirmed';
  if (cancelWords.has(clean)) return 'cancelled';
  return null;
}

async function lookupConfirmTokenByMessageId(
  fbCfg: FirebasePublicConfig,
  waMsgId: string
): Promise<string | null> {
  const msgKey = hashMessageId(waMsgId);
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fbCfg.projectId
  )}/databases/${encodeURIComponent(
    fbCfg.firestoreDatabaseId
  )}/documents/waMessages/${encodeURIComponent(msgKey)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const doc = (await res.json()) as {
    fields?: { confirmToken?: { stringValue?: string } };
  };
  const token = doc.fields?.confirmToken?.stringValue || '';
  return /^c_[a-f0-9]{32}$/.test(token) ? token : null;
}

async function commitConfirmationDecision(
  fbCfg: FirebasePublicConfig,
  token: string,
  decision: 'confirmed' | 'cancelled'
): Promise<boolean> {
  const docPath = `projects/${fbCfg.projectId}/databases/${fbCfg.firestoreDatabaseId}/documents/confirmations/${token}`;
  const commitUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    fbCfg.projectId
  )}/databases/${encodeURIComponent(fbCfg.firestoreDatabaseId)}/documents:commit`;

  const res = await fetch(commitUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      writes: [
        {
          update: {
            name: docPath,
            fields: {
              status: { stringValue: decision },
            },
          },
          updateMask: {
            fieldPaths: ['status'],
          },
          updateTransforms: [
            { fieldPath: 'respondedAt', setToServerValue: 'REQUEST_TIME' },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
          currentDocument: {
            exists: true,
          },
        },
      ],
    }),
  });

  return res.ok;
}

async function sendWhatsAppAck(to: string, message: string): Promise<void> {
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!accessToken || !phoneNumberId || !/^\d{7,15}$/.test(to)) return;

  await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: message },
      }),
    }
  ).catch(() => {
    // Ack message failure should never fail the webhook
  });
}

interface IncomingWaMessage {
  from?: string;
  type?: string;
  context?: { id?: string };
  text?: { body?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
  };
}

interface WebhookBody {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: IncomingWaMessage[];
      };
    }>;
  }>;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'GET') {
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
    if (!verifyToken) {
      sendText(res, 503, 'Webhook verify token not configured');
      return;
    }
    const url = new URL(req.url || '/', 'https://localhost');
    const mode = url.searchParams.get('hub.mode') || '';
    const token = url.searchParams.get('hub.verify_token') || '';
    const challenge = url.searchParams.get('hub.challenge') || '';

    if (mode === 'subscribe' && token && safeEqual(token, verifyToken)) {
      sendText(res, 200, challenge);
      return;
    }
    sendText(res, 403, 'Verification failed');
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Method not allowed' });
    return;
  }

  const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret) {
    sendJson(res, 503, { error: 'WHATSAPP_APP_SECRET not configured' });
    return;
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawBody(req);
  } catch {
    sendJson(res, 400, { error: 'Invalid body' });
    return;
  }

  const signatureHeader = String(req.headers['x-hub-signature-256'] || '');
  const expected =
    'sha256=' + crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');
  if (!signatureHeader || !safeEqual(signatureHeader, expected)) {
    sendJson(res, 403, { error: 'Invalid signature' });
    return;
  }

  let payload: WebhookBody;
  try {
    payload = JSON.parse(rawBody.toString('utf8')) as WebhookBody;
  } catch {
    sendJson(res, 400, { error: 'Malformed JSON' });
    return;
  }

  if (payload.object !== 'whatsapp_business_account') {
    sendJson(res, 200, { received: true });
    return;
  }

  const fbCfg = loadFirebaseConfig();
  if (!fbCfg.projectId) {
    sendJson(res, 500, { error: 'Firebase project missing' });
    return;
  }

  const messages: IncomingWaMessage[] = [];
  for (const entry of payload.entry || []) {
    for (const change of entry.changes || []) {
      if (Array.isArray(change.value?.messages)) {
        messages.push(...change.value.messages);
      }
    }
  }

  for (const msg of messages) {
    const sender = (msg.from || '').replace(/\D/g, '');
    let token: string | null = null;
    let decision: 'confirmed' | 'cancelled' | null = null;

    if (msg.type === 'interactive' && msg.interactive?.button_reply?.id) {
      const replyId = msg.interactive.button_reply.id.trim();
      const match = /^(CONFIRM|CANCEL):(c_[a-f0-9]{32})$/.exec(replyId);
      if (match) {
        decision = match[1] === 'CONFIRM' ? 'confirmed' : 'cancelled';
        token = match[2];
      }
    } else if (msg.type === 'text' && msg.text?.body && msg.context?.id) {
      const classified = classifyReplyText(msg.text.body);
      if (classified) {
        decision = classified;
        token = await lookupConfirmTokenByMessageId(fbCfg, msg.context.id);
      }
    }

    if (token && decision) {
      const ok = await commitConfirmationDecision(fbCfg, token, decision);
      if (ok && sender) {
        await sendWhatsAppAck(
          sender,
          decision === 'confirmed'
            ? 'Thank you! Your order has been confirmed. We will prepare your parcel shortly.'
            : 'Your order has been cancelled as requested. Let us know anytime if you need help!'
        );
      }
    }
  }

  sendJson(res, 200, { received: true });
}
