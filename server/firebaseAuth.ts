import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { IncomingMessage } from 'http';
import type { NextFunction, Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name?: string;
}

declare global {
  namespace Express {
    interface Request {
      firebaseUser?: VerifiedFirebaseUser;
    }
  }
}

let cachedProjectId: string | null = null;
let certCache: CertCache | null = null;
let certFetchPromise: Promise<Record<string, string>> | null = null;

export function getFirebaseProjectId(): string {
  if (cachedProjectId) return cachedProjectId;

  const envProjectId =
    process.env.FIREBASE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || '';
  if (envProjectId) {
    cachedProjectId = envProjectId;
    return cachedProjectId;
  }

  try {
    const configPath = path.resolve(__dirname, '..', 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    if (parsed.projectId) {
      cachedProjectId = parsed.projectId;
      return cachedProjectId;
    }
  } catch {
    // Handled by caller returning auth configuration error.
  }

  return '';
}

function parseMaxAgeSeconds(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return 3600;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 60 ? Math.min(parsed, 86400) : 3600;
}

async function getGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && certCache && now < certCache.expiresAt) {
    return certCache.certs;
  }

  if (certFetchPromise) {
    return certFetchPromise;
  }

  certFetchPromise = (async () => {
    try {
      const response = await fetch(FIREBASE_CERTS_URL);
      if (!response.ok) {
        throw new Error(`Failed to fetch Firebase public certificates (${response.status})`);
      }
      const certs = (await response.json()) as Record<string, string>;
      const maxAgeSec = parseMaxAgeSeconds(response.headers.get('cache-control'));
      certCache = {
        certs,
        expiresAt: Date.now() + maxAgeSec * 1000,
      };
      return certs;
    } finally {
      certFetchPromise = null;
    }
  })();

  return certFetchPromise;
}

function decodeJwtPart<T>(part: string): T {
  const normalized = part.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as T;
}

interface JwtHeader {
  alg?: string;
  kid?: string;
}

interface FirebaseJwtPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

/**
 * Verifies a Firebase Auth ID token (RS256) against Google's official
 * rotating x509 public certificates without exposing secrets or adding SDK bloat.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 8192) {
    throw new Error('Missing or invalid auth token');
  }

  const projectId = getFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase project ID is not configured on the server');
  }

  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed auth token');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeJwtPart<JwtHeader>(headerB64);
  const payload = decodeJwtPart<FirebaseJwtPayload>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm');
  }

  let certs = await getGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    // Key rotation: retry once with fresh certificates.
    certs = await getGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) {
    throw new Error('Token signing key not recognized');
  }

  const signedContent = `${headerB64}.${payloadB64}`;
  const sigNormalized = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadded = sigNormalized + '='.repeat((4 - (sigNormalized.length % 4)) % 4);
  const signature = Buffer.from(sigPadded, 'base64');

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(signedContent);
  verifier.end();
  const validSignature = verifier.verify(certPem, signature);
  if (!validSignature) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const skewSec = 30;
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId) {
    throw new Error('Token audience mismatch');
  }
  if (payload.iss !== expectedIssuer) {
    throw new Error('Token issuer mismatch');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Token subject missing');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - skewSec) {
    throw new Error('Auth token expired');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + skewSec) {
    throw new Error('Auth token issued-at invalid');
  }
  if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + skewSec) {
    throw new Error('Auth time invalid');
  }
  if (payload.email_verified !== true) {
    throw new Error('Verified email address required');
  }

  return {
    uid: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : '',
    emailVerified: true,
    name: typeof payload.name === 'string' ? payload.name : undefined,
  };
}

export async function requireFirebaseAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  try {
    req.firebaseUser = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    console.warn(
      'Auth verification rejected:',
      err instanceof Error ? err.message : 'unknown error',
    );
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

/**
 * Guards WebSocket upgrades against cross-site WebSocket hijacking (CSWSH).
 * Allows same-origin browser connections and non-browser clients without Origin.
 */
export function isAllowedWebSocketOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  const forwardedHost = req.headers['x-forwarded-host'];
  const rawHost = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || req.headers.host || '';
  const host = rawHost.split(',')[0]?.trim().toLowerCase();

  if (!host) return false;
  if (originUrl.host.toLowerCase() === host) return true;

  // Permit configured APP_URL host when running behind Cloud Run reverse proxy.
  const appUrl = process.env.APP_URL;
  if (appUrl) {
    try {
      if (new URL(appUrl).host.toLowerCase() === originUrl.host.toLowerCase()) {
        return true;
      }
    } catch {
      // Ignore malformed APP_URL
    }
  }

  return false;
}
