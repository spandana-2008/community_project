import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const PORT = 3000;
const app = express();
const uploadsDir = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

interface FirebaseConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfig(): FirebaseConfig | null {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<FirebaseConfig>;
    if (typeof parsed.apiKey === 'string' && typeof parsed.projectId === 'string') {
      return {
        apiKey: parsed.apiKey,
        projectId: parsed.projectId,
        firestoreDatabaseId: parsed.firestoreDatabaseId,
      };
    }
    return null;
  } catch {
    return null;
  }
}

interface VerifiedUser {
  localId: string;
  email: string;
  emailVerified: boolean;
}

const BOOTSTRAPPED_ADMIN_EMAIL = 'spandana.1330@gmail.com';

async function verifyFirebaseAdmin(authHeader: string | undefined): Promise<VerifiedUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || idToken.length > 8192) {
    return null;
  }
  const fbConfig = loadFirebaseConfig();
  if (!fbConfig) {
    return null;
  }

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(fbConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = payload.users?.[0];
    if (!user?.localId || !user?.email || user.emailVerified !== true) {
      return null;
    }

    if (user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
      return {
        localId: user.localId,
        email: user.email,
        emailVerified: true,
      };
    }

    const dbId = fbConfig.firestoreDatabaseId || '(default)';
    const adminDocRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(fbConfig.projectId)}/databases/${encodeURIComponent(dbId)}/documents/admins/${encodeURIComponent(user.localId)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
      }
    );
    if (!adminDocRes.ok) {
      return null;
    }

    return {
      localId: user.localId,
      email: user.email,
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

function detectImageExtension(buf: Buffer): '.jpg' | '.png' | '.webp' | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return '.jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return '.png';
  }
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return '.webp';
  }
  return null;
}

app.use(express.json({ limit: '4mb' }));

app.use(
  '/uploads',
  (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  },
  express.static(uploadsDir, { maxAge: '7d' })
);

app.post('/api/upload-cover', async (req, res) => {
  const user = await verifyFirebaseAdmin(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Administrator authentication required to upload book covers.' });
    return;
  }

  const body = req.body as { dataUrl?: unknown };
  if (typeof body?.dataUrl !== 'string') {
    res.status(400).json({ error: 'Invalid image payload.' });
    return;
  }

  const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.dataUrl);
  if (!match) {
    res.status(400).json({ error: 'Only JPEG, PNG, and WebP images are supported.' });
    return;
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    res.status(400).json({ error: 'Cover image must be under 2 MB.' });
    return;
  }

  const ext = detectImageExtension(buffer);
  if (!ext) {
    res.status(400).json({ error: 'Image file signature could not be verified.' });
    return;
  }

  const fileName = `cover_${crypto.randomUUID()}${ext}`;
  const targetPath = path.resolve(uploadsDir, fileName);
  if (!targetPath.startsWith(uploadsDir + path.sep)) {
    res.status(400).json({ error: 'Invalid storage path.' });
    return;
  }

  try {
    await fs.promises.writeFile(targetPath, buffer);
    res.json({ url: `/uploads/${fileName}` });
  } catch {
    res.status(500).json({ error: 'Failed to store uploaded cover image.' });
  }
});

app.post('/api/reminders/dispatch', async (req, res) => {
  const user = await verifyFirebaseAdmin(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Administrator authentication required to dispatch reminders.' });
    return;
  }

  const body = req.body as { count?: unknown };
  const count = typeof body?.count === 'number' && Number.isFinite(body.count) ? Math.max(0, Math.min(500, body.count)) : 0;

  res.json({
    dispatchedCount: count,
    channel: 'portal_and_log',
    dispatchedAt: new Date().toISOString(),
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Library server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
