
import { getAuth } from "firebase-admin/auth";
import { getDb } from "./firebase";

export async function requireAdmin(request) {
  const adminUid = process.env.ADMIN_UID;

  if (!adminUid) {
    throw new Error("ADMIN_NOT_CONFIGURED");
  }

  const authorization =
    request.headers.get("authorization") || "";

  if (!authorization.startsWith("Bearer ")) {
    throw new Error("UNAUTHORIZED");
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    throw new Error("UNAUTHORIZED");
  }

  // Initialize Firebase Admin.
  getDb();

  let decoded;

  try {
    decoded = await getAuth().verifyIdToken(
      token,
      true
    );
  } catch {
    throw new Error("UNAUTHORIZED");
  }

  if (
    decoded.uid !== adminUid ||
    decoded.email_verified !== true
  ) {
    throw new Error("FORBIDDEN");
  }

  return {
    uid: decoded.uid,
    email: decoded.email || null
  };
}

export function adminErrorStatus(error) {
  switch (error.message) {
    case "UNAUTHORIZED":
      return 401;

    case "FORBIDDEN":
      return 403;

    case "ADMIN_NOT_CONFIGURED":
      return 503;

    default:
      return 500;
  }
}
