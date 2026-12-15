import {studioApps} from '../data/apps';
export type RouteCapability={kind:string;sourceApp:string;destinationApp:string;label:string;credentialsConfigured:boolean};
export function describeAppConnections(capabilities:RouteCapability[],enabled:boolean){
 const apps=[{id:'cactusbyte-studios',name:'CactusByte Studios™'},...studioApps.map(a=>({id:a.id,name:a.name}))];
 return apps.map(app=>{const routes=capabilities.filter(c=>c.sourceApp===app.id||c.destinationApp===app.id);return{...app,noteRouting:true,structuredStatus:!enabled?'workflows_disabled':!routes.length?'no_structured_route':routes.some(c=>c.credentialsConfigured)?'credentials_configured_not_runtime_verified':'credentials_required',routes:routes.map(c=>({kind:c.kind,label:c.label,direction:c.sourceApp===app.id?'send':'receive',credentialsConfigured:c.credentialsConfigured}))};});
}
