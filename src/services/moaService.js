import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";

const APPROVED = [
  "Signed by President",
  "On-going notarization",
  "No notarization needed",
];
const PROCESSING = [
  "Awaiting signature by HTE partner",
  "Sent to Legal Office for review",
  "Sent to VPAA/OP for approval",
];

export function getCategory(status) {
  if (APPROVED.includes(status)) return "APPROVED";
  if (PROCESSING.includes(status)) return "PROCESSING";
  if (status === "No renewal done") return "EXPIRED";
  return "UNKNOWN";
}

export function calculateIsExpiring(expiry, category) {
  if (category !== "APPROVED" || !expiry) return false;
  const now = new Date();
  const daysLeft = (new Date(expiry) - now) / (1000 * 60 * 60 * 24);
  return daysLeft > 0 && daysLeft <= 60;
}

export async function fetchMoas(role) {
  const moasColl = collection(db, "moas");
  const q = query(moasColl, where("isDeleted", "==", false));
  const snap = await getDocs(q);

  const raw = snap.docs.map((docSnap) => {
    const data = docSnap.data();
    const status = data.status || "";
    const category = getCategory(status);
    const expiry = data.expiryDate?.toDate ? data.expiryDate.toDate() : data.expiryDate;
    const isExpiring = calculateIsExpiring(expiry, category);

    return {
      hteid: docSnap.id,
      ...data,
      expiryDate: expiry,
      category,
      isExpiring,
    };
  });

  if (role === "Admin") return raw;
  if (role === "Faculty") return raw.filter((m) => m.category !== "EXPIRED");
  return raw.filter((m) => m.category === "APPROVED");
}

export async function saveMoa(moa, currentUser) {
  const isNew = !moa.hteid;
  const id = moa.hteid ?? `HTE${Date.now()}`;
  const docRef = doc(db, "moas", id);
  const now = new Date().toISOString();
  const entry = `${currentUser} performed ${isNew ? "insert" : "edit"} on ${now}`;

  if (isNew) {
    await setDoc(docRef, {
      ...moa,
      isDeleted: false,
      audit: [entry],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  }

  const snap = await getDoc(docRef);
  const existing = snap.exists() ? snap.data() : {};
  const audit = Array.isArray(existing.audit) ? [...existing.audit, entry] : [entry];

  await updateDoc(docRef, {
    ...moa,
    audit,
    updatedAt: serverTimestamp(),
  });

  return id;
}

export async function setMoaDeleted(hteid, isDeleted, currentUser) {
  const docRef = doc(db, "moas", hteid);
  const snap = await getDoc(docRef);
  if (!snap.exists()) throw new Error("MOA not found");

  const existing = snap.data();
  const entry = `${currentUser} performed ${isDeleted ? "delete" : "recover"} on ${new Date().toISOString()}`;
  const audit = Array.isArray(existing.audit) ? [...existing.audit, entry] : [entry];

  await updateDoc(docRef, {
    isDeleted,
    audit,
    updatedAt: serverTimestamp(),
  });
}
