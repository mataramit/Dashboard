import type { MenuPermissionKey, UserAuthType } from '../server/usersStore.ts';

export interface Env {
  ASSETS: Fetcher;
  ASTON_HUB: DurableObjectNamespace;
  SIGNAGE_BUCKET?: R2Bucket;

  // Optional Cloudflare Secrets / Env Vars
  GEMINI_API_KEY?: string;
  GOOGLE_TRANSLATE_API_KEY?: string;
  SESSION_SECRET?: string;
  ADMIN_DEFAULT_USERNAME?: string;
  ADMIN_DEFAULT_PASSWORD?: string;
  APP_URL?: string;
  TURN_URL?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
  ADMIN_REMOTE_PASSCODE?: string;
  FONNTE_TOKEN?: string;
  WA_GATEWAY_URL?: string;
  WA_GATEWAY_TOKEN?: string;
}

export interface SessionTokenPayload {
  email: string;
  name: string;
  picture?: string;
  authType?: UserAuthType;
  username?: string;
  exp: number;
}

export interface ResolvedSessionUser {
  email: string;
  contactEmail?: string;
  name: string;
  picture?: string;
  authType: UserAuthType;
  username?: string;
  department?: string;
  whatsappNumber?: string;
  isDepartmentAdmin?: boolean;
  isRegistered: boolean;
  isActive: boolean;
  isOwner: boolean;
  permissions: MenuPermissionKey[];
}

export type { MenuPermissionKey, UserAuthType };
