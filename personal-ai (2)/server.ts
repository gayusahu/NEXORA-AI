import dotenv from 'dotenv';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

// Load .env.local first (common in Antigravity/Vite), then fallback to .env
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
dotenv.config({ path: path.resolve(process.cwd(), '.env') });
import {
  getActiveOSAdapter,
  executeAuthorizedOSAutomation,
  listAuthorizedWorkspace,
  type AutomationPermissionKey,
  type AutomationRequest,
} from './server/osAdapters';
import { collectRealSystemMetrics } from './server/systemMonitor';
import {
  scanInstalledApplications,
  searchAuthorizedWorkspaceFiles,
  parseVoiceLauncherDeterministic,
  executeVoiceLauncherAction,
  SYSTEM_SETTINGS_CATALOG,
  type VoiceLauncherShortcutInput,
  type ExecuteVoiceLauncherRequest,
  type ParsedVoiceIntent,
  type SystemSettingKey,
} from './server/voiceLauncher';
import {
  ALLOWED_MOBILE_COLLECTIONS,
  clearMobileCollection,
  createMobileCollectionItem,
  deleteMobileCollectionItem,
  directMobileAuth,
  ensureFirebaseWorkspaceUser,
  getMobileUserBundle,
  listMobileCollection,
  revokeMobileSessionToken,
  updateMobileCollectionItem,
  updateMobileUserProfile,
  verifyMobileSessionToken,
  type MobileCollectionName,
} from './server/mobileAuth';

const PORT = Number(process.env.PORT) || 3000;
const MODEL_TEXT = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';

// Load Firebase projectId for ID token verification (no secrets)
let firebaseProjectId = '';
try {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    firebaseProjectId = parsed.projectId ?? '';
  }
} catch {
  firebaseProjectId = '';
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add GEMINI_API_KEY to .env or .env.local (or AI Studio Settings > Secrets).'
    );
  }
  return new GoogleGenAI({ apiKey });
}

// ============================================================================
// Firebase Auth ID Token Verification (RS256 against Google public x509 certs)
// ============================================================================
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function fetchGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (Object.keys(cachedCerts).length > 0 && now < certsExpiresAt) {
    return cachedCerts;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase auth certificates (${resp.status})`);
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600_000;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = now + maxAgeMs;
  return cachedCerts;
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded, 'base64');
}

interface VerifiedUser {
  uid: string;
  email?: string;
  displayName?: string;
  photoURL?: string;
  emailVerified: boolean;
  authProvider: 'firebase' | 'mobile_otp';
}

interface AuthedRequest extends Request {
  user?: VerifiedUser;
  rawToken?: string;
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedUser> {
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed authentication token.');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(base64UrlDecode(headerB64).toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(base64UrlDecode(payloadB64).toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    name?: string;
    picture?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Unsupported token algorithm.');
  }
  const certs = await fetchGoogleCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error('Unrecognized signing key.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signature = base64UrlDecode(sigB64);
  if (!verifier.verify(cert, signature)) {
    throw new Error('Invalid token signature.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Authentication token expired.');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Invalid token issued-at timestamp.');
  }
  if (firebaseProjectId) {
    if (payload.aud !== firebaseProjectId) {
      throw new Error('Token audience mismatch.');
    }
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
      throw new Error('Token issuer mismatch.');
    }
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Invalid token subject.');
  }

  return {
    uid: payload.sub,
    email: payload.email,
    displayName: typeof payload.name === 'string' ? payload.name : undefined,
    photoURL: typeof payload.picture === 'string' ? payload.picture : undefined,
    emailVerified: Boolean(payload.email_verified),
    authProvider: 'firebase',
  };
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in to NEXORA AI.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token || token.length > 8192) {
    res.status(401).json({ error: 'Invalid authorization header.' });
    return;
  }
  req.rawToken = token;

  // 1. Check NEXORA Mobile OTP HMAC-SHA256 session token
  const mobilePayload = verifyMobileSessionToken(token);
  if (mobilePayload) {
    req.user = {
      uid: mobilePayload.sub,
      email: mobilePayload.phoneMasked,
      emailVerified: true,
      authProvider: 'mobile_otp',
    };
    next();
    return;
  }

  // 2. Fallback to Firebase RS256 ID Token verification
  try {
    req.user = await verifyFirebaseIdToken(token);
    next();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unauthorized';
    res.status(401).json({ error: msg });
  }
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Gemini API key permission error. Please check your key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Gemini API quota reached. Please retry shortly or check Settings > Secrets.',
    };
  }
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return { status: 503, message: raw };
  }
  return { status: 500, message: `AI request failed: ${raw.slice(0, 240)}` };
}

// ============================================================================
// Express Application & API Routes
// ============================================================================
const app = express();
app.use(express.json({ limit: '12mb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'NEXORA AI',
    platform: process.platform,
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    smsConfigured: Boolean(
      process.env.TWILIO_ACCOUNT_SID?.trim() &&
        process.env.TWILIO_AUTH_TOKEN?.trim() &&
        process.env.TWILIO_PHONE_NUMBER?.trim()
    ),
    model: MODEL_TEXT,
  });
});

// ============================================================================
// Smart Signup & Quick Login — Direct Mobile Number / Username Auth (No OTP)
// ============================================================================
const authIpHits = new Map<string, { windowStart: number; count: number }>();

function checkAuthIpRateLimit(req: Request, maxPerWindow = 30, windowMs = 15 * 60 * 1000): boolean {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const entry = authIpHits.get(ip);
  if (!entry || now - entry.windowStart >= windowMs) {
    authIpHits.set(ip, { windowStart: now, count: 1 });
    return true;
  }
  if (entry.count >= maxPerWindow) {
    return false;
  }
  entry.count += 1;
  return true;
}

app.post('/api/mobile-auth/signup', (req: Request, res: Response) => {
  try {
    if (!checkAuthIpRateLimit(req, 30)) {
      res.status(429).json({ error: 'Too many signup attempts. Please wait a few minutes.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const username = typeof body.username === 'string' ? body.username : '';
    const mobile = typeof body.mobile === 'string' ? body.mobile : '';

    const result = directMobileAuth({ mode: 'signup', username, mobile });
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        accountExists: result.accountExists,
      });
      return;
    }
    res.status(200).json({
      token: result.token,
      profile: result.profile,
      isNewUser: result.isNewUser,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to create account right now.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/mobile-auth/login', (req: Request, res: Response) => {
  try {
    if (!checkAuthIpRateLimit(req, 40)) {
      res.status(429).json({ error: 'Too many sign-in attempts. Please wait a few minutes.' });
      return;
    }
    const body = (req.body ?? {}) as Record<string, unknown>;
    const identifier =
      typeof body.identifier === 'string'
        ? body.identifier
        : typeof body.mobile === 'string'
          ? body.mobile
          : typeof body.username === 'string'
            ? body.username
            : '';

    const result = directMobileAuth({ mode: 'login', identifier });
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        accountExists: result.accountExists,
      });
      return;
    }
    res.status(200).json({
      token: result.token,
      profile: result.profile,
      isNewUser: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Sign-in failed.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/mobile-auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
  if (req.rawToken) {
    revokeMobileSessionToken(req.rawToken);
  }
  res.json({ ok: true });
});

app.get('/api/mobile-auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const bundle =
    req.user.authProvider === 'firebase'
      ? ensureFirebaseWorkspaceUser({
          uid: req.user.uid,
          email: req.user.email,
          displayName: req.user.displayName,
          photoURL: req.user.photoURL,
        })
      : getMobileUserBundle(req.user.uid);
  if (!bundle) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  res.json(bundle);
});

app.patch('/api/mobile-auth/profile', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.authProvider === 'firebase') {
    ensureFirebaseWorkspaceUser({
      uid: req.user.uid,
      email: req.user.email,
      displayName: req.user.displayName,
      photoURL: req.user.photoURL,
    });
  }
  const patch =
    req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : {};
  const updated = updateMobileUserProfile(req.user.uid, patch);
  if (!updated) {
    res.status(404).json({ error: 'User profile not found.' });
    return;
  }
  res.json({ profile: updated });
});

function parseCollectionParam(raw: string): MobileCollectionName | null {
  return ALLOWED_MOBILE_COLLECTIONS.has(raw as MobileCollectionName)
    ? (raw as MobileCollectionName)
    : null;
}

app.get('/api/mobile-auth/data/:collection', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const col = parseCollectionParam(String(req.params.collection || ''));
  if (!col) {
    res.status(400).json({ error: 'Invalid collection.' });
    return;
  }
  res.json({ items: listMobileCollection(req.user.uid, col) });
});

app.post('/api/mobile-auth/data/:collection', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.authProvider === 'firebase') {
    ensureFirebaseWorkspaceUser({
      uid: req.user.uid,
      email: req.user.email,
      displayName: req.user.displayName,
      photoURL: req.user.photoURL,
    });
  }
  const col = parseCollectionParam(String(req.params.collection || ''));
  if (!col) {
    res.status(400).json({ error: 'Invalid collection.' });
    return;
  }
  const payload =
    req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : {};
  const created = createMobileCollectionItem(req.user.uid, col, payload);
  if (!created) {
    res.status(404).json({ error: 'User workspace not found.' });
    return;
  }
  res.status(201).json({ item: created, items: listMobileCollection(req.user.uid, col) });
});

app.patch('/api/mobile-auth/data/:collection/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const col = parseCollectionParam(String(req.params.collection || ''));
  const id = String(req.params.id || '').slice(0, 80);
  if (!col || !id) {
    res.status(400).json({ error: 'Invalid collection or item id.' });
    return;
  }
  const patch =
    req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : {};
  const updated = updateMobileCollectionItem(req.user.uid, col, id, patch);
  if (!updated) {
    res.status(404).json({ error: 'Record not found.' });
    return;
  }
  res.json({ item: updated, items: listMobileCollection(req.user.uid, col) });
});

app.delete('/api/mobile-auth/data/:collection/:id', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const col = parseCollectionParam(String(req.params.collection || ''));
  const id = String(req.params.id || '').slice(0, 80);
  if (!col || !id) {
    res.status(400).json({ error: 'Invalid collection or item id.' });
    return;
  }
  deleteMobileCollectionItem(req.user.uid, col, id);
  res.json({ ok: true });
});

app.delete('/api/mobile-auth/data/:collection', requireAuth, (req: AuthedRequest, res: Response) => {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const col = parseCollectionParam(String(req.params.collection || ''));
  if (!col) {
    res.status(400).json({ error: 'Invalid collection.' });
    return;
  }
  clearMobileCollection(req.user.uid, col);
  res.json({ ok: true });
});

const ALLOWED_AGENTS = new Set(['personal', 'study', 'work', 'research', 'security']);
const ALLOWED_LANGUAGES = new Set(['English', 'Hindi', 'Hinglish']);

const AGENT_ROLES: Record<string, string> = {
  personal:
    'You are the Personal Agent inside NEXORA AI. You orchestrate voice navigation across tools, daily schedules, calendar, reminders, tasks, personal memory, habits, settings, and voice automation.',
  study:
    'You are the Study Agent inside NEXORA AI. You explain complex topics clearly, create concise revision notes, break down assignments, and generate study plans and practice questions.',
  work:
    'You are the Work Agent inside NEXORA AI. You help organize projects, prioritize tasks, draft clear professional emails and reports, and prepare structured meeting summaries.',
  research:
    'You are the Research Agent inside NEXORA AI. You synthesize complex topics, compare frameworks objectively, outline structured research briefs, and clearly distinguish verified facts from open questions.',
  security:
    'You are the Security Agent inside NEXORA AI System Guardian. You interpret authorized system health and permission reports, distinguish potential risks from confirmed threats, and provide practical privacy/security recommendations. You never claim to replace dedicated antivirus software.',
};

app.post('/api/ai/chat', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > 6000) {
      res.status(400).json({ error: 'Message must be between 1 and 6000 characters.' });
      return;
    }

    const agent = typeof body.agent === 'string' && ALLOWED_AGENTS.has(body.agent) ? body.agent : 'personal';
    const language =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language) ? body.language : 'English';
    const assistantName =
      typeof body.assistantName === 'string' && body.assistantName.trim().length > 0
        ? body.assistantName.trim().slice(0, 40)
        : 'Jarvis';

    const history = Array.isArray(body.history)
      ? body.history
          .slice(-10)
          .filter(
            (h): h is { role: string; content: string } =>
              typeof h === 'object' &&
              h !== null &&
              typeof (h as { role?: unknown }).role === 'string' &&
              typeof (h as { content?: unknown }).content === 'string'
          )
          .map((h) => ({
            role: h.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: h.content.slice(0, 1500) }],
          }))
      : [];

    const userContext =
      typeof body.userContext === 'string' ? body.userContext.slice(0, 5000) : 'No additional context provided.';

    const systemInstruction = `
You are "${assistantName}", a private personal AI assistant operating inside NEXORA AI — a personal AI operating system.
${AGENT_ROLES[agent]}

Language Preference: Respond in ${language}. If the user writes in Hindi or Hinglish, seamlessly match their natural language (Hindi, Hinglish, or English).
Safety & Honesty Rules:
- Never fabricate user activities, emails sent, files deleted, or system changes that have not occurred.
- Never claim to execute arbitrary shell commands. Only propose supported NEXORA AI actions.
- Sensitive actions (opening Private Vault, preparing email drafts, organizing/moving documents, deleting data, or changing security settings) MUST set requiresConfirmation: true.
- Never assume facts about the user beyond the authorized context below.

Authorized User Context (snapshot):
${userContext}

When the user asks to open a page/tool or perform an action (navigate to history, calendar, reminders, tasks, notes, file manager, settings, voice settings, AI agents, automation, system monitoring, security system, goals, nightly review, study tutor, expenses, daily activity, help, or return home; create a reminder, add or complete a task, save a memory, log an activity, change theme to dark/light, adjust snowfall, lock assistant, control microphone/wake word, switch workspace, run a saved custom skill, start a focus timer, run a system monitoring check, execute an authorized OS automation task like creating a folder / opening a folder / launching an app / adjusting volume or brightness, open the Private Vault, organize documents, or draft an email), include one or more items in "proposedActions".
Supported action types:
- navigate_to (requiresConfirmation: false, paramsJson: {"page":"assistant|history|calendar|reminders|workspaces|memory|documents|agents|workflows|guardian|security|settings|voice-settings|help|activity|nightly-review|goals|study-tutor|expenses"})
- voice_control (requiresConfirmation: false, paramsJson: {"action":"mute|unmute|stop_listening|enable_wake_word|disable_wake_word"})
- create_reminder (requiresConfirmation: false, paramsJson: {"title":"...","dueAt":"YYYY-MM-DDTHH:mm","priority":"low|medium|high","recurrence":"once|daily|weekly|monthly","notes":"..."})
- create_task (requiresConfirmation: false, paramsJson: {"title":"...","workspace":"personal|study|work|coding|business","priority":"low|medium|high","dueDate":"YYYY-MM-DD"})
- complete_task (requiresConfirmation: false, paramsJson: {"titleQuery":"..."})
- save_memory (requiresConfirmation: false, paramsJson: {"title":"...","content":"...","category":"fact|preference|idea|document_ref|context"})
- log_activity (requiresConfirmation: false, paramsJson: {"title":"...","category":"study|work|project|meeting|task|note|other","durationMinutes":30,"notes":"..."})
- os_automation (requiresConfirmation: true, paramsJson: {"operation":"create_folder|list_workspace|open_folder|launch_app|close_app|adjust_volume|adjust_brightness|toggle_wifi|toggle_bluetooth","folderName":"...","appName":"chrome|browser|notepad|calculator|files","direction":"up|down|mute|unmute","enable":true})
- set_theme (requiresConfirmation: false, paramsJson: {"theme":"dark|light"})
- snowfall_control (requiresConfirmation: false, paramsJson: {"enabled":true,"speed":"slow|medium|brisk","intensity":"subtle|normal|dense"})
- lock_assistant (requiresConfirmation: false, paramsJson: "{}")
- switch_workspace (requiresConfirmation: false, paramsJson: {"workspace":"personal|study|work|coding|business"})
- run_skill (requiresConfirmation: false, paramsJson: {"skillName":"..."})
- start_focus_timer (requiresConfirmation: false, paramsJson: {"minutes":25,"label":"Focus Session"})
- open_vault (requiresConfirmation: true, paramsJson: "{}")
- prepare_email_draft (requiresConfirmation: true, paramsJson: {"to":"...","subject":"...","body":"..."})
- organize_documents (requiresConfirmation: true, paramsJson: {"targetFolder":"..."})
- system_security_check (requiresConfirmation: false, paramsJson: "{}")

Keep replies concise, intelligent, warm, and crisp for spoken voice feedback (usually 1–3 clear sentences unless explaining a complex topic).
`.trim();

    const ai = getGeminiClient();
    const contents = [
      ...history,
      {
        role: 'user',
        parts: [{ text: message }],
      },
    ];

    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Natural, helpful response from the personal AI assistant.',
            },
            proposedActions: {
              type: Type.ARRAY,
              description: 'Structured approved actions parsed from the user command, if any.',
              items: {
                type: Type.OBJECT,
                properties: {
                  type: { type: Type.STRING },
                  label: { type: Type.STRING },
                  requiresConfirmation: { type: Type.BOOLEAN },
                  paramsJson: {
                    type: Type.STRING,
                    description: 'Valid JSON object string containing action parameters.',
                  },
                },
                required: ['type', 'label', 'requiresConfirmation', 'paramsJson'],
              },
            },
          },
          required: ['reply', 'proposedActions'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      reply?: string;
      proposedActions?: Array<{
        type: string;
        label: string;
        requiresConfirmation: boolean;
        paramsJson: string;
      }>;
    };

    const safeActions = Array.isArray(parsed.proposedActions)
      ? parsed.proposedActions.slice(0, 6).map((act) => {
          let params: Record<string, unknown> = {};
          try {
            const p = JSON.parse(act.paramsJson || '{}');
            if (p && typeof p === 'object') params = p as Record<string, unknown>;
          } catch {
            params = {};
          }
          const sensitiveTypes = new Set([
            'open_vault',
            'prepare_email_draft',
            'organize_documents',
            'os_automation',
          ]);
          return {
            type: String(act.type || ''),
            label: String(act.label || 'Run action').slice(0, 120),
            requiresConfirmation: Boolean(act.requiresConfirmation) || sensitiveTypes.has(act.type),
            params,
          };
        })
      : [];

    res.json({
      reply: parsed.reply || `I'm ready to help.`,
      proposedActions: safeActions,
      agent,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
]);

app.post('/api/ai/document', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const docName = typeof body.docName === 'string' ? body.docName.slice(0, 200) : 'Untitled Document';
    const action = typeof body.action === 'string' ? body.action : 'summarize';
    const question = typeof body.question === 'string' ? body.question.slice(0, 1500) : '';
    const language =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language) ? body.language : 'English';
    const contentText = typeof body.contentText === 'string' ? body.contentText.slice(0, 180000) : '';
    const inlineBase64 = typeof body.inlineBase64 === 'string' ? body.inlineBase64 : '';
    const mimeType = typeof body.mimeType === 'string' ? body.mimeType : 'text/plain';

    if (!contentText && !inlineBase64) {
      res.status(400).json({ error: 'Provide either document text or a supported file upload.' });
      return;
    }

    const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];

    if (inlineBase64) {
      if (!ALLOWED_DOC_MIMES.has(mimeType)) {
        res.status(400).json({ error: `Unsupported file type: ${mimeType}` });
        return;
      }
      if (inlineBase64.length > 10_000_000) {
        res.status(400).json({ error: 'File payload exceeds the 7MB limit for AI analysis.' });
        return;
      }
      parts.push({ inlineData: { mimeType, data: inlineBase64 } });
    }

    const taskPrompts: Record<string, string> = {
      summarize: `Provide a clear, structured summary of "${docName}" with key takeaways, important dates/numbers, and recommended next actions. Ground every point strictly in the document and cite "${docName}" as the source.`,
      qa: `Answer the user's question strictly using the contents of "${docName}". Cite specific passages or sections from "${docName}". If the document does not contain the answer, explicitly state that it is not found in "${docName}". Question: ${question}`,
      extract: `Extract all important structured information from "${docName}" (entities, key facts, dates, action items, definitions) in clean sections. Cite "${docName}".`,
      study_notes: `Create concise, exam-ready revision short notes from "${docName}" with clear headings, key concepts, and quick recall points. Cite "${docName}".`,
    };

    const instructionText = taskPrompts[action] || taskPrompts.summarize;
    if (contentText) {
      parts.push({
        text: `Source Document Name: ${docName}\n\nDocument Content:\n${contentText}\n\nTask (respond in ${language}):\n${instructionText}`,
      });
    } else {
      parts.push({
        text: `Source Document Name: ${docName}\n\nTask (respond in ${language}):\n${instructionText}`,
      });
    }

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents: { parts },
      config: {
        systemInstruction:
          'You are the NEXORA AI Document Understanding Engine. Ground all answers strictly in the supplied document. Never hallucinate facts not present in the source. Always reference the source filename.',
      },
    });

    res.json({
      result: response.text || 'Unable to extract output from this document.',
      source: docName,
      action,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/nightly-review', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const assistantName =
      typeof body.assistantName === 'string' && body.assistantName.trim()
        ? body.assistantName.trim().slice(0, 40)
        : 'Jarvis';
    const language =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language) ? body.language : 'English';
    const reviewDate = typeof body.reviewDate === 'string' ? body.reviewDate.slice(0, 20) : new Date().toISOString().slice(0, 10);
    const snapshot = typeof body.snapshot === 'string' ? body.snapshot.slice(0, 12000) : '{}';

    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents: `Date: ${reviewDate}\nAuthorized Daily Snapshot:\n${snapshot}\n\nGenerate today's Nightly AI Review and Proactive Anticipation recommendations in ${language}.`,
      config: {
        systemInstruction: `You are ${assistantName}, generating the NEXORA AI Nightly Review.
CRITICAL INTEGRITY RULES:
- Base your report EXCLUSIVELY on the provided authorized daily snapshot (logged activities, tasks, reminders, goals, expenses).
- NEVER invent meetings, study sessions, or tasks that are not in the snapshot.
- Explicitly note what data is missing or unlogged in "missingDataNotes" (e.g., if no study activities or meetings were logged today).
- Provide calm, constructive, realistic recommendations for tomorrow without unrealistic promises.`,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            greeting: { type: Type.STRING },
            summary: { type: Type.STRING },
            completedHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
            pendingItems: { type: Type.ARRAY, items: { type: Type.STRING } },
            missingDataNotes: { type: Type.STRING },
            tomorrowPlan: { type: Type.STRING },
            proactiveSuggestions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  reason: { type: Type.STRING },
                  suggestedAction: { type: Type.STRING },
                },
                required: ['title', 'reason', 'suggestedAction'],
              },
            },
          },
          required: [
            'greeting',
            'summary',
            'completedHighlights',
            'pendingItems',
            'missingDataNotes',
            'tomorrowPlan',
            'proactiveSuggestions',
          ],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json(parsed);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/ai/study-tutor', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const mode = typeof body.mode === 'string' ? body.mode : 'guide';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 1200) : '';
    const language =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language) ? body.language : 'English';
    const level = typeof body.level === 'string' ? body.level.slice(0, 60) : 'Intermediate';

    if (!topic) {
      res.status(400).json({ error: 'Please enter a topic to study.' });
      return;
    }

    const ai = getGeminiClient();

    if (mode === 'mcq') {
      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: `Create 5 multiple-choice practice questions on "${topic}" at a ${level} level in ${language}.`,
        config: {
          systemInstruction:
            'You are the NEXORA AI Study Tutor. Generate accurate, exam-focused multiple-choice questions with 4 distinct options, the 0-based correctIndex, and a concise explanation.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topic: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['question', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['topic', 'questions'],
          },
        },
      });
      res.json({ mode: 'mcq', data: JSON.parse((response.text ?? '{}').trim()) });
      return;
    }

    // Structured Complete Topic Study Guide (Introduction, Definition, Main Stages, Important Points, Examples, Q&A, Short Revision Summary)
    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents: `Prepare a complete, easy-to-understand study guide for the topic "${topic}" (${level} level) in ${language}.`,
      config: {
        systemInstruction:
          'You are the NEXORA AI Study Tutor. Produce clear, accurate, exam-ready study material in English, Hindi, or Hinglish as requested. Organize every response strictly into the requested JSON sections.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            topic: { type: Type.STRING },
            introduction: { type: Type.STRING },
            definition: { type: Type.STRING },
            mainStages: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
                required: ['title', 'detail'],
              },
            },
            importantPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
            examples: { type: Type.ARRAY, items: { type: Type.STRING } },
            importantQA: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  question: { type: Type.STRING },
                  answer: { type: Type.STRING },
                },
                required: ['question', 'answer'],
              },
            },
            shortSummary: { type: Type.STRING },
          },
          required: [
            'topic',
            'introduction',
            'definition',
            'mainStages',
            'importantPoints',
            'examples',
            'importantQA',
            'shortSummary',
          ],
        },
      },
    });

    res.json({ mode: 'guide', guide: JSON.parse((response.text ?? '{}').trim()) });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ---------------------------------------------------------------------------
// POST /api/ai/playzone — NEXORA AI Play Zone Intelligence Engine
// ---------------------------------------------------------------------------
app.post('/api/ai/playzone', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body ?? {};
    const action = typeof body.action === 'string' ? body.action : '';
    const difficulty =
      body.difficulty === 'easy' || body.difficulty === 'hard' ? body.difficulty : 'medium';
    const language =
      body.language === 'Hindi' || body.language === 'Hinglish' ? body.language : 'English';
    const topic = typeof body.topic === 'string' ? body.topic.trim().slice(0, 100) : 'General Knowledge';

    const ai = getGeminiClient();

    if (action === 'quiz_pack') {
      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: `Generate 5 engaging ${difficulty}-difficulty trivia quiz questions on "${topic}" in ${language}. Each must have 4 distinct options, exact 0-based correctIndex, and a crisp 1-sentence explanation.`,
        config: {
          systemInstruction:
            'You are NEXORA AI hosting AI Quiz Battle. Ensure every factual answer is 100% verified and unambiguous.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topic: { type: Type.STRING },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    correctIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['question', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['topic', 'questions'],
          },
        },
      });
      res.json({ action, data: JSON.parse((response.text ?? '{}').trim()) });
      return;
    }

    if (action === 'riddle') {
      const previous = Array.isArray(body.previous)
        ? body.previous.slice(-6).map((x: unknown) => String(x).slice(0, 60)).join(', ')
        : '';
      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: `Create 1 clever ${difficulty}-difficulty riddle in ${language}. Avoid these previous answers: ${previous || 'none'}. Provide 3 progressive hints, a 1-2 word canonical answer, accepted aliases, and a short explanation.`,
        config: {
          systemInstruction:
            'You are NEXORA AI hosting Riddle Challenge. Return a fun, fair, solvable riddle with clean JSON.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              riddle: { type: Type.STRING },
              answer: { type: Type.STRING },
              aliases: { type: Type.ARRAY, items: { type: Type.STRING } },
              hints: { type: Type.ARRAY, items: { type: Type.STRING } },
              explanation: { type: Type.STRING },
            },
            required: ['riddle', 'answer', 'aliases', 'hints', 'explanation'],
          },
        },
      });
      res.json({ action, data: JSON.parse((response.text ?? '{}').trim()) });
      return;
    }

    if (action === 'word_puzzle') {
      const avoid = Array.isArray(body.previous)
        ? body.previous.slice(-8).map((x: unknown) => String(x).slice(0, 30)).join(', ')
        : '';
      const lenRule = difficulty === 'easy' ? '5 letters' : difficulty === 'hard' ? '7 to 8 letters' : '6 letters';
      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: `Pick 1 real single English word (${lenRule}, A-Z letters only, no spaces or hyphens) for a Word Puzzle. Avoid: ${avoid || 'none'}. Provide category, 1 short clue, and 3 progressive hints (hints can be in ${language}).`,
        config: {
          systemInstruction:
            'You are NEXORA AI hosting Word Puzzle. Return only a clean uppercase A-Z word with helpful clues.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              word: { type: Type.STRING },
              category: { type: Type.STRING },
              clue: { type: Type.STRING },
              hints: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['word', 'category', 'clue', 'hints'],
          },
        },
      });
      res.json({ action, data: JSON.parse((response.text ?? '{}').trim()) });
      return;
    }

    if (action === 'twenty_questions_host') {
      const secret = typeof body.secret === 'string' ? body.secret.slice(0, 80) : '';
      const question = typeof body.question === 'string' ? body.question.slice(0, 240) : '';
      const qCount = Number(body.questionCount) || 1;
      if (!secret || !question) {
        res.status(400).json({ error: 'Secret and question are required.' });
        return;
      }
      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: `Secret object/concept: "${secret}". Player's question #${qCount}: "${question}". Reply in ${language}. Did the player correctly guess the secret? Answer truthfully with "Yes", "No", "Sometimes / Partially", or "Correct!" plus a friendly 1-sentence response without revealing the secret unless guessed.`,
        config: {
          systemInstruction:
            'You are NEXORA AI hosting 20 Questions. Be accurate, fair, and never leak the secret word unless the player explicitly guessed it.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              verdict: { type: Type.STRING },
              guessedCorrectly: { type: Type.BOOLEAN },
              reply: { type: Type.STRING },
            },
            required: ['verdict', 'guessedCorrectly', 'reply'],
          },
        },
      });
      res.json({ action, data: JSON.parse((response.text ?? '{}').trim()) });
      return;
    }

    if (action === 'twenty_questions_guesser') {
      const history = Array.isArray(body.history)
        ? body.history
            .slice(-20)
            .map((h: { q?: string; a?: string }, idx: number) => `Q${idx + 1}: ${String(h?.q || '').slice(0, 140)} -> ${String(h?.a || '').slice(0, 40)}`)
            .join('\n')
        : '';
      const qNum = Number(body.questionNumber) || 1;
      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: `You are playing 20 Questions as the AI GUESSER in ${language}. Question number ${qNum} of 20.\nPrevious Q&A:\n${history || 'None yet — start with a broad high-information question (e.g., Is it a living thing?).'}\nAsk ONE sharp Yes/No question to narrow down what the user is thinking of, OR make a specific final guess if confident or on question 18-20.`,
        config: {
          systemInstruction:
            'You are NEXORA AI playing 20 Questions as the guesser. Ask concise, strategic binary-splitting questions.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              question: { type: Type.STRING },
              isGuess: { type: Type.BOOLEAN },
              guessName: { type: Type.STRING },
            },
            required: ['question', 'isGuess', 'guessName'],
          },
        },
      });
      res.json({ action, data: JSON.parse((response.text ?? '{}').trim()) });
      return;
    }

    if (action === 'coach_hint') {
      const game = typeof body.game === 'string' ? body.game.slice(0, 60) : 'game';
      const stateSummary = typeof body.stateSummary === 'string' ? body.stateSummary.slice(0, 800) : '';
      const response = await ai.models.generateContent({
        model: MODEL_TEXT,
        contents: `Game: ${game} (${difficulty}). Current state / move context: ${stateSummary}. Give a friendly 2-sentence coaching tip or mistake explanation in ${language}.`,
        config: {
          systemInstruction:
            'You are NEXORA AI, a friendly, sharp game partner. Give concise, accurate strategic tips without making up illegal moves.',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      res.json({ action, data: { tip: (response.text ?? 'Keep controlling the center and watch for forks!').trim() } });
      return;
    }

    res.status(400).json({ error: 'Unsupported Play Zone AI action.' });
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// ============================================================================
// Authorized Cross-Platform OS Automation Endpoints (Windows / macOS / Linux)
// ============================================================================
const ALLOWED_AUTOMATION_OPS = new Set<AutomationRequest['operation']>([
  'create_folder',
  'list_workspace',
  'open_folder',
  'launch_app',
  'close_app',
  'adjust_volume',
  'adjust_brightness',
  'toggle_wifi',
  'toggle_bluetooth',
]);

const ALLOWED_AUTOMATION_PERMS = new Set<AutomationPermissionKey>([
  'open_close_apps',
  'manage_files',
  'system_settings',
  'volume_brightness',
  'wifi_bluetooth',
  'launch_apps',
  'system_operations',
]);

app.get('/api/automation/capabilities', requireAuth, async (_req: AuthedRequest, res: Response) => {
  try {
    const adapter = getActiveOSAdapter();
    const [capabilities, workspaceEntries] = await Promise.all([
      adapter.getCapabilities(),
      listAuthorizedWorkspace(),
    ]);
    res.json({ ...capabilities, workspaceEntries });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to read OS adapter capabilities.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/automation/execute', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = req.body as Record<string, unknown>;
    const operation = String(body.operation || '') as AutomationRequest['operation'];
    if (!ALLOWED_AUTOMATION_OPS.has(operation)) {
      res.status(400).json({ error: 'Unsupported or unapproved automation operation.' });
      return;
    }

    const grantedRaw = Array.isArray(body.grantedPermissions) ? body.grantedPermissions : [];
    const grantedPermissions = grantedRaw
      .map((p) => String(p) as AutomationPermissionKey)
      .filter((p) => ALLOWED_AUTOMATION_PERMS.has(p));

    const params =
      body.params && typeof body.params === 'object' && !Array.isArray(body.params)
        ? (body.params as Record<string, unknown>)
        : {};

    const result = await executeAuthorizedOSAutomation({
      operation,
      params,
      grantedPermissions,
    });
    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Automation execution failed.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================================
// Universal Voice Control & App Launcher Endpoints (Windows 10/11 + POSIX)
// ============================================================================
const ALLOWED_VOICE_LAUNCHER_ACTIONS = new Set<ExecuteVoiceLauncherRequest['action']>([
  'open_app',
  'open_multiple',
  'switch_app',
  'close_app',
  'open_system_setting',
  'volume',
  'brightness',
  'open_folder',
  'create_folder',
]);

app.get('/api/voice-launcher/registry', requireAuth, async (_req: AuthedRequest, res: Response) => {
  try {
    const registry = await scanInstalledApplications(false);
    res.json(registry);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to scan installed applications.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/voice-launcher/scan', requireAuth, async (_req: AuthedRequest, res: Response) => {
  try {
    const registry = await scanInstalledApplications(true);
    res.json(registry);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to rescan installed applications.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/voice-launcher/search-files', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const query = typeof body.query === 'string' ? body.query.slice(0, 80) : '';
    const items = await searchAuthorizedWorkspaceFiles(query);
    res.json({ query, items });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'File search failed.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/voice-launcher/intent', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const utterance = typeof body.utterance === 'string' ? body.utterance.trim().slice(0, 400) : '';
    if (!utterance) {
      res.status(400).json({ error: 'Voice utterance is required.' });
      return;
    }

    const language =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language) ? body.language : 'English';

    const shortcuts: VoiceLauncherShortcutInput[] = Array.isArray(body.shortcuts)
      ? body.shortcuts.slice(0, 30).filter(
          (s): s is VoiceLauncherShortcutInput =>
            typeof s === 'object' &&
            s !== null &&
            typeof (s as { id?: unknown }).id === 'string' &&
            typeof (s as { phrase?: unknown }).phrase === 'string' &&
            typeof (s as { label?: unknown }).label === 'string' &&
            Array.isArray((s as { actions?: unknown }).actions)
        )
      : [];

    // 1. Fast deterministic multilingual matcher (English / Hindi / Hinglish)
    const fastIntent = await parseVoiceLauncherDeterministic(utterance, shortcuts);
    if (fastIntent) {
      res.json(fastIntent);
      return;
    }

    // 2. Gemini AI NLU fallback for complex or conversational Hindi / English / Hinglish phrasings
    const registry = await scanInstalledApplications(false);
    const ai = getGeminiClient();

    const appSummary = registry.apps
      .slice(0, 40)
      .map((a) => `${a.id}: ${a.name} (aliases: ${a.aliases.slice(0, 4).join(', ')}; installed: ${a.installed})`)
      .join('\n');

    const settingsSummary = SYSTEM_SETTINGS_CATALOG.map(
      (s) => `${s.key}: ${s.label} (${s.aliases.slice(0, 3).join(', ')})`
    ).join('\n');

    const shortcutSummary = shortcuts.map((s) => `${s.id}: "${s.phrase}" -> ${s.label}`).join('\n');

    const response = await ai.models.generateContent({
      model: MODEL_TEXT,
      contents: `User voice command (preferred language: ${language}): "${utterance}"\n\nVerified App Registry:\n${appSummary}\n\nVerified System Settings:\n${settingsSummary}\n\nCustom Shortcuts:\n${shortcutSummary || 'None'}\n\nClassify the user's intent strictly using ONLY verified app IDs or setting keys from the lists above. Never invent shell commands.`,
      config: {
        systemInstruction: `You are the NEXORA Universal Voice Control Intent Engine.
Understand English, Hindi, and Hinglish naturally (e.g., "Chrome kholo", "Mujhe VS Code aur Chrome open karke do", "Bluetooth setting dikhao", "Awaz kam karo", "File dhundo notes").
Security Rules:
- If the user asks to run terminal commands, delete files, uninstall/install software, or modify critical system registry/files, set intent="blocked_destructive" and requiresConfirmation=true.
- If the user wants to close an app, set intent="close_app" and requiresConfirmation=true.
- Only return appIds that exist verbatim in the Verified App Registry above, and settingKey that exists verbatim in Verified System Settings.
- Provide a warm, crisp spokenResponse in the user's language (English, Hindi, or Hinglish).`,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent: {
              type: Type.STRING,
              description:
                'One of: open_app, open_multiple, switch_app, close_app, open_system_setting, volume, brightness, search_files, open_folder, open_project, run_shortcut, blocked_destructive, not_found',
            },
            confidence: { type: Type.NUMBER },
            detectedLanguage: { type: Type.STRING },
            appIds: { type: Type.ARRAY, items: { type: Type.STRING } },
            settingKey: { type: Type.STRING },
            direction: { type: Type.STRING },
            numericValue: { type: Type.INTEGER },
            searchQuery: { type: Type.STRING },
            shortcutId: { type: Type.STRING },
            requiresConfirmation: { type: Type.BOOLEAN },
            blockedReason: { type: Type.STRING },
            spokenResponse: { type: Type.STRING },
          },
          required: ['intent', 'confidence', 'detectedLanguage', 'appIds', 'requiresConfirmation', 'spokenResponse'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      intent?: ParsedVoiceIntent['intent'];
      confidence?: number;
      detectedLanguage?: 'English' | 'Hindi' | 'Hinglish';
      appIds?: string[];
      settingKey?: string;
      direction?: 'up' | 'down' | 'mute' | 'unmute' | 'set';
      numericValue?: number;
      searchQuery?: string;
      shortcutId?: string;
      requiresConfirmation?: boolean;
      blockedReason?: string;
      spokenResponse?: string;
    };

    const validAppMap = new Map(registry.apps.map((a) => [a.id, a]));
    const verifiedApps = (Array.isArray(parsed.appIds) ? parsed.appIds : [])
      .map((id) => validAppMap.get(id))
      .filter((a): a is NonNullable<typeof a> => Boolean(a));

    const validSettingKeys = new Set(SYSTEM_SETTINGS_CATALOG.map((s) => s.key));
    const settingKey =
      parsed.settingKey && validSettingKeys.has(parsed.settingKey as SystemSettingKey)
        ? (parsed.settingKey as SystemSettingKey)
        : undefined;

    // Fuzzy suggestions if not_found
    const cleanLower = utterance.toLowerCase();
    const suggestions =
      verifiedApps.length === 0
        ? registry.apps
            .filter(
              (a) =>
                a.name.toLowerCase().includes(cleanLower) ||
                cleanLower.split(/\s+/).some((tok) => tok.length >= 3 && a.name.toLowerCase().includes(tok))
            )
            .slice(0, 5)
        : [];

    const validIntents = new Set<ParsedVoiceIntent['intent']>([
      'open_app',
      'open_multiple',
      'switch_app',
      'close_app',
      'open_system_setting',
      'volume',
      'brightness',
      'search_files',
      'open_folder',
      'open_project',
      'run_shortcut',
      'blocked_destructive',
      'not_found',
    ]);

    const finalIntent: ParsedVoiceIntent['intent'] =
      parsed.intent && validIntents.has(parsed.intent) ? parsed.intent : 'not_found';

    const result: ParsedVoiceIntent = {
      intent: finalIntent,
      confidence: typeof parsed.confidence === 'number' ? Math.max(0, Math.min(1, parsed.confidence)) : 0.75,
      detectedLanguage:
        parsed.detectedLanguage === 'Hindi' || parsed.detectedLanguage === 'Hinglish'
          ? parsed.detectedLanguage
          : 'English',
      targets:
        verifiedApps.length > 0
          ? verifiedApps.map((a) => a.id)
          : settingKey
            ? [settingKey]
            : parsed.searchQuery
              ? [parsed.searchQuery]
              : [],
      appMatches: verifiedApps,
      settingKey,
      direction:
        parsed.direction && ['up', 'down', 'mute', 'unmute', 'set'].includes(parsed.direction)
          ? parsed.direction
          : undefined,
      numericValue: typeof parsed.numericValue === 'number' ? parsed.numericValue : undefined,
      searchQuery: typeof parsed.searchQuery === 'string' ? parsed.searchQuery.slice(0, 80) : undefined,
      shortcutId: typeof parsed.shortcutId === 'string' ? parsed.shortcutId.slice(0, 80) : undefined,
      requiresConfirmation:
        Boolean(parsed.requiresConfirmation) ||
        finalIntent === 'close_app' ||
        finalIntent === 'blocked_destructive' ||
        Boolean(settingKey && SYSTEM_SETTINGS_CATALOG.find((s) => s.key === settingKey)?.sensitive),
      blockedReason: typeof parsed.blockedReason === 'string' ? parsed.blockedReason.slice(0, 240) : undefined,
      spokenResponse:
        typeof parsed.spokenResponse === 'string' && parsed.spokenResponse.trim()
          ? parsed.spokenResponse.trim().slice(0, 300)
          : 'I could not recognize an installed application or setting for that command. Try searching below.',
      suggestions,
    };

    res.json(result);
  } catch (err) {
    const formatted = formatGeminiError(err);
    res.status(formatted.status).json({ error: formatted.message });
  }
});

app.post('/api/voice-launcher/execute', requireAuth, async (req: AuthedRequest, res: Response) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = String(body.action || '') as ExecuteVoiceLauncherRequest['action'];
    if (!ALLOWED_VOICE_LAUNCHER_ACTIONS.has(action)) {
      res.status(400).json({ error: 'Unsupported or unverified voice launcher action.' });
      return;
    }

    const grantedRaw = Array.isArray(body.grantedPermissions) ? body.grantedPermissions : [];
    const grantedPermissions = grantedRaw
      .map((p) => String(p) as AutomationPermissionKey)
      .filter((p) => ALLOWED_AUTOMATION_PERMS.has(p));

    const result = await executeVoiceLauncherAction({
      action,
      appIds: Array.isArray(body.appIds) ? body.appIds.map((x) => String(x).slice(0, 80)) : undefined,
      settingKey: typeof body.settingKey === 'string' ? (body.settingKey as SystemSettingKey) : undefined,
      direction:
        typeof body.direction === 'string' && ['up', 'down', 'mute', 'unmute', 'set'].includes(body.direction)
          ? (body.direction as ExecuteVoiceLauncherRequest['direction'])
          : undefined,
      numericValue: typeof body.numericValue === 'number' ? body.numericValue : undefined,
      folderName: typeof body.folderName === 'string' ? body.folderName.slice(0, 80) : undefined,
      confirmed: Boolean(body.confirmed),
      grantedPermissions,
    });

    res.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Voice launcher execution failed.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================================
// Real-Time Host System Monitoring Endpoint (No Dummy Data)
// ============================================================================
app.get('/api/system/metrics', requireAuth, async (_req: AuthedRequest, res: Response) => {
  try {
    const metrics = await collectRealSystemMetrics();
    res.json(metrics);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed reading host system metrics.';
    res.status(500).json({ error: msg });
  }
});

// ============================================================================
// Vite Dev Middleware / Production Static Hosting
// ============================================================================
async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXORA AI server running at http://localhost:${PORT} (network: http://0.0.0.0:${PORT})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEXORA AI server:', err);
  process.exit(1);
});
