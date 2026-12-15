import {createHash as flagshipCreateHash} from "node:crypto";
import { createHash as vf15Hash } from "node:crypto";
import { readFileSync as vf15Read } from "node:fs";

for (const [asset, expected] of Object.entries({
    "public/cinematic/acelynn-hero-compatible.png":
        "15df4d09dcb39ae1bb0a2a9c6802cd7244a4c8a8575306f7a67b046b60efaf15",
    "public/cinematic/acelynn-hero-approved.webp":
        "3d331b8d90828b4fc9c0ca438581a53dcfa766d6132093656ea6b23c8ec77376"
})) {
    const actual = vf15Hash("sha256")
        .update(vf15Read(asset)).digest("hex");

    if (actual !== expected) {
        throw new Error("VF15 artwork integrity failure: " + asset);
    }
}

vf15Read("public/posters/acelynn-pro.svg");

import fs from "node:fs";

const page=fs.readFileSync("src/app/storefront/page.tsx","utf8");
const css=fs.readFileSync("src/app/storefront/storefront.module.css","utf8");
const vercel=JSON.parse(fs.readFileSync("vercel.json","utf8"));
const pkg=JSON.parse(fs.readFileSync("package.json","utf8"));
const studio=fs.readFileSync("src/app/studio/page.tsx","utf8");

const checks=[
 ["Premium storefront remains the root experience",fs.readFileSync("src/app/page.tsx","utf8").includes('export {default} from "./storefront/page"')],
 ["Studio command center remains separate",page.includes('href="/studio"')],
 ["Approved cinematic hero is present",page.includes("INDEPENDENT APP STUDIO")&&page.includes("heroIdentity")&&page.includes("heroActions")&&page.includes("flagshipLogo")],
 ["Approved storefront shelves are present",page.includes("Featured Apps")&&page.includes("More from CactusByte Studios")&&page.includes("All Apps")],
 ["Actual verified brand assets remain wired",page.includes("verifiedBrandAsset(app.id)")&&page.includes("official logo")],
 ["PocketStomp unresolved-brand safeguard remains intact",page.includes('large?app.shortName:"LOGO"')&&page.includes("Official logo pending recovery")],
 ["Cinematic neon shell is explicit",css.includes("--neon:#21f2b6")&&css.includes(".hero{")&&css.includes(".posterCard")&&css.includes(".brandRail")],
 ["Hero uses local approved media and a local fallback",page.includes("/cinematic/cactusbyte-hero-approved.png")&&page.includes("/cinematic/cactusbyte.jpg")&&css.includes(".heroOverlay")&&!css.includes("https://")],
 ["Category strip uses non-shrinking scrollable pills",css.includes(".categoryStrip")&&css.includes(".categoryOn")&&css.includes(".categoryStrip button{flex:0 0 auto")],
 ["Desktop/Fold storefront keeps persistent brand rail",css.includes(".brandRail{position:fixed")&&css.includes("@media(max-width:980px)")],
 ["Phone storefront switches to compact full-width shell",css.includes("@media(max-width:759px)")&&css.includes(".brandRail{display:none}")&&css.includes("overflow-y:auto")],
 ["Bottom nav is persistent and mockup-aligned",page.includes('aria-label="CactusByte navigation"')&&css.includes(".bottomNav")],
 ["Updates and Settings destinations activate the intended Studio screens",page.includes('href="/studio#releases"')&&page.includes('href="/studio#settings"')&&studio.includes('hash==="releases"')&&studio.includes('hash==="settings"')],
 ["Unmatched search results receive a readable empty state",page.includes('role="status">No apps match your search or category.')&&css.includes(".emptyState")],
 ["Initial portfolio density remains capped",page.includes("apps.slice(0,8)")],
 ["Storefront display version derives from package release",page.includes('import packageInfo from "../../../package.json"')&&page.includes("STOREFRONT_VERSION=packageInfo.version")],
 ["Studio UI version remains package-aligned",studio.includes(`const V="${pkg.version}"`)], 
 ["Storefront footer includes a tappable CactusByte home link and rights notice",page.includes('className={styles.footerBrand} href="/"')&&page.includes("Cactus🌵Byte Studios™")&&page.includes("All Rights Reserved")],
 ["Studio footer links back to CactusByte without duplicate brand names",studio.includes('<footer><a className="footerBrand" href="/">Cactus🌵Byte Studios™</a> · v{V} · All Rights Reserved</footer>')],
 ["Poster art is bound to registry IDs and isolated from actions",page.includes('const primary=`/cinematic/${app.id}.jpg`')&&page.includes('const fallback=`/posters/${app.id}.svg`')&&page.includes("setSrc(fallback)")&&page.includes("img.decode().catch(recover)")&&page.includes("<PosterArtwork")&&css.includes(".posterArt{position:absolute")&&css.includes("isolation:isolate")&&!page.includes("styles.posterHit")],
 ["North Star featured row includes real SchismMatrix and no fictional apps",page.includes('"noproblem","fantasy-matrix"')&&!page.includes("firstep-kitchen")],
 ["Functional category shelf and nonduplicated discovery",page.includes("Explore Categories")&&page.includes("!featuredIds.includes(a.id)")&&page.includes('data-category={t.id}')&&!page.includes("Recommended Apps")],
 ["Mobile bottom navigation has five destinations",css.includes("grid-template-columns:repeat(5,minmax(0,1fr))")&&page.includes("Profile</a>")],
 ["All 14 app scenes remain local vector assets",["acelynn-pro","noproblem","fantasy-matrix","first-bearing","rivetex","pocketstomp","shadownex-prime","scouttrace","rapid-takeoff","terraflow-matrix","machzero","orbitgather","ghostlane","hustle-first"].every(id=>fs.existsSync(`public/posters/${id}.svg`)&&fs.readFileSync(`public/posters/${id}.svg`,"utf8").includes('viewBox="0 0 600 780"'))],
 ["Native modal focus and dismissal",page.includes("showModal()")&&page.includes("onCancel=")&&page.includes("previous?.focus")],
 ["Demo and share use local media and QR generation",page.includes("QRCode.toDataURL")&&page.includes("preload=\"metadata\"")&&page.includes("pocketstomp-60-second-demo.mp4")],
 ["Production deployment remains disabled",vercel?.git?.deploymentEnabled===false]
];

let failed=0;
for(const [name,ok] of checks){
 console.log(`${ok?"✓":"✗"} ${name}`);
 if(!ok)failed++;
}
console.log(`\n${checks.length-failed} passed · ${failed} failed`);
if(failed)process.exit(1);

// SLB10 approved-mockup fidelity contract.


{
    const flagship=fs.readFileSync(
        "public/cinematic/cactusbyte-hero-approved.png"
    );
    const actual=flagshipCreateHash("sha256")
        .update(flagship).digest("hex");
    if(actual!=="cdad54cb389bb7125ef8c458e7e93691a4e1b96aa4c4980011e2d6186029cd34"){
        throw new Error("Flagship artwork integrity mismatch");
    }
    console.log("PASS: Approved flagship artwork integrity");
}
if (flagshipCreateHash("sha256").update(fs.readFileSync("public/logo2.png")).digest("hex") !== "69c95cd90c32454e283a9fa8ff5bc3228db656b4adfb822101a267b4b8c36776") throw new Error("Approved CactusByte logo integrity mismatch");
console.log("PASS: Owner-approved CactusByte logo integrity");
