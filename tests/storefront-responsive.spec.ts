import {expect,test} from "@playwright/test";

const viewports=[
 {name:"Z Fold cover",width:360,height:748},
 {name:"Android phone",width:412,height:915},
 {name:"iPhone",width:390,height:844},
 {name:"Z Fold open portrait",width:884,height:1104},
 {name:"Z Fold open landscape",width:1104,height:884},
 {name:"Samsung DeX",width:1440,height:900}
];

for(const viewport of viewports){
 test.describe(`storefront · ${viewport.name}`,()=>{
  test.use({viewport:{width:viewport.width,height:viewport.height},hasTouch:true});
  test("stays contained and matches the approved product hierarchy",async({page},testInfo)=>{
   const errors:string[]=[];
   page.on("pageerror",error=>errors.push(error.message));
   const response=await page.goto("/",{waitUntil:"domcontentloaded"});
   expect(response).not.toBeNull();
   expect(response!.status()).toBeLessThan(500);

   await expect(page.locator("#home").getByText("INDEPENDENT APP STUDIO",{exact:true})).toBeVisible();
   await expect(page.locator("h1").filter({hasText:"CactusByte Studios"})).toBeVisible();
   await expect(page.getByRole("heading",{name:"Featured Apps",exact:true})).toBeVisible();
   await expect(page.getByRole("heading",{name:"More from CactusByte Studios",exact:true})).toBeVisible();
   await expect(page.getByRole("heading",{name:"All Apps",exact:true})).toBeVisible();
   await expect(page.getByRole("button",{name:"Explore Apps",exact:true})).toBeVisible();
   await expect(page.getByRole("button",{name:/Android App/})).toHaveCount(0);

   await page.waitForTimeout(900);

   const audit=await page.evaluate(()=>{
    const doc=document.documentElement,body=document.body;
    const overflow=Math.max(doc.scrollWidth,body.scrollWidth)-window.innerWidth;
    const visible=(el:Element)=>{const s=getComputedStyle(el),r=el.getBoundingClientRect();return s.display!=="none"&&s.visibility!=="hidden"&&r.width>0&&r.height>0};
    const smallControls=Array.from(document.querySelectorAll("button,a,input"))
      .filter(visible)
      .map(el=>{const r=el.getBoundingClientRect();return{label:(el.textContent||(el as HTMLInputElement).placeholder||"").trim().slice(0,70),width:r.width,height:r.height}})
      .filter(x=>x.height<38||x.width<38);
    const escapedImages=Array.from(document.images).filter(visible).flatMap(img=>{
      const r=img.getBoundingClientRect();
      const hostElement=img.closest("article,button,a,#home,[class*=logo],[class*=wordmark],[class*=studioArtwork]");
      const host=hostElement?.getBoundingClientRect();
      const escapes=!host||r.left<host.left-2||r.right>host.right+2||r.top<host.top-2||r.bottom>host.bottom+2;
      if(!escapes)return [];
      return [{
        src:img.getAttribute("src"),alt:img.alt,
        image:{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)},
        host:hostElement?.tagName+"."+(hostElement?.className||""),
        bounds:host?{x:Math.round(host.x),y:Math.round(host.y),width:Math.round(host.width),height:Math.round(host.height)}:null
      }];
    });
    return{overflow,smallControls,escapedImages};
   });

    await page.screenshot({path:testInfo.outputPath("storefront.png"),fullPage:true});

   expect(audit.overflow,`horizontal overflow: ${audit.overflow}px`).toBeLessThanOrEqual(2);
   expect(audit.smallControls,`small controls: ${JSON.stringify(audit.smallControls)}`).toEqual([]);
   expect(audit.escapedImages,"images escaping their assigned visual hosts").toEqual([]);
   expect(errors).toEqual([]);


  });
 });
}

test("Acelynn app details preserve authentic demo media",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 await expect(page.locator("#home video")).toHaveCount(0);
 await page.locator("#featured article").filter({hasText:"Acelynn Pro"}).first().getByRole("button",{name:/Details for Acelynn Pro/}).click();
 await page.locator("dialog").getByRole("button",{name:/Watch Demo/}).click();
 await expect(page.locator('dialog video[src="/demos/acelynn-pro-60-second-demo.mp4"]')).toHaveCount(1);
 await expect(page.locator('video[src*="no-problem-pressure-washing"]')).toHaveCount(0);
 await expect(page.locator('video[src*="pocketstomp"]')).toHaveCount(0);
});

test("approved storefront uses verified app logos",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 await expect(page.getByAltText("Acelynn Pro official logo").first()).toBeVisible();
 await expect(page.getByAltText("First Bearing official logo").first()).toBeVisible();
 await expect(page.getByAltText("Fantasy Matrix official logo").first()).toBeVisible();
 await expect(page.getByAltText("Hustle First official logo").first()).toBeVisible();
 await expect(page.getByAltText("RIVETEX official logo").first()).toBeVisible();
 await expect(page.getByAltText("ScoutTrace official logo").first()).toBeVisible();
});

test("PocketStomp never falls back to the rejected icon",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 await expect(page.locator('img[src*="pocketstomp-icon.png"]')).toHaveCount(0);
 const pocketCard=page.locator("article").filter({hasText:"PocketStomp"}).last();
 await expect(pocketCard).toBeVisible();
 await pocketCard.getByRole("button",{name:/Details for PocketStomp/}).click();
 await expect(page.getByText("Official logo pending recovery. No substitute artwork is being used.")).toBeVisible();
});

test("Fold landscape keeps the CactusByte side rail without covering content",async({page},testInfo)=>{
 await page.setViewportSize({width:1104,height:884});
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const nav=page.getByRole("navigation",{name:"CactusByte sections"});
 const navRect=await nav.boundingBox();
 const heroRect=await page.locator("#home").boundingBox();
 expect(navRect).not.toBeNull();
 expect(heroRect).not.toBeNull();
 expect(navRect!.x).toBeLessThan(40);
 expect(navRect!.width).toBeGreaterThan(90);
 expect(heroRect!.x).toBeGreaterThan(navRect!.x+navRect!.width);
});

test("phone storefront becomes a full-width horizontal-shelf experience",async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const nav=page.getByRole("navigation",{name:"CactusByte sections"});
 await expect(nav).toBeHidden();
 const featured=page.locator("section").filter({has:page.getByRole("heading",{name:"Featured Apps",exact:true})}).locator("article");
 expect(await featured.count()).toBeGreaterThan(1);
 const first=await featured.first().boundingBox();
 const second=await featured.nth(1).boundingBox();
 expect(first).not.toBeNull();
 expect(second).not.toBeNull();
 expect(second!.x).toBeGreaterThan(first!.x);
});

test("portfolio stays focused until the user asks for all apps",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const portfolio=page.locator("#all-apps");
 const viewAll=portfolio.getByRole("button",{name:/View All Apps/});
 await expect(viewAll).toBeVisible();
 await expect(portfolio.locator("article")).toHaveCount(8);
 await viewAll.click();
 const expandedCount=await portfolio.locator("article").count();
 expect(expandedCount).toBeGreaterThan(8);
 await expect(portfolio.getByRole("button",{name:/Show Less/})).toBeVisible();
});

test("storefront footer links to CactusByte and accurately shows release version and rights",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const footer=page.locator("footer");
 await expect(footer).toContainText("Cactus🌵Byte Studios™");
 await expect(footer).toContainText("v1.7.0");
 await expect(footer).toContainText("All Rights Reserved");
 await expect(footer.getByRole("link",{name:"CactusByte Studios app home"})).toHaveAttribute("href","/");
});

test("studio footer uses the same release version and tappable brand",async({page},testInfo)=>{
 await page.goto("/studio",{waitUntil:"domcontentloaded"});
 const footer=page.locator("footer");
 await expect(footer).toContainText("Cactus🌵Byte Studios™ · v1.7.0 · All Rights Reserved");
 await expect(footer.getByRole("link",{name:"Cactus🌵Byte Studios™"})).toHaveAttribute("href","/");
});

test("mobile category pills retain their width and scroll without overlap",async({page},testInfo)=>{
 await page.setViewportSize({width:360,height:748});
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const strip=page.locator("#categories");
 const buttons=strip.locator("button");
 const first=await buttons.nth(0).boundingBox();
 const second=await buttons.nth(1).boundingBox();
 expect(first).not.toBeNull();expect(second).not.toBeNull();
 expect(first!.width).toBeGreaterThan(65);
 expect(second!.x).toBeGreaterThanOrEqual(first!.x+first!.width);
 expect(await strip.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
});

test("category buttons filter actual registry cards and can restore all apps",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 await page.locator("#categories").getByRole("button",{name:"Security"}).click();
 await expect(page.locator("#all-apps article")).toHaveCount(1);
 await expect(page.locator("#all-apps article[data-app='scouttrace']")).toHaveCount(1);
 await page.locator("#categories").getByRole("button",{name:"All Apps"}).click();
 await expect(page.locator("#all-apps article")).toHaveCount(8);
});

test("search filters actual apps and gives usable empty-state feedback",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 // Exercise a state transition first: WebKit can dispatch input before React has hydrated after DOMContentLoaded.
 const portfolio=page.locator("#all-apps");
 await portfolio.getByRole("button",{name:/View All Apps/}).click();
 await expect(portfolio.locator("article")).toHaveCount(14);
 await portfolio.getByRole("button",{name:/Show Less/}).click();
 await expect(portfolio.locator("article")).toHaveCount(8);
 const search=page.getByPlaceholder("Search apps, tools, creators...");
 await search.fill("MachZero");
 await expect(page.locator("#all-apps article")).toHaveCount(1);
 await expect(page.locator("#all-apps article[data-app='machzero']")).toHaveCount(1);
 await search.fill("nonexistent-cactusbyte-app-zzzz");
 await expect(page.locator("#all-apps article")).toHaveCount(0);
 await expect(page.getByRole("status")).toContainText("No apps match");
 await search.clear();
 await expect(page.locator("#all-apps article")).toHaveCount(8);
});

test("app details open the correct registry record and close without leaving storefront",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 await page.locator("#all-apps").getByRole("button",{name:"Details for SchismMatrix™"}).click();
 const detail=page.locator('dialog[data-app="noproblem"]');
 await expect(detail.getByRole("heading",{name:"SchismMatrix™"})).toBeVisible();
 await expect(detail).toContainText("v1.1.0");
 await detail.getByRole("button",{name:"Close details"}).click();
 await expect(detail).toHaveCount(0);
});

test("updates and settings links open the intended Studio screens",async({page},testInfo)=>{
 await page.goto("/studio#releases",{waitUntil:"domcontentloaded"});
 await expect(page.getByRole("heading",{name:"Current release records"})).toBeVisible();
 await page.goto("/studio#settings",{waitUntil:"domcontentloaded"});
 await expect(page.getByRole("heading",{name:"My CactusByte™"})).toBeVisible();
});

test("North Star featured shelf uses six actual apps with poster artwork",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const featured=page.locator("#featured article");
 await expect(featured).toHaveCount(6);
 await expect(featured.nth(0)).toHaveAttribute("data-app","acelynn-pro");
 await expect(featured.nth(1)).toHaveAttribute("data-app","noproblem");
 await expect(featured.nth(5)).toHaveAttribute("data-app","pocketstomp");
 const image=await featured.first().locator("[class*=posterArt]").evaluate(el=>el.querySelector("img")?.getAttribute("src"));
 expect(image).toContain("/cinematic/acelynn-pro.jpg");
 await expect(page.getByText("Firstep Kitchen")).toHaveCount(0);
});

test("North Star category tiles filter the verified app catalog",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const category=page.locator('[data-category="Beta Labs"]');
 await category.click();
 const apps=page.locator("#all-apps article");
 expect(await apps.count()).toBeGreaterThan(0);
 expect(await apps.count()).toBeLessThan(14);
 await page.locator("#categories").getByRole("button",{name:"All Apps"}).click();
 await expect(apps).toHaveCount(8);
});

test("North Star phone navigation has five distinct working destinations",async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const nav=page.getByRole("navigation",{name:"CactusByte navigation"});
 await expect(nav.getByRole("link")).toHaveCount(5);
 await expect(nav.getByRole("link",{name:/Studio/})).toHaveAttribute("href","/studio");
 await expect(nav.getByRole("link",{name:/Updates/})).toHaveAttribute("href","/studio#releases");
 await expect(nav.getByRole("link",{name:/Profile/})).toHaveAttribute("href","/studio#settings");
 const y=await nav.evaluate(el=>Math.round(el.getBoundingClientRect().bottom));
 expect(y).toBe(844);
});

test("North Star artwork is individually bundled and decodes as images",async({page},testInfo)=>{
 const ids=["acelynn-pro","noproblem","fantasy-matrix","first-bearing","rivetex","pocketstomp","shadownex-prime","scouttrace","rapid-takeoff","terraflow-matrix","machzero","orbitgather","ghostlane","hustle-first"];
 for(const id of ids){
  const asset=await page.request.get(`/posters/${id}.svg`);
  expect(asset.status(),id).toBe(200);
  expect(await asset.text()).toContain('viewBox="0 0 600 780"');
 }
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const scene=await page.locator('#featured article[data-app="acelynn-pro"]').locator("[class*=posterArt]").evaluate(el=>el.querySelector("img")?.getAttribute("src"));
 expect(scene).toContain("/cinematic/acelynn-pro.jpg");
 const decoded=await page.evaluate(async()=>{
  const img=new Image();img.src="/posters/acelynn-pro.svg";await img.decode();return{w:img.naturalWidth,h:img.naturalHeight};
 });
 expect(decoded).toEqual({w:600,h:780});
});


test("Cinematic poster artwork paints from the shipped JPEG files, independent of branded logos",async({page},testInfo)=>{
 await page.goto("/",{waitUntil:"domcontentloaded"});
 for(const id of ["acelynn-pro","noproblem","fantasy-matrix","first-bearing","rivetex","pocketstomp"]){
  const card=page.locator('#featured article[data-app="'+id+'"]');
  const poster=card.locator('[class*=posterArt] img');
  await expect(poster).toHaveAttribute("src",'/cinematic/'+id+'.jpg');
  const pixels=await poster.evaluate(async(el)=>{
   const img=el as HTMLImageElement;
   await img.decode();
   const styles=getComputedStyle(img);
   return{width:img.naturalWidth,height:img.naturalHeight,fit:styles.objectFit,opacity:styles.opacity};
  });
  expect(pixels.width,id+" image width").toBe(["noproblem","fantasy-matrix","first-bearing","rivetex"].includes(id)?960:1280);
  expect(pixels.height,id+" image height").toBe(["noproblem","fantasy-matrix","first-bearing","rivetex"].includes(id)?1280:id==="pocketstomp"?721:720);
  expect(pixels.fit).toBe("cover");
  expect(pixels.opacity).not.toBe("0");
 }
 await expect(page.getByAltText("Acelynn Pro official logo").first()).toBeVisible();
 await expect(page.locator('img[src*="pocketstomp-icon.png"]')).toHaveCount(0);
});

test("SLB10 Fold cover displays three featured cards without shrinking the tap targets",async({page},testInfo)=>{
 await page.setViewportSize({width:360,height:748});
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const shelf=page.locator("#featured").locator('[class*=featuredGrid]');
 const cards=shelf.locator("article");
 await expect(cards).toHaveCount(6);
 const geometry=await shelf.evaluate(el=>{
  const r=el.getBoundingClientRect();
  const cardRects=Array.from(el.querySelectorAll("article")).slice(0,4).map(card=>card.getBoundingClientRect());
  return{shelfRight:r.right,thirdRight:cardRects[2].right,fourthLeft:cardRects[3].left,widths:cardRects.map(card=>card.width)};
 });
 expect(geometry.thirdRight).toBeLessThanOrEqual(geometry.shelfRight+2);
 expect(geometry.fourthLeft).toBeGreaterThanOrEqual(geometry.shelfRight-2);
 expect(Math.min(...geometry.widths)).toBeGreaterThan(95);
});

test("SLB10 Fold landscape shows five featured cards and uses its unobstructed side rail",async({page},testInfo)=>{
 await page.setViewportSize({width:1104,height:884});
 await page.goto("/",{waitUntil:"domcontentloaded"});
 await expect(page.getByRole("navigation",{name:"CactusByte navigation"})).toBeHidden();
 await expect(page.getByRole("navigation",{name:"CactusByte sections"})).toBeVisible();
 const geometry=await page.locator("#featured").locator('[class*=featuredGrid]').evaluate(el=>{
  const r=el.getBoundingClientRect();
  const cards=Array.from(el.querySelectorAll("article")).map(card=>card.getBoundingClientRect());
  return {right:r.right,fifthRight:cards[4].right,sixthLeft:cards[5].left};
 });
 expect(geometry.fifthRight).toBeLessThanOrEqual(geometry.right+2);
 expect(geometry.sixthLeft).toBeGreaterThanOrEqual(geometry.right-2);
});

test("SLB10 phone bottom navigation has its own row, with a scrollable content region",async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:844});
 await page.goto("/",{waitUntil:"domcontentloaded"});
 const geometry=await page.evaluate(()=>{
  const shell=document.querySelector('[class*=shell]')!.getBoundingClientRect();
  const nav=document.querySelector('nav[aria-label="CactusByte navigation"]')!.getBoundingClientRect();
  const scroll=document.querySelector('[class*=shell]')! as HTMLElement;
  return{shellBottom:shell.bottom,navTop:nav.top,navBottom:nav.bottom,overflowY:getComputedStyle(scroll).overflowY,scrollHeight:scroll.scrollHeight,clientHeight:scroll.clientHeight};
 });
 expect(geometry.navTop).toBeGreaterThanOrEqual(geometry.shellBottom-1);
 expect(Math.abs(geometry.navBottom-844)).toBeLessThanOrEqual(1);
 expect(geometry.overflowY).toBe("auto");
 expect(geometry.scrollHeight).toBeGreaterThan(geometry.clientHeight);
 const allApps=page.locator("#all-apps");
 await allApps.getByRole("button",{name:/View All Apps/}).click();
 await expect(allApps.locator("article")).toHaveCount(14);
 await page.locator("footer").scrollIntoViewIfNeeded();
 await expect(page.locator("footer")).toBeInViewport();
 await expect(page.getByRole("navigation",{name:"CactusByte navigation"})).toBeVisible();
});

 test("details keyboard dismissal and local QR sharing",async({page},testInfo)=>{
 await page.goto("/");
 const trigger=page.locator("#all-apps").getByRole("button",{name:"Details for SchismMatrix™"});
 await trigger.click();
 await expect(page.getByRole("dialog")).toBeVisible();
 await page.keyboard.press("Escape");
 await expect(page.getByRole("dialog")).toHaveCount(0);
 await expect(trigger).toBeFocused();
 await trigger.click();
 await page.getByRole("button",{name:"Share app / QR"}).click();
 await expect(page.getByAltText("QR code for SchismMatrix")).toHaveAttribute("src",/^data:image\/png/);
 });

test("SLB UI navigation uses accessible named links and vector icons",async({page},testInfo)=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 const nav=page.getByRole('navigation',{name:'CactusByte navigation'});
 await expect(nav.getByRole('link',{name:'Home'}).locator('svg')).toHaveCount(1);
 await expect(nav.getByRole('link',{name:'Profile'})).toHaveAttribute('href','/studio#settings');
});


/* VF15 hero media qualification */

test("VF15 primary hero image decodes successfully", async ({ page }) => {
    await page.goto("/");

    const hero = page.locator('img[class*="heroMedia"]');

    await expect(hero).toBeVisible();

    await expect(hero).toHaveAttribute(
        "src",
        "/cinematic/cactusbyte-hero-approved.png"
    );

    const result = await hero.evaluate(async (element) => {
        const img = element as HTMLImageElement;
        await img.decode();

        return {
            width: img.naturalWidth,
            height: img.naturalHeight,
            complete: img.complete
        };
    });

    expect(result.width).toBe(2172);
    expect(result.height).toBe(724);
    expect(result.complete).toBe(true);
});

test("VF15 hero artwork contains visible image data", async ({ page }) => {
    await page.goto("/");

    const hero = page.locator('img[class*="heroMedia"]');

    const result = await hero.evaluate(async (element) => {
        const img = element as HTMLImageElement;
        await img.decode();

        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;

        const ctx = canvas.getContext("2d");

        if (!ctx) throw new Error("Canvas unavailable");

        ctx.drawImage(img, 0, 0);

        const pixels = ctx.getImageData(
            0, 0, canvas.width, canvas.height
        ).data;

        let visible = 0;
        let bright = 0;

        for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i + 3] > 32) {
                visible++;

                if (Math.max(
                    pixels[i],
                    pixels[i + 1],
                    pixels[i + 2]
                ) > 80) bright++;
            }
        }

        return { visible, bright };
    });

    expect(result.visible).toBeGreaterThan(2172*724*0.89);
    expect(result.bright).toBeGreaterThan(2172*724*0.29);
});

test("VF15 hero fallback survives primary image failure", async ({ page }) => {
    await page.route(
        "**/cinematic/cactusbyte-hero-approved.png",
        route => route.abort()
    );

    await page.goto("/");

    const hero = page.locator('img[class*="heroMedia"]');

    await expect(hero).toHaveAttribute(
        "src",
        "/cinematic/cactusbyte.jpg"
    );

    const result = await hero.evaluate(async (element) => {
        const img = element as HTMLImageElement;
        await img.decode();

        return {
            width: img.naturalWidth,
            height: img.naturalHeight
        };
    });

    expect(result.width).toBeGreaterThan(0);
    expect(result.height).toBeGreaterThan(0);
    await expect(hero).toBeVisible();
});

test("All 15 cinematic JPEG assets decode in the browser", async ({page}) => {
    await page.goto("/", {waitUntil:"domcontentloaded"});
    const ids = ["acelynn-pro","noproblem","fantasy-matrix","first-bearing","rivetex","pocketstomp","shadownex-prime","scouttrace","rapid-takeoff","terraflow-matrix","machzero","orbitgather","ghostlane","hustle-first","cactusbyte"];

    for (const id of ids) {
        const result = await page.evaluate(async (id) => {
            const img = new Image();
            img.src = `/cinematic/${id}.jpg`;
            await img.decode();
            return {width:img.naturalWidth,height:img.naturalHeight};
        }, id);

        expect(result.width,id).toBeGreaterThanOrEqual(960);
        expect(result.height,id).toBeGreaterThanOrEqual(720);
    }
});

test("Cinematic card recovers when JPEG loading fails", async ({page}) => {
    await page.route("**/cinematic/acelynn-pro.jpg", route => route.abort());
    await page.goto("/", {waitUntil:"domcontentloaded"});

    const poster = page.locator('#featured article[data-app="acelynn-pro"] [class*=posterArt] img');
    await expect(poster).toHaveAttribute("src","/posters/acelynn-pro.svg");

    const width = await poster.evaluate(async el => {
        const img = el as HTMLImageElement;
        await img.decode();
        return img.naturalWidth;
    });

    expect(width).toBe(600);
});

/* VF19 flagship logo qualification */

test("Flagship logo uses complete official artwork",async({page})=>{
    for(const width of [390,720,1104,1440]){
        await page.setViewportSize({width,height:900});
        await page.goto("/");

        const logo=page.locator("#home img[class*=flagshipLogo]");

        await expect(logo).toBeVisible();
        await expect(logo).toHaveAttribute("src","/logo2.png");

        const result=await logo.evaluate(async element=>{
            const img=element as HTMLImageElement;
            await img.decode();
            const css=getComputedStyle(img);
            return {
                width:img.naturalWidth,
                height:img.naturalHeight,
                fit:css.objectFit,
                clip:css.clipPath,
                transform:css.transform,
                viewBox:css.getPropertyValue("object-view-box")
            };
        });

        expect(result.width).toBe(1254);
        expect(result.height).toBe(1254);
        expect(result.fit).toBe("contain");
        expect(result.clip).toBe("none");
        expect(result.transform).toBe("none");
        expect(["","none"]).toContain(result.viewBox);

        const header=page.locator(
            'a[aria-label="CactusByte home"]:visible img'
        ).first();

        await expect(header).toBeVisible();

        const headerStyle=await header.evaluate(el=>{
            const css=getComputedStyle(el);
            return {
                fit:css.objectFit,
                clip:css.clipPath,
                transform:css.transform,
                viewBox:css.getPropertyValue("object-view-box")
            };
        });

        expect(headerStyle.fit).toBe("contain");
        expect(headerStyle.clip).toBe("none");
        expect(headerStyle.transform).toBe("none");
        expect(["","none"]).toContain(headerStyle.viewBox);
    }
});

test("Flagship Explore Apps navigates to Featured Apps",async({page})=>{
    await page.setViewportSize({width:390,height:844});
    await page.goto("/");
    await page.getByRole("button",{
        name:"Explore Apps",exact:true
    }).click();

    await expect(page.locator("#featured")).toBeInViewport();
});


test("SLB92 cinematic rail, footer and tab icon use approved local assets",async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.goto("/");
 const rail=page.locator("aside[class*=brandRail]");await expect(rail).toBeVisible();
 expect(await rail.evaluate(el=>getComputedStyle(el).backgroundImage)).toContain("cactusbyte-hero-approved.png");
 const footer=page.getByRole("region",{name:"About CactusByte Studios"});
 await expect(footer.getByRole("img")).toHaveAttribute("src","/logo2.png");
 await expect(footer.getByRole("heading",{name:"Build. Develop. Scale."})).toBeVisible();
 const icon=page.locator('link[rel="icon"][sizes="32x32"]');
 await expect(icon).toHaveAttribute("href","/cactusbyte-tab-32-r2.png");
 const size=await page.evaluate(async()=>{const img=new Image();img.src="/cactusbyte-tab-32-r2.png";await img.decode();return [img.naturalWidth,img.naturalHeight]});
 expect(size).toEqual([32,32]);
});

test("SLB92 registry failure never claims connected or unsigned ByteLink is live",async({page})=>{
 await page.route("**/api/registry",route=>route.fulfill({status:503,body:"unavailable"}));
 await page.route("**/api/owner/session",route=>route.fulfill({status:403,body:"denied"}));
 await page.goto("/studio");
 await expect(page.locator('[data-service="App Registry™"] [role="status"]')).toHaveText("Unavailable");
 await expect(page.locator('[data-service="Stripe Catalog"] [role="status"]')).not.toHaveText("Connected");
 await expect(page.locator('[data-service="ByteLink™"] [role="status"]')).toHaveText("Not configured");
});
