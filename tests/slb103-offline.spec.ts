import {test,expect} from '@playwright/test';
for(const [name,width,height] of [['Fold cover',360,748],['Android',412,915],['iPhone',390,844],['Fold open',884,1104],['Fold landscape',1104,884],['DeX',1440,900]] as const){
 test(`SLB103 preserved storefront: ${name}`,async({page})=>{
  await page.setViewportSize({width,height});
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.hostname!=='127.0.0.1')return route.abort();
   if(url.pathname==='/api/registry')return route.fulfill({json:{apps:[],syncedAt:null,offlineFixture:true}});
   return route.continue();
  });
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  expect((await page.goto('/'))?.status()).toBe(200);
  await expect(page.locator('meta[name="application-version"]')).toHaveAttribute('content','1.7.0');
  await expect(page.locator('h1').filter({hasText:'CactusByte Studios'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Featured Apps',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'All Apps',exact:true})).toBeVisible();
  const overflow=await page.evaluate(()=>Math.max(document.documentElement.scrollWidth,document.body.scrollWidth)-innerWidth);expect(overflow).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
 });
}
test('built API routes fail closed without credentials',async({request})=>{
 for(const path of ['/api/bytelink','/api/owner/health','/api/owner/stats'])expect((await request.get(path)).status()).toBeGreaterThanOrEqual(401);
 expect((await request.post('/api/bytelink',{data:{action:'enqueue'}})).status()).toBe(401);
});
