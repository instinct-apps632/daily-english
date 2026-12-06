/* Firebase web auth for the entry screen. Bundled in CI with esbuild -> auth-web.js.
   Uses the SAME Firebase config as the app bundle, so the app picks up the signed-in user. */
import { initializeApp, getApp } from 'firebase/app';
import {
  getAuth, onAuthStateChanged, signInWithCredential, GoogleAuthProvider,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail
} from 'firebase/auth';

const config = {
  apiKey: 'AIzaSyCwZhbF2GbbgprWWsJuVN2DdAcPsx7x6cs',
  authDomain: 'daily-english-5c65d.firebaseapp.com',
  projectId: 'daily-english-5c65d',
  storageBucket: 'daily-english-5c65d.firebasestorage.app',
  messagingSenderId: '7343976152',
  appId: '1:7343976152:web:a48a586ca4fcf6972b31ad'
};

let app;
try { app = initializeApp(config); } catch (e) { try { app = getApp(); } catch (e2) { app = undefined; } }
const auth = app ? getAuth(app) : null;

window.__deAuth = {
  auth,
  GoogleAuthProvider,
  signInWithCredential,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  onAuthStateChanged
};
