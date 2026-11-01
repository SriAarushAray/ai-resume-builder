import { doc, setDoc, deleteDoc, getDocs, collection } from "firebase/firestore";
import { db, isFirebaseMock } from "../firebase";

/**
 * Saves a single resume object to Firestore if Firebase is active and user is logged in.
 */
export async function syncResumeToFirestore(userEmail, resume) {
  if (isFirebaseMock || !db || !userEmail || userEmail === "guest" || userEmail === "anonymous") {
    return;
  }
  try {
    const docRef = doc(db, "users", userEmail, "resumes", resume.id);
    await setDoc(docRef, resume, { merge: true });
    console.log(`Firestore: Synced resume "${resume.id}" successfully.`);
  } catch (error) {
    console.warn("Firestore syncResumeToFirestore failed:", error);
  }
}

/**
 * Deletes a single resume object from Firestore.
 */
export async function deleteResumeFromFirestore(userEmail, resumeId) {
  if (isFirebaseMock || !db || !userEmail || userEmail === "guest" || userEmail === "anonymous") {
    return;
  }
  try {
    const docRef = doc(db, "users", userEmail, "resumes", resumeId);
    await deleteDoc(docRef);
    console.log(`Firestore: Deleted resume "${resumeId}" successfully.`);
  } catch (error) {
    console.warn("Firestore deleteResumeFromFirestore failed:", error);
  }
}

/**
 * Saves a single cover letter object to Firestore.
 */
export async function syncCoverLetterToFirestore(userEmail, coverLetter) {
  if (isFirebaseMock || !db || !userEmail || userEmail === "guest" || userEmail === "anonymous") {
    return;
  }
  try {
    const docRef = doc(db, "users", userEmail, "coverLetters", coverLetter.id);
    await setDoc(docRef, coverLetter, { merge: true });
    console.log(`Firestore: Synced cover letter "${coverLetter.id}" successfully.`);
  } catch (error) {
    console.warn("Firestore syncCoverLetterToFirestore failed:", error);
  }
}

/**
 * Deletes a single cover letter object from Firestore.
 */
export async function deleteCoverLetterFromFirestore(userEmail, coverLetterId) {
  if (isFirebaseMock || !db || !userEmail || userEmail === "guest" || userEmail === "anonymous") {
    return;
  }
  try {
    const docRef = doc(db, "users", userEmail, "coverLetters", coverLetterId);
    await deleteDoc(docRef);
    console.log(`Firestore: Deleted cover letter "${coverLetterId}" successfully.`);
  } catch (error) {
    console.warn("Firestore deleteCoverLetterFromFirestore failed:", error);
  }
}

/**
 * Fetches all resumes for a given user from Firestore.
 */
export async function fetchResumesFromFirestore(userEmail) {
  if (isFirebaseMock || !db || !userEmail || userEmail === "guest" || userEmail === "anonymous") {
    return [];
  }
  try {
    const colRef = collection(db, "users", userEmail, "resumes");
    const snapshot = await getDocs(colRef);
    const resumes = [];
    snapshot.forEach(doc => {
      resumes.push(doc.data());
    });
    return resumes;
  } catch (error) {
    console.warn("Firestore fetchResumesFromFirestore failed:", error);
    return [];
  }
}

/**
 * Fetches all cover letters for a given user from Firestore.
 */
export async function fetchCoverLettersFromFirestore(userEmail) {
  if (isFirebaseMock || !db || !userEmail || userEmail === "guest" || userEmail === "anonymous") {
    return [];
  }
  try {
    const colRef = collection(db, "users", userEmail, "coverLetters");
    const snapshot = await getDocs(colRef);
    const coverLetters = [];
    snapshot.forEach(doc => {
      coverLetters.push(doc.data());
    });
    return coverLetters;
  } catch (error) {
    console.warn("Firestore fetchCoverLettersFromFirestore failed:", error);
    return [];
  }
}

/**
 * Reconciles local data (localStorage) and cloud data (Firestore) bi-directionally based on lastEdited timestamps.
 */
export async function reconcileCloudSync(userEmail) {
  if (isFirebaseMock || !db || !userEmail || userEmail === "guest" || userEmail === "anonymous") {
    return;
  }

  try {
    console.log(`Firestore: Starting reconciliation for user: ${userEmail}...`);

    // 1. Reconcile Resumes
    const resumesKey = `savedResumes_${userEmail}`;
    const localResumes = JSON.parse(localStorage.getItem(resumesKey) || "[]");
    const cloudResumes = await fetchResumesFromFirestore(userEmail);

    const mergedResumes = [];
    const localMap = new Map(localResumes.map(r => [r.id, r]));
    const cloudMap = new Map(cloudResumes.map(r => [r.id, r]));
    const allResumeIds = new Set([...localMap.keys(), ...cloudMap.keys()]);

    for (const id of allResumeIds) {
      const localItem = localMap.get(id);
      const cloudItem = cloudMap.get(id);

      if (localItem && cloudItem) {
        const localTime = localItem.lastEdited || 0;
        const cloudTime = cloudItem.lastEdited || 0;

        if (localTime > cloudTime) {
          mergedResumes.push(localItem);
          await syncResumeToFirestore(userEmail, localItem);
        } else {
          mergedResumes.push(cloudItem);
        }
      } else if (localItem) {
        mergedResumes.push(localItem);
        await syncResumeToFirestore(userEmail, localItem);
      } else if (cloudItem) {
        mergedResumes.push(cloudItem);
      }
    }

    localStorage.setItem(resumesKey, JSON.stringify(mergedResumes));

    // 2. Reconcile Cover Letters
    const coverLettersKey = `savedCoverLetters_${userEmail}`;
    const localLetters = JSON.parse(localStorage.getItem(coverLettersKey) || "[]");
    const cloudLetters = await fetchCoverLettersFromFirestore(userEmail);

    const mergedLetters = [];
    const localLetterMap = new Map(localLetters.map(l => [l.id, l]));
    const cloudLetterMap = new Map(cloudLetters.map(l => [l.id, l]));
    const allLetterIds = new Set([...localLetterMap.keys(), ...cloudLetterMap.keys()]);

    for (const id of allLetterIds) {
      const localItem = localLetterMap.get(id);
      const cloudItem = cloudLetterMap.get(id);

      if (localItem && cloudItem) {
        const localTime = localItem.lastEdited || 0;
        const cloudTime = cloudItem.lastEdited || 0;

        if (localTime > cloudTime) {
          mergedLetters.push(localItem);
          await syncCoverLetterToFirestore(userEmail, localItem);
        } else {
          mergedLetters.push(cloudItem);
        }
      } else if (localItem) {
        mergedLetters.push(localItem);
        await syncCoverLetterToFirestore(userEmail, localItem);
      } else if (cloudItem) {
        mergedLetters.push(cloudItem);
      }
    }

    localStorage.setItem(coverLettersKey, JSON.stringify(mergedLetters));
    console.log("Firestore: Data reconciliation completed successfully.");

  } catch (error) {
    console.warn("Firestore reconcileCloudSync failed:", error);
  }
}
