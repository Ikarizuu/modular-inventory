import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { z } from "zod";

export const settingsPath = "/settings/sheets-sync";
export const callbackPath = "/api/sync/google/callback";
export const scope = "https://www.googleapis.com/auth/drive.file";
export const fileId = z.string().regex(/^[A-Za-z0-9_-]{10,200}$/);
const tokenEndpoint = "https://oauth2.googleapis.com/token";

export function sheetsConfig() {
  const client = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  const redirect = process.env.GOOGLE_REDIRECT_URI;
  const pickerKey = process.env.GOOGLE_PICKER_API_KEY;
  const project = process.env.GOOGLE_CLOUD_PROJECT_NUMBER;
  const key = process.env.GOOGLE_SHEETS_TOKEN_KEY;
  const app = process.env.NEXT_PUBLIC_APP_URL;
  if (!client || !secret || !redirect || !pickerKey || !project || !/^\d+$/.test(project) ||
    !key || !/^[a-fA-F0-9]{64}$/.test(key) || !app || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const url = new URL(app);
    const secure = url.protocol === "https:";
    if (!secure && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname))) return null;
    if (redirect !== url.origin + callbackPath) return null;
    return { client, secret, redirect, pickerKey, project, key: Buffer.from(key, "hex"), origin: url.origin, secure };
  } catch {
    return null;
  }
}

export type SheetsConfig = NonNullable<ReturnType<typeof sheetsConfig>>;

// Different associated data separates OAuth cookies from stored refresh tokens.
export function seal(config: SheetsConfig, purpose: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.key, iv);
  cipher.setAAD(Buffer.from(purpose));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function unseal(config: SheetsConfig, purpose: string, value: string) {
  const buffer = Buffer.from(value, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", config.key, buffer.subarray(0, 12));
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(buffer.subarray(12, 28));
  return Buffer.concat([decipher.update(buffer.subarray(28)), decipher.final()]).toString("utf8");
}

export function authorization(config: SheetsConfig) {
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.client, redirect_uri: config.redirect, response_type: "code", scope,
    access_type: "offline", prompt: "consent select_account", state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
  }).toString();
  return { state, verifier, url };
}

const credentials = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1).optional(),
  scope: z.string().optional(),
});

async function tokens(config: SheetsConfig, params: Record<string, string>) {
  const response = await fetch(tokenEndpoint, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
    body: new URLSearchParams({ client_id: config.client, client_secret: config.secret, ...params }),
  });
  if (!response.ok) throw new Error("Google authorization failed");
  const result = credentials.parse(await response.json());
  if (result.scope && result.scope.trim() !== scope) throw new Error("Unexpected Google permissions");
  return result;
}

export async function exchange(config: SheetsConfig, code: string, verifier: string) {
  const result = await tokens(config, {
    grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: config.redirect,
  });
  if (!result.refresh_token) throw new Error("Missing offline grant");
  return result.refresh_token;
}

export async function accessToken(config: SheetsConfig, refreshToken: string) {
  const result = await tokens(config, { grant_type: "refresh_token", refresh_token: refreshToken });
  return result.access_token;
}

async function metadata(url: string, token: string) {
  const response = await fetch(url, {
    headers: { Authorization: "Bearer " + token }, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw new Error("Spreadsheet unavailable");
  return response.json();
}

export async function editableSpreadsheet(id: string, token: string) {
  const sheet = fileId.parse(id);
  const file = await metadata("https://www.googleapis.com/drive/v3/files/" + sheet +
    "?supportsAllDrives=true&fields=id,mimeType,trashed,capabilities(canEdit)", token);
  if (file.id !== sheet || file.trashed || file.mimeType !== "application/vnd.google-apps.spreadsheet" ||
    file.capabilities?.canEdit !== true) return null;
  const data = await metadata("https://sheets.googleapis.com/v4/spreadsheets/" + sheet +
    "?fields=spreadsheetId,properties(title)", token);
  return z.object({
    spreadsheetId: z.literal(sheet), properties: z.object({ title: z.string().min(1).max(512) }),
  }).parse(data);
}

export async function revoke(refreshToken: string) {
  const response = await fetch("https://oauth2.googleapis.com/revoke", {
    method: "POST", body: new URLSearchParams({ token: refreshToken }),
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000),
  });
  return response.ok;
}
