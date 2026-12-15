"use client";

import {useEffect,useMemo,useState,useRef,type CSSProperties} from "react";
import {studioApps,type StudioApp} from "../../data/apps";
import {brandAssets,cactusByteBrand,verifiedBrandAsset} from "../../data/brand-assets";
import type {ReactNode} from "react";
import QRCode from "qrcode";
import styles from "./storefront.module.css";

const SCROLL_KEY="cb-storefront-scroll-v1";
const RECENT_KEY="cb-storefront-recent-v4";
import packageInfo from "../../../package.json";
const STOREFRONT_VERSION=packageInfo.version;

const featuredIds=["acelynn-pro","noproblem","fantasy-matrix","first-bearing","rivetex","pocketstomp"];
const moreIds=["shadownex-prime","scouttrace","rapid-takeoff","terraflow-matrix","machzero","orbitgather"];
const baseCategories=[
  {name:"All Apps",label:"All Apps"},
  {name:"Business",label:"Productivity"},
  {name:"Field Tools",label:"Field Tools"},
  {name:"Music & Audio",label:"Audio"},
  {name:"Recovery",label:"Recovery"},
  {name:"Sports",label:"Sports"},
  {name:"Construction",label:"Construction"},
  {name:"Security",label:"Security"},
  {name:"Marketplace",label:"Marketplace"},
  {name:"Navigation",label:"Navigation"},
  {name:"Beta Labs",label:"Beta Labs"}
];

const storefrontCopy:Record<string,{tagline:string;category:string;short:string;eyebrow?:string}>={
  "acelynn-pro":{tagline:"Professional audio diagnostics and A/B mix guidance for a clearer world.",category:"Music & Audio",short:"Hear More. Know More.",eyebrow:"REAL-TIME ANALYSIS · PRO AUDIO TOOLS"},
  noproblem:{tagline:"Property intelligence and guided field evidence for smarter service decisions.",category:"Field Tools",short:"Property intelligence, field ready."},
  "fantasy-matrix":{tagline:"Lineup, injury, waiver, and matchup decision support.",category:"Sports",short:"Smarter insights. Bigger wins."},
  "first-bearing":{tagline:"Private recovery tools for daily direction, connection, and support.",category:"Recovery",short:"Navigate further. Get home safer."},
  rivetex:{tagline:"Field-service operations, verified work evidence, and job coordination.",category:"Business",short:"Built for the field. Backed by real work."},
  pocketstomp:{tagline:"Skate-session tracking, trick feedback, speed, and coaching.",category:"Sports",short:"Create. Play. Take it anywhere."},
  machzero:{tagline:"Fast resale estimates and evidence-based pricing support.",category:"Business",short:"Know what it is worth."},
  "rapid-takeoff":{tagline:"Blueprint takeoffs and estimating for construction trades.",category:"Construction",short:"From plans to progress. Faster."},
  ghostlane:{tagline:"Privacy-focused route awareness and navigation.",category:"Navigation",short:"Route awareness with privacy first."},
  scouttrace:{tagline:"Mobile security and device-intelligence tools.",category:"Security",short:"Track. Identify. Protect."},
  "shadownex-prime":{tagline:"Live global situational intelligence from public spatial data.",category:"Field Tools",short:"See what others miss. Stay ahead."},
  "terraflow-matrix":{tagline:"Mobile landscaping, mowing, lawn care, and irrigation workflows.",category:"Field Tools",short:"Map. Manage. Grow."},
  orbitgather:{tagline:"Contractor lead intelligence and opportunity discovery.",category:"Business",short:"Find the next opportunity."},
  "hustle-first":{tagline:"Private community marketplace for buying, selling, trading, and services.",category:"Marketplace",short:"Buy. Sell. Build. Hustle together."}
};

const demoPaths:Record<string,string>={
  "acelynn-pro":"/demos/acelynn-pro-60-second-demo.mp4",
  "fantasy-matrix":"/demos/fantasy-football-matrix-60-second-demo.mp4",
  "first-bearing":"/demos/first-bearing-60-second-demo.mp4",
  machzero:"/demos/machzero-60-second-demo.mp4",
  "rapid-takeoff":"/demos/rapid-takeoff-60-second-demo.mp4",
  ghostlane:"/demos/ghostlane-60-second-demo.mp4",
  scouttrace:"/demos/acelynn-scouttrace-60-second-demo.mp4",
  "shadownex-prime":"/demos/shadownex-prime-60-second-demo.mp4",
  "terraflow-matrix":"/demos/terraflow-matrix-60-second-demo.mp4",
  noproblem:"/demos/no-problem-pressure-washing-matrix-60-second-demo.mp4",
  pocketstomp:"/demos/pocketstomp-60-second-demo.mp4",
  orbitgather:"/demos/orbitgather-60-second-demo.mp4"
};

const cardAccent:Record<string,string>={
  "acelynn-pro":"#9d4dff",
  noproblem:"#16d9ff",
  "fantasy-matrix":"#4ce37c",
  "first-bearing":"#f4bf62",
  rivetex:"#ff9838",
  pocketstomp:"#ff4fd8",
  machzero:"#47a8ff",
  "rapid-takeoff":"#447dff",
  ghostlane:"#8f76ff",
  scouttrace:"#00e6b8",
  "shadownex-prime":"#38bdf8",
  "terraflow-matrix":"#7ade55",
  orbitgather:"#4da7ff",
  "hustle-first":"#ff9f35"
};

function copyFor(app:StudioApp){
  return storefrontCopy[app.id]??{tagline:app.description,category:app.category,short:app.description};
}
const categories=[...baseCategories,...Array.from(new Set(studioApps.map(a=>copyFor(a).category))).filter(name=>!baseCategories.some(c=>c.name===name)).map(name=>({name,label:name}))];
function findApps(ids:string[]){return ids.map(id=>studioApps.find(app=>app.id===id)).filter(Boolean) as StudioApp[]}
function accentStyle(app:StudioApp){return {"--accent":cardAccent[app.id]??"#00f0b5"} as CSSProperties}

export default function StorefrontPage(){
  const[q,setQ]=useState("");
  const[category,setCategory]=useState("All Apps");
  const[recentIds,setRecentIds]=useState<string[]>([]);
  const[selected,setSelected]=useState<StudioApp|null>(null);
  const[demo,setDemo]=useState<StudioApp|null>(null);
  const[mobileSearch,setMobileSearch]=useState(false);
  const[showAll,setShowAll]=useState(false);
  const shellRef=useRef<HTMLDivElement>(null);

  // VF16: recover image failures before and after hydration.
  const heroImageRef=useRef<HTMLImageElement>(null);
  const [heroSrc,setHeroSrc]=useState("/cinematic/cactusbyte-hero-approved.png");

  useEffect(()=>{
    const img=heroImageRef.current;
    if(!img||heroSrc==="/cinematic/cactusbyte.jpg")return;

    let active=true;

    const recover=()=>{
      if(active)setHeroSrc("/cinematic/cactusbyte.jpg");
    };

    if(img.complete&&img.naturalWidth===0){
      recover();
    }else{
      void img.decode().catch(recover);
    }

    return()=>{active=false};
  },[heroSrc]);
  useEffect(()=>{const shell=shellRef.current;const mobile=()=>window.matchMedia("(max-width:759px)").matches;const save=()=>{try{sessionStorage.setItem(SCROLL_KEY,String(mobile()?shell?.scrollTop??0:window.scrollY))}catch{}};let frame=0;try{if(!location.hash){const y=Number(sessionStorage.getItem(SCROLL_KEY)||0);if(Number.isFinite(y)&&y>0)frame=requestAnimationFrame(()=>mobile()?shell?.scrollTo(0,y):window.scrollTo(0,y))}}catch{};window.addEventListener("pagehide",save);return()=>{cancelAnimationFrame(frame);window.removeEventListener("pagehide",save)}},[]);

  useEffect(()=>{try{const raw=localStorage.getItem(RECENT_KEY);const parsed=raw?JSON.parse(raw):[];setRecentIds(Array.isArray(parsed)?parsed.filter(x=>typeof x==="string"):[])}catch{}},[]);

  const featured=findApps(featuredIds);
  const more=[...findApps(moreIds),...studioApps.filter(a=>!featuredIds.includes(a.id)&&!moreIds.includes(a.id))];
  const recent=findApps(recentIds);
  const [active,setActive]=useState("home");
  const [mediaError,setMediaError]=useState(false);
  const [shareApp,setShareApp]=useState<StudioApp|null>(null);
  const filtering=!!q.trim()||category!=="All Apps";
  useEffect(()=>{setMediaError(false)},[demo]);
  useEffect(()=>{const update=()=>setActive(location.hash.slice(1)||"home");update();window.addEventListener("hashchange",update);return()=>window.removeEventListener("hashchange",update)},[]);
  const apps=useMemo(()=>studioApps.filter(app=>{
    const copy=copyFor(app);
    const haystack=`${app.name} ${app.shortName} ${copy.tagline} ${copy.category}`.toLowerCase();
    return (!q.trim()||haystack.includes(q.trim().toLowerCase()))&&(category==="All Apps"||(category==="Beta Labs"?app.channel==="beta":copy.category===category||app.category===category));
  }),[q,category]);
  const visibleApps=showAll||q.trim()||category!=="All Apps"?apps:apps.slice(0,8);

  function remember(app:StudioApp){
    const next=[app.id,...recentIds.filter(id=>id!==app.id)].slice(0,5);
    setRecentIds(next);try{localStorage.setItem(RECENT_KEY,JSON.stringify(next))}catch{}
  }
  function open(app:StudioApp){if(!app.url){setSelected(app);return}remember(app);window.open(app.url,"_blank","noopener,noreferrer")}
  function chooseCategory(name:string){setCategory(name);setActive("all-apps");requestAnimationFrame(()=>document.getElementById("all-apps")?.scrollIntoView({behavior:window.matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth",block:"start"}))}

  return <main className={styles.page}>
    <aside className={styles.brandRail}>
      <a className={styles.brandLockup} href="/" aria-label="CactusByte home">
        {cactusByteBrand.src&&<img src={cactusByteBrand.src} alt="" onError={e=>{e.currentTarget.style.display="none"}} />}
        <span><b>CACTUSBYTE</b><small>STUDIOS</small></span>
      </a>
      <div className={styles.railStatement}>
        <span>BOLDER APPS</span><span>BRIGHTER</span><span>REAL WORLDS</span>
      </div>
      <div className={styles.railArt} aria-hidden="true"><strong>Create Brighter Days.</strong><span>INDEPENDENT APP STUDIO</span></div>
      <nav className={styles.railNav} aria-label="CactusByte sections">
        <a className={active==="home"?styles.railOn:""} aria-current={active==="home"?"location":undefined} href="#home" onClick={()=>{setQ("");setCategory("All Apps")}}><NavIcon name="home"/> <span>Home</span></a>
        <a className={active==="featured"?styles.railOn:""} aria-current={active==="featured"?"location":undefined} href="#featured" onClick={()=>{setQ("");setCategory("All Apps")}}><NavIcon name="discover"/> <span>Discover</span></a>
        <a className={active==="all-apps"?styles.railOn:""} aria-current={active==="all-apps"?"location":undefined} href="#all-apps"><NavIcon name="apps"/> <span>Apps</span></a>
        <a className={active==="categories"?styles.railOn:""} aria-current={active==="categories"?"location":undefined} href="#categories"><NavIcon name="categories"/> <span>Categories</span></a>
        <a href="/studio"><NavIcon name="studio"/> <span>Studio</span></a>
        <a href="/studio#releases"><NavIcon name="updates"/> <span>Updates</span></a>
        <a href="/studio#settings"><NavIcon name="profile"/> <span>Profile</span></a>
      </nav>
      <div className={styles.railPlaque}><span>APPS</span><span>PEOPLE</span><span>BUILD</span><span>REAL</span><span>THINGS</span><b>🌵</b></div>
    </aside>

    <div className={styles.shell} ref={shellRef}>
      <header className={styles.topbar}>
        <a className={styles.mobileBrand} href="/" aria-label="CactusByte home">
          {cactusByteBrand.src&&<img src={cactusByteBrand.src} alt="" onError={e=>{e.currentTarget.style.display="none"}} />}
          <span><b>CactusByte Studios</b><small>Your apps. One launchpad.</small></span>
        </a>
        <label className={styles.search}><NavIcon name="search"/><input value={q} aria-label="Search apps" onChange={e=>setQ(e.target.value)} placeholder="Search apps, tools, creators..." /></label>
        <div className={styles.topActions}>
          <a href="/studio#releases" aria-label="Updates"><NavIcon name="updates"/></a>
          <a href="/studio#settings" aria-label="Profile"><NavIcon name="profile"/></a>
          <button className={styles.mobileSearchToggle} aria-label="Search apps" onClick={()=>setMobileSearch(v=>!v)}>⌕</button>
        </div>
      </header>

      {mobileSearch&&<label className={styles.mobileSearch}><NavIcon name="search"/><input autoFocus value={q} aria-label="Search apps" onChange={e=>setQ(e.target.value)} placeholder="Search apps..." /></label>}

      <section hidden={filtering} className={styles.hero} id="home">
  <img ref={heroImageRef}
    className={styles.heroMedia}
    src={heroSrc}
    alt=""
    decoding="async"
    onError={()=>{if(heroSrc!=="/cinematic/cactusbyte.jpg")setHeroSrc("/cinematic/cactusbyte.jpg")}}
  />
  <div className={styles.heroOverlay}/>
  <div className={styles.heroCopy}>
    <span className={styles.featureBadge}>INDEPENDENT APP STUDIO</span>
    <div className={styles.heroIdentity}>
      <img className={styles.flagshipLogo}
        src="/logo2.png"
        alt="CactusByte Studios official logo"/>
      <div>
        <h1>CactusByte Studios&#8482;</h1>
        <p>Your apps. One launchpad.</p>
      </div>
    </div>
    <p className={styles.heroDescription}>
      Discover our growing collection of purpose-built applications.
    </p>
    <div className={styles.heroActions}>
      <button onClick={()=>document.getElementById("featured")?.scrollIntoView({block:"start"})}>
        Explore Apps
      </button>
    </div>
  </div>
</section>

      <div className={styles.categoryStrip} id="categories">
        {categories.map(item=><button key={item.name} className={category===item.name?styles.categoryOn:""} aria-pressed={category===item.name} onClick={()=>chooseCategory(item.name)}>{item.label}</button>)}
      </div>

      {!filtering&&<><section className={styles.section} id="featured">
        <SectionHead title="Featured Apps" subtitle="Powerful tools. Real possibilities. Built by CactusByte Studios." action="#all-apps"/>
        <div className={styles.featuredGrid}>{featured.map(app=><PosterCard key={app.id} app={app} open={open} details={setSelected}/>)}</div>
      </section>

      {recent.length>0&&<section className={styles.section}>
        <SectionHead title="Continue Using" subtitle="Pick up where you left off." action="#all-apps"/>
        <div className={styles.recentGrid}>{recent.slice(0,4).map(app=><PosterCard key={app.id} app={app} open={open} details={setSelected} compact/>)}</div>
      </section>}

      <section className={styles.section} aria-label="Explore categories">
        <SectionHead title="Explore Categories" subtitle="Find apps by what moves you." action="#all-apps"/>
        <div className={styles.categoryTiles}>
          {([{id:"Music & Audio",label:"Music",glyph:"♫",sub:"Hear more"},{id:"Business",label:"Business",glyph:"▣",sub:"Build & grow"},{id:"Field Tools",label:"Field Tools",glyph:"⚒",sub:"Get it done"},{id:"Sports",label:"Sports",glyph:"✦",sub:"Play smarter"},{id:"Beta Labs",label:"Beta Labs",glyph:"✳",sub:"Early access"},{id:"All Apps",label:"All Apps",glyph:"🌵",sub:"Explore everything"}] as const).map(t=><button className={styles.categoryTile} data-category={t.id} key={t.id} onClick={()=>chooseCategory(t.id)}><span>{t.glyph}</span><b>{t.label}</b><small>{t.sub}</small></button>)}
        </div>
      </section>

      <section className={styles.section}>
        <SectionHead title="More from CactusByte Studios" subtitle="Different worlds. Same mission — premium tools for a bolder tomorrow." action="#all-apps"/>
        <div className={styles.moreGrid}>{more.map(app=><PosterCard key={app.id} app={app} open={open} details={setSelected} compact/>)}</div>
      </section>

      </>}

      <section className={styles.section} id="all-apps">
        <SectionHead title={q?"Search results":category==="All Apps"?"All Apps":category} subtitle={filtering?`${apps.length} matching apps`:"The complete CactusByte ecosystem."}/>
        <div className={styles.allGrid}>{visibleApps.map(app=><PosterCard key={app.id} app={app} open={open} details={setSelected} compact/>)}</div>
        {visibleApps.length===0&&<p className={styles.emptyState} role="status">No apps match your search or category. Try another search or select All Apps.</p>}
        {!q&&category==="All Apps"&&apps.length>8&&<button className={styles.showAllButton} onClick={()=>setShowAll(v=>!v)}>{showAll?"Show Less":"View All Apps"} <span>{showAll?"↑":"↓"}</span></button>}
      </section>

      <section className={styles.studioArtwork} aria-label="About CactusByte Studios"><img src="/logo2.png" alt="CactusByte Studios official logo" loading="lazy" decoding="async"/><div><small>INDEPENDENT APP STUDIO</small><h2>Build. Develop. Scale.</h2><p>Purpose-built apps for real life.</p></div></section>
      <footer className={styles.footer}>
        <div><a className={styles.footerBrand} href="/" aria-label="CactusByte Studios app home">Cactus🌵Byte Studios™</a><small>All Rights Reserved</small></div>
        <span>v{STOREFRONT_VERSION}</span>
      </footer>
    </div>

    <nav className={styles.bottomNav} aria-label="CactusByte navigation">
      <a className={active==="home"?styles.navOn:""} aria-current={active==="home"?"location":undefined} href="#home" onClick={()=>{setQ("");setCategory("All Apps")}}><NavIcon name="home"/>Home</a>
      <a className={active==="all-apps"?styles.navOn:""} aria-current={active==="all-apps"?"location":undefined} href="#all-apps"><NavIcon name="apps"/>Apps</a>
      <a href="/studio"><NavIcon name="studio"/>Studio</a>
      <a href="/studio#releases"><NavIcon name="updates"/>Updates</a>
      <a href="/studio#settings"><NavIcon name="profile"/>Profile</a>
    </nav>

    {selected&&!demo&&!shareApp&&<Modal key="details" className={styles.detail} app={selected} close={()=>setSelected(null)} label="app-detail-title">
        <button className={styles.close} aria-label="Close details" onClick={()=>setSelected(null)}>×</button>
        <div className={styles.detailGlow}/>
        <div className={styles.detailHero}><BrandMark app={selected} large/><div><span>{copyFor(selected).category}</span><h2 id="app-detail-title">{selected.name}</h2><p>{copyFor(selected).short}</p></div></div>
        <p className={styles.detailDescription}>{copyFor(selected).tagline}</p>
        <div className={styles.detailMeta}><span>{selected.version}</span><span>{selected.platform}</span><span>{selected.status} (registry)</span></div>
        <div className={styles.detailActions}><button disabled={!selected.url} onClick={()=>open(selected)}>Open App</button>{demoPaths[selected.id]?<button className={styles.secondaryButton} onClick={e=>{e.currentTarget.focus({preventScroll:true});setDemo(selected)}}>▶ Watch Demo</button>:<p>Demo not yet available.</p>}</div>
        {selected.monetization&&<p>{selected.monetization.free} · {selected.monetization.proPrice} (listed plan; confirm in Studio)</p>}
        <p>{selected.capabilities.join(" · ")}</p><a href="/studio">Plans and account access in Studio</a>{selected.url&&<button onClick={e=>{e.currentTarget.focus({preventScroll:true});setShareApp(selected)}}>Share app / QR</button>}
        {brandAssets[selected.id]?.status==="unresolved"&&<p className={styles.brandWarning}>Official logo pending recovery. No substitute artwork is being used.</p>}
      </Modal>}

    {demo&&demoPaths[demo.id]&&<Modal key="demo" className={styles.demoModal} close={()=>setDemo(null)} label="demo-title">
        <button className={styles.close} aria-label="Close demo" onClick={()=>setDemo(null)}>×</button>
        <div className={styles.demoTitle}><BrandMark app={demo}/><div><small>60-SECOND DEMO</small><h2 id="demo-title">{demo.name}</h2></div></div>
        <video src={demoPaths[demo.id]} controls preload="metadata" playsInline onError={()=>setMediaError(true)}/>
        {mediaError&&<p role="alert">Demo could not play. Close and try again.</p>}
      </Modal>}
    {shareApp&&<Modal key="share" className={styles.detail} close={()=>setShareApp(null)} label="share-title"><SharePanel app={shareApp} close={()=>setShareApp(null)}/></Modal>}
  </main>
}

function NavIcon({name}:{name:string}){
 const paths:Record<string,string>={home:"M3 10l9-7 9 7v10h-6v-6H9v6H3z",discover:"M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z M15.8 8.2l-2.3 5.3-5.3 2.3 2.3-5.3z",apps:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",categories:"M3 4h7v7H3z M14 4h7v4h-7z M14 12h7v8h-7z M3 15h7v5H3z",studio:"M10 22V13H6a4 4 0 0 1-4-4V6h4v3h4V5a2 2 0 0 1 4 0v9h4V9h4v5a4 4 0 0 1-4 4h-4v4z M8 22h8",updates:"M20 11a8 8 0 1 0-2 6 M20 4v7h-7 M12 7v5l3 2 M5 20h5",profile:"M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8 M4 21v-2a8 8 0 0 1 16 0v2",search:"M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14 M15 15l6 6"};
 return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]??paths.apps}/></svg>;
}

function SectionHead({title,subtitle,action}:{title:string;subtitle:string;action?:string}){
  return <div className={styles.sectionHead}><div><h2>{title}</h2><p>{subtitle}</p></div>{action&&<a href={action}>View All →</a>}</div>
}


function PosterArtwork({app,compact}:{app:StudioApp;compact:boolean}){
  const primary=`/cinematic/${app.id}.jpg`;
  const fallback=`/posters/${app.id}.svg`;
  const [src,setSrc]=useState(primary);
  const imageRef=useRef<HTMLImageElement>(null);

  useEffect(()=>{
    const img=imageRef.current;
    if(!img||src===fallback)return;
    let active=true;
    const recover=()=>{
      if(active)setSrc(fallback);
    };

    if(img.complete){
      if(img.naturalWidth===0)recover();
      else void img.decode().catch(recover);
    }

    return()=>{active=false};
  },[src,fallback]);

  return <img ref={imageRef} src={src}
    alt="" loading={compact?"lazy":"eager"}
    decoding="async"
    onError={()=>{if(src!==fallback)setSrc(fallback)}}
    onLoad={e=>{
      const img=e.currentTarget;
      if(src!==fallback){
        void img.decode().catch(()=>{
          if(imageRef.current===img)setSrc(fallback);
        });
      }
    }}/>;
}

function PosterCard({app,open,details,compact=false}:{app:StudioApp;open:(app:StudioApp)=>void;details:(app:StudioApp)=>void;compact?:boolean}){
  const copy=copyFor(app);
  return <article className={compact?styles.posterCardCompact:styles.posterCard} data-app={app.id} style={accentStyle(app)}>

    {/* Avoid autoplaying a grid of demos; each real video remains available from app details. */}
    <div className={styles.posterArt} aria-hidden="true"><PosterArtwork key={app.id} app={app} compact={compact}/></div>
    <div className={styles.posterShade}/>
    <div className={styles.posterTop}><BrandMark app={app}/><span>{copy.category}</span></div>
    <div className={styles.posterBody}><h3>{app.shortName}</h3><p>{copy.short}</p><div className={styles.cardActions}><button className={styles.posterCta} aria-label={`Open ${app.name}`} onClick={e=>{e.currentTarget.focus({preventScroll:true});open(app)}}>{app.url?"Open":"Details"} ↗</button><button className={styles.posterDetails} aria-label={`Details for ${app.name}`} onClick={e=>{e.currentTarget.focus({preventScroll:true});details(app)}}>ⓘ</button></div></div>

  </article>
}

function SharePanel({app,close}:{app:StudioApp;close:()=>void}){
 const [qr,setQr]=useState("");const [note,setNote]=useState("");const url=app.url??"";
 useEffect(()=>{let alive=true;QRCode.toDataURL(url,{errorCorrectionLevel:"H",margin:4,width:320,color:{dark:"#073b38",light:"#ffffff"}}).then(data=>{if(alive)setQr(data)}).catch(()=>{if(alive)setNote("QR unavailable; use the link below.")});return()=>{alive=false}},[url]);
 async function share(){try{if(navigator.share)await navigator.share({title:app.name,url});else{await navigator.clipboard.writeText(url);setNote("Link copied.")}}catch(e){if(!(e instanceof Error&&e.name==="AbortError"))setNote("Sharing unavailable. Copy the link below.")}}
 return <><button className={styles.close} onClick={close} aria-label="Close share">×</button><h2 id="share-title">Share {app.shortName}</h2><div className={styles.shareBrand}><BrandMark app={app}/><span>{app.name}</span></div>{qr&&<img className={styles.shareQr} src={qr} alt={`QR code for ${app.shortName}`}/>}<a className={styles.shareLink} href={url}>{url}</a><button onClick={()=>void share()}>Share / Copy Link</button><p role="status">{note}</p></>
}

function Modal({className,app,close,label,children}:{className:string;app?:StudioApp;close:()=>void;label:string;children:ReactNode}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current;const previous=document.activeElement as HTMLElement|null;el?.showModal();return()=>{el?.close();if(previous?.isConnected)previous?.focus({preventScroll:true})}},[]);
 return <dialog ref={ref} className={className} data-app={app?.id} style={app?accentStyle(app):undefined} aria-labelledby={label} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}}>{children}</dialog>
}

function BrandMark({app,large=false}:{app:StudioApp;large?:boolean}){
  const brand=verifiedBrandAsset(app.id);
  if(!brand)return <div className={large?styles.wordmarkLarge:styles.wordmark} aria-label={`${app.shortName} official logo pending recovery`}><span>{large?app.shortName:"LOGO"}</span><small>{large?"Official logo pending recovery":"Pending"}</small></div>;
  return <div className={large?styles.logoLarge:styles.logo}><img src={brand.src!} onError={e=>{e.currentTarget.style.display="none"}} alt={`${app.shortName} official logo`}/></div>;
}
