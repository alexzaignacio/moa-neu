import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { auth, db, googleProvider } from "../firebase";
import {
  signInWithPopup,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      setLoading(true);
      if (!fbUser) {
        setUser(null);
        setProfile(null);
        setLoading(false);
        return;
      }

      setUser(fbUser);

      const userRef = doc(db, "users", fbUser.email);
      const snap = await getDoc(userRef);
      if (!snap.exists()) {
        const defaultProfile = {
          email: fbUser.email,
          role: "Student",
          isBlocked: false,
          canMaintainMOA: false,
        };
        await setDoc(userRef, defaultProfile);
        setProfile(defaultProfile);
      } else {
        setProfile(snap.data());
      }

      setLoading(false);
    });

    return unsub;
  }, []);

  const signInWithGoogle = () => signInWithPopup(auth, googleProvider);
  const signInWithEmail = (email, password) => signInWithEmailAndPassword(auth, email, password);
  const signOut = () => firebaseSignOut(auth);

  const value = useMemo(
    () => ({ user, profile, loading, signInWithGoogle, signInWithEmail, signOut }),
    [user, profile, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
