import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import {
  GoogleAuthProvider,
  OAuthProvider,
  signInWithCredential,
  updateProfile,
  type Auth,
  type UserCredential
} from "firebase/auth";
import { isCapacitorNative } from "./apiClient";

/**
 * Native Google Sign-In bridge for Capacitor (iOS & Android).
 * Uses OS Credential Manager / Google Sign-In SDK instead of WebView popups,
 * then exchanges the native OAuth credential with the Firebase JS SDK so all
 * Firestore security rules and Express Bearer tokens remain synchronized.
 */
export async function signInWithNativeGoogle(auth: Auth): Promise<UserCredential | null> {
  if (!isCapacitorNative()) return null;

  const result = await FirebaseAuthentication.signInWithGoogle({
    useCredentialManager: true
  });

  const idToken = result?.credential?.idToken || null;
  const accessToken = result?.credential?.accessToken || null;

  if (!idToken && !accessToken) {
    throw new Error("Native Google sign-in did not return an authentication credential.");
  }

  const credential = GoogleAuthProvider.credential(idToken, accessToken);
  const userCredential = await signInWithCredential(auth, credential);

  if (result?.user?.displayName && !userCredential.user.displayName) {
    await updateProfile(userCredential.user, {
      displayName: result.user.displayName
    }).catch(() => {});
  }

  return userCredential;
}

/**
 * Native Sign in with Apple bridge for Capacitor (iOS ASAuthorizationAppleID & Android).
 * Exchanges the native Apple ID token & raw nonce with Firebase JS SDK.
 */
export async function signInWithNativeApple(auth: Auth): Promise<UserCredential | null> {
  if (!isCapacitorNative()) return null;

  const result = await FirebaseAuthentication.signInWithApple({
    scopes: ["email", "name"]
  });

  const idToken = result?.credential?.idToken;
  if (!idToken) {
    throw new Error("Native Apple sign-in did not return an ID token.");
  }

  const provider = new OAuthProvider("apple.com");
  const credential = provider.credential({
    idToken,
    rawNonce: result?.credential?.nonce
  });

  const userCredential = await signInWithCredential(auth, credential);

  if (result?.user?.displayName && !userCredential.user.displayName) {
    await updateProfile(userCredential.user, {
      displayName: result.user.displayName
    }).catch(() => {});
  }

  return userCredential;
}

/**
 * Signs out from the native Firebase / OS Google & Apple session if running natively.
 */
export async function signOutNative(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    await FirebaseAuthentication.signOut();
  } catch {
    // Non-blocking: JS Firebase signOut also runs
  }
}
