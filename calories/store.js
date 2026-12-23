// Sign-in and sync. Everything lives under users/{uid}/ in Firestore, which the rules (jeff/firestore.rules)
// already keep private to that account:
//   calorie/profile, calorie/weights   settings, and one { date: lb } map
//   calorieDays/{date}                 { entries: { id: entry } }
//   calorieFoods/{id}                  foods and meals saved by the user
const SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
const USERS = ["ravi14.bandaru@gmail.com"];

const [{ initializeApp }, A, F] = await Promise.all(["app", "auth", "firestore"].map(n => import(`${SDK}firebase-${n}.js`)));
const app = initializeApp({
  apiKey: "AIzaSyABQzFqUc6Tks7byrwVrlAs-FUvuCK2_R0", authDomain: "bananasrlowkeygood.github.io",
  projectId: "bananasrlowkeygood", appId: "1:708050063829:web:eb417cd3bdacb6df46ad5c",
});
const auth = A.getAuth(app);
const db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
const at = (...path) => F.doc(db, "users", auth.currentUser.uid, ...path);
const all = name => F.collection(db, "users", auth.currentUser.uid, name);

export const onUser = fn => A.onAuthStateChanged(auth, u =>
  fn(!u ? null : { email: u.email, ok: u.emailVerified && USERS.includes(u.email?.toLowerCase()) }));

export const signOut = () => A.signOut(auth);
export function signIn() {
  const google = new A.GoogleAuthProvider();
  google.setCustomParameters({ prompt: "select_account" });
  return A.signInWithPopup(auth, google);
}

// Calls back with one part at a time: ("profile" | "weights" | "days" | "foods", value).
export function watch(since, fn, fail) {
  const one = name => F.onSnapshot(at("calorie", name), s => {
    if (s.exists() || !s.metadata.fromCache) fn(name, s.data() || null);
  }, fail);
  const many = (name, q, pick) => F.onSnapshot(q, s => fn(name, Object.fromEntries(s.docs.map(d => [d.id, pick(d.data())]))), fail);
  const stops = [
    one("profile"), one("weights"),
    many("days", F.query(all("calorieDays"), F.where(F.documentId(), ">=", since)), d => d.entries || {}),
    many("foods", all("calorieFoods"), d => d),
  ];
  return () => stops.forEach(stop => stop());
}

export const loadDay = async date => (await F.getDoc(at("calorieDays", date))).data()?.entries || {};
export const loadAllDays = async () => Object.fromEntries((await F.getDocs(all("calorieDays"))).docs.map(d => [d.id, d.data().entries || {}]));

export const saveProfile = p => F.setDoc(at("calorie", "profile"), p);
export const setWeight = (date, lb) => F.setDoc(at("calorie", "weights"), { [date]: lb ?? F.deleteField() }, { merge: true });
// entries: { id: entry, or null to delete }. mergeFields replaces each entry whole, and leaves the others alone.
export const setEntries = (date, entries) => F.setDoc(at("calorieDays", date),
  { entries: Object.fromEntries(Object.entries(entries).map(([id, e]) => [id, e ?? F.deleteField()])) },
  { mergeFields: Object.keys(entries).map(id => new F.FieldPath("entries", id)) });
export const saveFood = (id, food) => food ? F.setDoc(at("calorieFoods", id), food) : F.deleteDoc(at("calorieFoods", id));
