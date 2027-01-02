import type { Express, Request, Response } from "express";

export const NO_ACCOUNT_FOUND_MESSAGE = "No account found. Tap Get Started to join.";

export interface AuthGuardDeps {
  verifyFirebaseIdToken: (
    token: string
  ) => Promise<{ uid: string; email?: string; email_verified?: boolean } | null>;
  getUserDoc: (
    uid: string,
    userToken: string
  ) => Promise<{ exists: boolean; data: () => Record<string, any> | null } | null>;
  isServerAdminEmail: (email?: string | null) => boolean;
}

export interface VerifyExistingAccountResult {
  status: number;
  body:
    | { success: true; allowed: true; uid: string }
    | { success: false; allowed: false; code: string; error: string };
}

/**
 * Pure server-side verification logic (unit-testable without Express sockets).
 * Enforces that Sign In only accepts already-registered accounts whose profile exists
 * in Firestore (never auto-creating accounts for Google, Apple, or email sign-in).
 */
export async function evaluateExistingAccountLogin(
  params: {
    authHeader?: string;
    isNewAuthUser?: boolean;
  },
  deps: AuthGuardDeps
): Promise<VerifyExistingAccountResult> {
  const header = String(params.authHeader || "").trim();
  if (!header.startsWith("Bearer ")) {
    return {
      status: 401,
      body: {
        success: false,
        allowed: false,
        code: "AUTH_TOKEN_REQUIRED",
        error: "Authentication token required.",
      },
    };
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    return {
      status: 401,
      body: {
        success: false,
        allowed: false,
        code: "AUTH_TOKEN_REQUIRED",
        error: "Authentication token required.",
      },
    };
  }

  let decoded: { uid: string; email?: string; email_verified?: boolean } | null = null;
  try {
    decoded = await deps.verifyFirebaseIdToken(token);
  } catch {
    decoded = null;
  }

  if (!decoded || !decoded.uid) {
    return {
      status: 401,
      body: {
        success: false,
        allowed: false,
        code: "INVALID_TOKEN",
        error: "Invalid or expired sign-in token. Please try again.",
      },
    };
  }

  // Firebase Auth flagged this credential as newly created during this OAuth sign-in tap.
  if (params.isNewAuthUser === true) {
    return {
      status: 403,
      body: {
        success: false,
        allowed: false,
        code: "ACCOUNT_NOT_FOUND",
        error: NO_ACCOUNT_FOUND_MESSAGE,
      },
    };
  }

  // Verified server admin emails are never locked out.
  if (decoded.email && deps.isServerAdminEmail(decoded.email)) {
    return {
      status: 200,
      body: {
        success: true,
        allowed: true,
        uid: decoded.uid,
      },
    };
  }

  let userSnap: { exists: boolean; data: () => Record<string, any> | null } | null = null;
  try {
    userSnap = await deps.getUserDoc(decoded.uid, token);
  } catch {
    return {
      status: 503,
      body: {
        success: false,
        allowed: false,
        code: "ACCOUNT_CHECK_UNAVAILABLE",
        error: "Could not verify your account right now. Please try again.",
      },
    };
  }

  if (!userSnap || !userSnap.exists) {
    return {
      status: 403,
      body: {
        success: false,
        allowed: false,
        code: "ACCOUNT_NOT_FOUND",
        error: NO_ACCOUNT_FOUND_MESSAGE,
      },
    };
  }

  return {
    status: 200,
    body: {
      success: true,
      allowed: true,
      uid: decoded.uid,
    },
  };
}

/**
 * Registers server-side auth guard endpoints enforcing log-in-only access on Sign In.
 */
export function registerAuthGuardRoutes(app: Express, deps: AuthGuardDeps): void {
  app.post("/api/auth/verify-existing-account", async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");
    const result = await evaluateExistingAccountLogin(
      {
        authHeader: req.headers.authorization,
        isNewAuthUser: req.body?.isNewAuthUser === true,
      },
      deps
    );
    return res.status(result.status).json(result.body);
  });
}
