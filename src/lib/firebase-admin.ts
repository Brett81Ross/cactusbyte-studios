import {cert,getApps,initializeApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";

import {firebaseIsolation} from "./firebase-isolation.mjs";

function adminApp(){
 const isolated=firebaseIsolation();
 if(isolated){const existing=getApps().find(a=>a.name==="slb10526-isolated");return existing||initializeApp(isolated,"slb10526-isolated");}
 const existing=getApps().find(a=>a.name==="[DEFAULT]");
 if(existing)return existing;
 const projectId=(process.env.FIREBASE_ADMIN_PROJECT_ID||"cactusbyte-studios").trim();
 const clientEmail=(process.env.FIREBASE_ADMIN_CLIENT_EMAIL||"").trim();
 const privateKey=(process.env.FIREBASE_ADMIN_PRIVATE_KEY||"").replace(/\\n/g,"\n").trim();
 if(!clientEmail||!privateKey)throw new Error("Firebase Admin credentials are not configured.");
 return initializeApp({credential:cert({projectId,clientEmail,privateKey}),projectId});
}

export const adminAuth=()=>getAuth(adminApp());
export const adminDb=()=>getFirestore(adminApp());
