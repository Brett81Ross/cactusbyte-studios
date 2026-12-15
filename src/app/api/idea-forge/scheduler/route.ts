import {adminDb} from '../../../../lib/firebase-admin';
import {schedulerAuthorized,tick} from '../../../../lib/idea-worker.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=60;
export async function GET(req:Request){
 if(process.env.IDEA_FORGE_SCHEDULER_ENABLED!=='true'||!schedulerAuthorized(req.headers.get('authorization'),process.env.CRON_SECRET))return Response.json({reason:'Scheduler disabled or unauthorized'},{status:403});
 try{return Response.json(await tick(adminDb()),{headers:{'Cache-Control':'no-store'}})}catch{return Response.json({reason:'Worker unavailable'},{status:503})}
}
