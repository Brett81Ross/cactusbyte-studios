// Explicit demo-only isolation; never accept a mixed emulator/production configuration.
export function firebaseIsolation(env=process.env){
 const active=env.IDEA_FORGE_ISOLATED_TEST==='true';
 const hosts=[env.FIRESTORE_EMULATOR_HOST,env.FIREBASE_AUTH_EMULATOR_HOST];
 if(!active){if(hosts.some(Boolean))throw Error('Emulator requires explicit isolated mode');return null;}
 if(env.NODE_ENV==='production'&&env.VERCEL)throw Error('Isolation unavailable on hosted production');
 if(hosts.some(h=>!/^127\.0\.0\.1:[1-9]\d{0,4}$/.test(h||'')||Number(h.split(':')[1])>65535))throw Error('Both loopback emulators required');
 if(env.FIREBASE_ADMIN_PROJECT_ID!=='demo-cactusbyte-slb10526'||env.FIREBASE_ADMIN_CLIENT_EMAIL||env.FIREBASE_ADMIN_PRIVATE_KEY||env.GOOGLE_APPLICATION_CREDENTIALS)throw Error('Demo project only; remove credentials');
 return {projectId:'demo-cactusbyte-slb10526'};
}
