import { initializeApp, getApps, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

export function getDb() {
  if (!getApps().length) {
    const credentials = process.env.FIREBASE_SERVICE_ACCOUNT;

    if (!credentials) {
      throw new Error("Firebase credentials are missing");
    }

    const serviceAccount = JSON.parse(credentials);

    initializeApp({
      credential: cert(serviceAccount)
    });
  }

  return getFirestore();
}