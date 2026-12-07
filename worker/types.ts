import type { MenuPermissionKey } from '../server/usersStore.ts';

export interface Env {
  ASSETS: Fetcher;
  ASTON_HUB: DurableObjectNamespace;
  SIGNAGE_BUCKET?: R2Bucket;

  // Optional Cloudflare Secrets / Env Vars
  GEMINI_API_KEY?: string;
  GOOGLE_TRANSLATE_API_KEY?: string;
  SESSION_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  APP_URL?: string;
  TURN_URL?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
}

export interface SessionTokenPayload {
  email: string;
  name: string;
  picture?: string;
  exp: number;
}

export interface ResolvedSessionUser {
  email: string;
  name: string;
  picture?: string;
  isRegistered: boolean;
  isActive: boolean;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
}

export type { MenuPermissionKey };
