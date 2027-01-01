import { useEffect,useState } from "react";
import { createPortal } from "react-dom";
import badgeGameDecor from "../assets/images/game.webm";
import { Link, useLocation } from "react-router-dom";
import Stars from "../components/Stars";
import DragonflyLoader from "../components/DragonflyLoader";
import PrivateMessagesPanel from "./PrivateMessagesPanel";
import CommunityProfileEditor from "../components/CommunityProfileEditor";
import UserFeedbackPanel from "../components/UserFeedbackPanel";
import "./AccountPage.css";
import SecretSymbol from "../components/SecretSymbol";
const API_BASE=window.location.hostname==="localhost"||window.location.hostname==="127.0.0.1"?"http://localhost:5000/api":"https://ineveryunivers-books-api.onrender.com/api";
const roleNames={owner:"Vlastník",admin:"Administrátor",moderator:"Moderátor",beta_tester:"Beta tester",member:"Člen"};
const BADGE_CATEGORY_IMAGES=["fakt-posledni-stranka","posledni-mozkova-bunka","plot-twist","thetractorlvldk","not-your-theo-official","nech-me-domluvit","omylem-legendarni"];
function isBadgeEarned(badge){
 return badge?.earned===true || badge?.earned===1 || badge?.earned==="1" || String(badge?.earned).toLowerCase()==="true";
}
function badgeImageSources(badge, categoryIndex){
 const candidates=[
  badge?.image_url,
  `/odznaky/${categoryIndex+1}/${badge?.badge_key}.webp`,
  `/odznaky/${badge?.badge_key}.webp`,
 ];
 return [...new Set(candidates.filter(value=>typeof value==="string"&&value.trim()))];
}
function advanceBadgeImage(event){
 const image=event.currentTarget;
 const sources=JSON.parse(image.dataset.sources||"[]");
 const next=Number(image.dataset.sourceIndex||0)+1;
 if(next<sources.length){
  image.dataset.sourceIndex=String(next);
  image.dataset.pixelated="";
  image.dataset.pixelating="";
  image.classList.remove("pixelation-fallback");
  image.parentElement?.classList.remove("is-pixelation-fallback");
  image.style.display="";
  image.src=sources[next];
  return;
 }
 image.style.display="none";
 image.dataset.imageFailed="true";
 const fallback=image.nextElementSibling;
 if(fallback){fallback.style.display="grid";fallback.textContent="✧";}
}

export default function AccountPage(){
 const location=useLocation();
 const storedReturnTo=location.state?.returnTo || sessionStorage.getItem("iuAccountReturnTo") || sessionStorage.getItem("iuLastPublicLocation");
 const returnTo=typeof storedReturnTo==="string" && storedReturnTo.startsWith("/") && !storedReturnTo.startsWith("//") && !storedReturnTo.startsWith("/account") ? storedReturnTo : "/";
 function clearReturnTo(){
  sessionStorage.removeItem("iuAccountReturnTo");
  sessionStorage.removeItem("iuLastPublicLocation");
 }
 const [mode,setMode]=useState(new URLSearchParams(window.location.search).has("reset")?"reset":new URLSearchParams(window.location.search).has("verify")?"verify":"login"),[tab,setTab]=useState(["messages","badges","support"].includes(new URLSearchParams(window.location.search).get("tab"))?new URLSearchParams(window.location.search).get("tab"):"profile"),[openBadgeCategories,setOpenBadgeCategories]=useState({}),[identifier,setIdentifier]=useState(""),[forgotEmail,setForgotEmail]=useState(""),[resetToken]=useState(new URLSearchParams(window.location.search).get("reset")||""),[verifyToken]=useState(new URLSearchParams(window.location.search).get("verify")||""),[verificationEmail,setVerificationEmail]=useState(""),[email,setEmail]=useState(""),[username,setUsername]=useState(""),[displayName,setDisplayName]=useState(""),[password,setPassword]=useState(""),[avatarUrl,setAvatarUrl]=useState(""),[user,setUser]=useState(null),[badgeCategories,setBadgeCategories]=useState([]),[loading,setLoading]=useState(true),[submitting,setSubmitting]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(""),[currentPassword,setCurrentPassword]=useState(""),[newPassword,setNewPassword]=useState(""),[confirmPassword,setConfirmPassword]=useState(""),[notificationUnread,setNotificationUnread]=useState(0),[betaAccess,setBetaAccess]=useState(false),[avatarUploading,setAvatarUploading]=useState(false),[avatarCropSource,setAvatarCropSource]=useState(""),[avatarZoom,setAvatarZoom]=useState(1),[avatarOffsetX,setAvatarOffsetX]=useState(0),[avatarOffsetY,setAvatarOffsetY]=useState(0),[showSecretMessage,setShowSecretMessage]=useState(false);
 const token=()=>sessionStorage.getItem("userToken");
 async function request(path,options={}){const r=await fetch(`${API_BASE}${path}`,{...options,headers:{...(options.body && !(options.body instanceof FormData)?{"Content-Type":"application/json"}:{}),Authorization:`Bearer ${token()}`,...options.headers}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||"Požadavek se nezdařil.");return d;}
 async function checkBetaAccess(authToken=token()){try{const response=await fetch(`${API_BASE}/beta/overview`,{headers:{Authorization:`Bearer ${authToken}`}});if(response.ok){setBetaAccess(true);return true;}setBetaAccess(false);return false;}catch{setBetaAccess(false);return false;}}
 async function loadBadgeCategories(authToken=token()){
  const response=await fetch(`${API_BASE}/auth/profile/community`,{headers:{Authorization:`Bearer ${authToken}`}});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(data.message||`Katalog odznaků se nepodařilo načíst (HTTP ${response.status}).`);
  const categories=Array.isArray(data.profile?.badge_categories)?data.profile.badge_categories:[];
  setBadgeCategories(categories);
  setError("");
  return categories;
 }
 useEffect(()=>{if(!verifyToken)return;let live=true;setSubmitting(true);fetch(`${API_BASE}/auth/verify-email`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:verifyToken})}).then(async response=>{const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(data.message||"E-mail se nepodařilo ověřit.");if(live){setMode("login");setMessage(data.message||"E-mail byl ověřen. Nyní se můžeš přihlásit.");window.history.replaceState({},"",window.location.pathname);}}).catch(error=>{if(live){setMode("verify-failed");setError(error.message);}}).finally(()=>{if(live)setSubmitting(false);});return()=>{live=false;};},[verifyToken]);
 useEffect(()=>{let live=true;const t=token();if(!t){setLoading(false);return()=>{live=false;};}
  (async()=>{
   try{
    const response=await fetch(`${API_BASE}/auth/me`,{headers:{Authorization:`Bearer ${t}`}});
    const me=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(me.message||"Přihlášení vypršelo.");
    if(!live)return;
    setUser(me.user);setDisplayName(me.user.display_name||"");setAvatarUrl(me.user.avatar_url||"");await checkBetaAccess(t);
    try{await loadBadgeCategories(t);}catch(badgeError){if(live){setBadgeCategories([]);setError(badgeError.message);}}
   }catch(authError){if(live){sessionStorage.removeItem("userToken");setUser(null);setError(authError.message||"Nepodařilo se ověřit přihlášení.");}}
   finally{if(live)setLoading(false);}
  })();
  return()=>{live=false;};
 },[]);
  useEffect(()=>{if(!user)return;let live=true;const refresh=async()=>{try{const r=await fetch(`${API_BASE}/notifications/unread-count`,{headers:{Authorization:`Bearer ${token()}`}});if(r.ok){const d=await r.json();if(live)setNotificationUnread(Number(d.notification_unread_count||0));}}catch{}};refresh();const onChange=()=>refresh();window.addEventListener("iu-notifications-changed",onChange);const timer=window.setInterval(refresh,30000);return()=>{live=false;window.removeEventListener("iu-notifications-changed",onChange);window.clearInterval(timer);};},[user]);
 async function submitAuth(e){e.preventDefault();setError("");setMessage("");setSubmitting(true);const registering=mode==="register";try{const r=await fetch(`${API_BASE}/auth/${registering?"register":"login"}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(registering?{email,username,display_name:displayName,password}:{identifier,password})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||"Přihlášení se nezdařilo.");if(registering&&d.verification_required){setVerificationEmail(email.trim());setPassword("");setMode("verify-pending");setMessage(d.message||"Poslali jsme ti ověřovací e-mail.");return;}sessionStorage.setItem("userToken",d.token);window.dispatchEvent(new Event("iu-auth-changed"));setUser(d.user);setAvatarUrl(d.user.avatar_url||"");await checkBetaAccess(d.token);setPassword("");setMessage("Přihlášení proběhlo úspěšně.");try{await loadBadgeCategories(d.token);}catch(badgeError){setError(badgeError.message);}}catch(e){setError(e.message);}finally{setSubmitting(false);}}
 async function resendVerification(e){e?.preventDefault();setError("");setMessage("");setSubmitting(true);try{const r=await fetch(`${API_BASE}/auth/resend-verification`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:verificationEmail||email})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||"Ověřovací e-mail se nepodařilo odeslat.");setMessage(d.message||"Pokud účet čeká na ověření, poslali jsme nový odkaz.");}catch(err){setError(err.message);}finally{setSubmitting(false);}}
 async function requestPasswordReset(e){
  e.preventDefault();setError("");setMessage("");setSubmitting(true);
  try{
   const r=await fetch(`${API_BASE}/auth/forgot-password`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:forgotEmail})});
   const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||"Žádost se nepodařilo odeslat.");
   setMessage(d.message||"Pokud je e-mail registrovaný, poslali jsme odkaz pro obnovu hesla.");
  }catch(err){setError(err.message);}finally{setSubmitting(false);}
 }
 async function submitPasswordReset(e){
  e.preventDefault();setError("");setMessage("");
  if(newPassword!==confirmPassword){setError("Nová hesla se neshodují.");return;}
  setSubmitting(true);
  try{
   const r=await fetch(`${API_BASE}/auth/reset-password`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:resetToken,new_password:newPassword})});
   const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||"Heslo se nepodařilo změnit.");
   setMessage(d.message||"Heslo bylo změněno. Nyní se můžeš přihlásit.");
   setNewPassword("");setConfirmPassword("");
   window.history.replaceState({}, "", window.location.pathname);
   setMode("login");
  }catch(err){setError(err.message);}finally{setSubmitting(false);}
 }
 async function saveProfile(e){e.preventDefault();setError("");setMessage("");try{const d=await request("/auth/profile",{method:"PUT",body:JSON.stringify({display_name:displayName,avatar_url:avatarUrl})});setUser(d.user);setMessage("Profil byl uložen.");}catch(e){setError(e.message);}}
 function selectAvatar(file){if(!file)return;setError("");setMessage("");if(!["image/jpeg","image/png","image/webp"].includes(file.type)){setError("Vyber obrázek JPG, PNG nebo WEBP.");return;}if(file.size>5*1024*1024){setError("Obrázek může mít nejvýše 5 MB.");return;}if(avatarCropSource)URL.revokeObjectURL(avatarCropSource);setAvatarCropSource(URL.createObjectURL(file));setAvatarZoom(1);setAvatarOffsetX(0);setAvatarOffsetY(0);}
 async function saveAvatarCrop(){if(!avatarCropSource)return;setError("");setMessage("");setAvatarUploading(true);try{const image=new Image();image.src=avatarCropSource;await image.decode();const size=640;const canvas=document.createElement("canvas");canvas.width=size;canvas.height=size;const context=canvas.getContext("2d");const scale=Math.max(size/image.naturalWidth,size/image.naturalHeight)*avatarZoom;const width=image.naturalWidth*scale;const height=image.naturalHeight*scale;const x=(size-width)/2+(avatarOffsetX/100)*size;const y=(size-height)/2+(avatarOffsetY/100)*size;context.drawImage(image,x,y,width,height);const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error("Ořez obrázku se nepodařil.")),"image/png",.92));const form=new FormData();form.append("avatar",blob,"avatar.png");const r=await fetch(`${API_BASE}/auth/profile/avatar`,{method:"POST",headers:{Authorization:`Bearer ${token()}`},body:form});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.message||"Obrázek se nepodařilo nahrát.");setAvatarUrl(d.avatar_url);setUser(current=>({...current,avatar_url:d.avatar_url}));setAvatarCropSource("");setMessage("Profilový obrázek byl upraven a uložen.");}catch(e){setError(e.message||"Obrázek se nepodařilo upravit.");}finally{setAvatarUploading(false);}}
 async function changePassword(e){e.preventDefault();setError("");setMessage("");if(newPassword!==confirmPassword){setError("Nová hesla se neshodují.");return;}try{const d=await request("/auth/change-password",{method:"POST",body:JSON.stringify({current_password:currentPassword,new_password:newPassword})});setCurrentPassword("");setNewPassword("");setConfirmPassword("");setMessage(d.message||"Heslo bylo změněno.");}catch(e){setError(e.message);}}
 async function logout(){try{await request("/auth/logout",{method:"POST"});}finally{sessionStorage.removeItem("userToken");window.dispatchEvent(new Event("iu-auth-changed"));setUser(null);setBadgeCategories([]);setMode("login");setMessage("Byl/a jsi odhlášen/a.");}}
 if(loading)return <main className="iu-account"><Stars/><DragonflyLoader variant="fullscreen" /></main>;
 if(!user)return <main className="iu-account"><Stars/><section className="iu-account-auth"><Link to={returnTo} className="iu-account-back" onClick={clearReturnTo}>← Zpět na web</Link><div className="iu-account-mark">✧</div><p className="iu-account-kicker">INEVERYUNIVERSE.BOOKS</p>
  <h1>{mode==="register"?"Vytvořit účet":mode==="forgot"?"Obnova hesla":mode==="reset"?"Nové heslo":mode==="verify-pending"?"Ještě ověř svůj e-mail":mode==="verify"?"Ověřujeme e-mail":mode==="verify-failed"?"Ověření se nezdařilo":"Vítej zpět"}</h1>
  <p className="iu-account-lead">{mode==="forgot"?"Zadej e-mail spojený s účtem. Pošleme ti odkaz pro nastavení nového hesla.":mode==="reset"?"Nastav si nové heslo. Odkaz je jednorázový a platí 30 minut.":mode==="verify-pending"?"Na zadanou adresu jsme poslali ověřovací odkaz. Po ověření se budeš moci přihlásit.":mode==="verify"?"Chvilku strpení, ověřujeme tvou e-mailovou adresu.":"Vstup do světa příběhů a vlastního čtenářského prostoru."}</p>
  {mode==="login"||mode==="register"?<div className="iu-account-switch"><button type="button" className={mode==="login"?"active":""} onClick={()=>{setMode("login");setError("");setMessage("");}}>Přihlášení</button><button type="button" className={mode==="register"?"active":""} onClick={()=>{setMode("register");setError("");setMessage("");}}>Registrace</button></div>:null}
  {mode==="verify-pending"?<div className="iu-account-form"><p className="iu-account-success">{message}</p><label>E-mail<input type="email" value={verificationEmail} onChange={e=>setVerificationEmail(e.target.value)} required autoComplete="email"/></label>{error&&<p className="iu-account-error">{error}</p>}<button type="button" className="iu-account-primary" disabled={submitting} onClick={resendVerification}>{submitting?"Odesílám…":"Poslat ověřovací e-mail znovu"}</button><button type="button" className="iu-account-text-button" onClick={()=>{setMode("login");setError("");setMessage("");}}>Zpět na přihlášení</button></div>
  :mode==="verify"?<div className="iu-account-form"><p className="iu-account-success">Ověřujeme tvůj odkaz…</p></div>
  :mode==="verify-failed"?<div className="iu-account-form">{error&&<p className="iu-account-error">{error}</p>}<label>E-mail<input type="email" value={verificationEmail} onChange={e=>setVerificationEmail(e.target.value)} required autoComplete="email"/></label><button type="button" className="iu-account-primary" disabled={submitting||!verificationEmail} onClick={()=>{setMode("verify-pending");resendVerification();}}>Poslat nový ověřovací odkaz</button><button type="button" className="iu-account-text-button" onClick={()=>{setMode("login");setError("");}}>Zpět na přihlášení</button></div>
  :mode==="forgot"?<form className="iu-account-form" onSubmit={requestPasswordReset}><label>E-mail<input type="email" value={forgotEmail} onChange={e=>setForgotEmail(e.target.value)} required autoComplete="email"/></label>{error&&<p className="iu-account-error">{error}</p>}{message&&<p className="iu-account-success">{message}</p>}<button className="iu-account-primary" disabled={submitting}>{submitting?"Odesílám…":"Poslat odkaz pro obnovu"}</button><button type="button" className="iu-account-text-button" onClick={()=>{setMode("login");setError("");setMessage("");}}>Zpět na přihlášení</button></form>
  :mode==="reset"?<form className="iu-account-form" onSubmit={submitPasswordReset}><label>Nové heslo<input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required minLength={10} maxLength={256} autoComplete="new-password"/></label><label>Potvrzení nového hesla<input type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required minLength={10} maxLength={256} autoComplete="new-password"/></label>{error&&<p className="iu-account-error">{error}</p>}{message&&<p className="iu-account-success">{message}</p>}<button className="iu-account-primary" disabled={submitting}>{submitting?"Ukládám…":"Nastavit nové heslo"}</button></form>
  :<form className="iu-account-form" onSubmit={submitAuth}>{mode==="register"?<><label>E-mail<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email"/></label><label>Uživatelské jméno<input value={username} onChange={e=>setUsername(e.target.value)} required minLength={3} maxLength={30}/></label><label>Zobrazované jméno<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={60}/></label></>:<label>E-mail nebo uživatelské jméno<input value={identifier} onChange={e=>setIdentifier(e.target.value)} required autoComplete="username"/></label>}<label>Heslo<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={mode==="register"?10:undefined} autoComplete={mode==="register"?"new-password":"current-password"}/></label>{error&&<p className="iu-account-error">{error}</p>}{message&&<p className="iu-account-success">{message}</p>}<button className="iu-account-primary" disabled={submitting}>{submitting?"Chvilku strpení…":mode==="register"?"Vytvořit účet":"Přihlásit se"}</button>{mode==="login"&&<button type="button" className="iu-account-text-button" onClick={()=>{setForgotEmail(identifier.includes("@")?identifier:"");setMode("forgot");setError("");setMessage("");}}>Zapomněla jsem heslo</button>}</form>}
 </section></main>;
 const roles=user.roles||[];return <main className="iu-account"><Stars/><header className="iu-account-header"><Link to="/" className="iu-account-brand"><span>✧</span> ineveryunivers.books</Link><div><Link to={returnTo} onClick={clearReturnTo}>Zpět na web</Link><button onClick={logout}>Odhlásit se</button></div></header><div className="iu-account-layout"><aside className="iu-account-sidebar"><div className="iu-profile-summary"><div className="iu-profile-avatar">{avatarUrl?<img src={avatarUrl} alt="Avatar"/>:(displayName||user.username||"U").slice(0,1).toUpperCase()}</div><h2>{displayName||user.display_name||user.username}</h2><p>@{user.username}</p><span className="iu-member-pill">{roles.map(r=>roleNames[r]||r).join(" · ")}</span></div><nav>{[["profile","♙","Můj profil"],["messages","✉","Soukromé zprávy"],["notifications","✧","Upozornění"],["badges","✧","Moje odznaky"],["security","⌑","Zabezpečení"],["activity","≡","Moje aktivita"],["settings","⚙","Nastavení"],["support","✧","Stížnosti a nápady"]].map(([id,icon,label])=><button key={id} className={tab===id?"active":""} onClick={()=>{setTab(id);setError("");setMessage("");}}><span>{icon}</span>{label}{id==="notifications"&&notificationUnread>0&&<i className="iu-account-nav-dot" aria-label={`${notificationUnread} nepřečtených upozornění`} title={`${notificationUnread} nepřečtených upozornění`}/>}</button>)}</nav><div className="iu-account-sidebar-links">{roles.some(r=>["owner","admin"].includes(r))&&<Link to="/sprahnikone141614">Administrace</Link>}{(betaAccess||roles.some(r=>["owner","admin","beta_tester"].includes(r)))&&<Link to="/sprahnikone141614/beta">Beta centrum</Link>}{roles.includes("moderator")&&<Link to="/moderation">Moderace komunity</Link>}</div></aside>
 <section className="iu-account-main"><p className="iu-account-kicker">OSOBNÍ PROSTOR ČLENA</p><h1>{({profile:"Můj profil",messages:"Soukromé zprávy",notifications:"Upozornění",badges:"Moje odznaky",security:"Zabezpečení účtu",activity:"Moje aktivita",settings:"Nastavení",support:"Stížnosti a nápady"})[tab]}</h1>{tab==="badges"?<div className="iu-badge-intro"><div className="iu-badge-intro-title">ACHIEVEMENTS UNLOCKED!</div><p>Vítej ve hře, kde se odměňuje zvědavost, posedlost příběhy i podezřele dlouhý čas strávený na webu. Plň úkoly, objevuj tajemství a sbírej odznaky. Některé získáš snadno. Jiné tě pořádně potrápí. A o některých raději ani nevíš.</p><video className="iu-badge-game-decor" src={badgeGameDecor} aria-hidden="true" autoPlay loop muted playsInline preload="metadata"/><p className="iu-badge-intro-cta">Tak co, jdeš do toho?</p></div>:<p className="iu-account-lead">{tab==="profile"?"Uprav si podobu svého profilu, kterou uvidí ostatní členové.":tab==="messages"?"Soukromá komunikace mezi tebou a ostatními členy.":tab==="notifications"?"Důležité novinky a změny týkající se tvého účtu.":tab==="security"?"Pečuj o bezpečnost svého účtu a přístupových údajů.":tab==="activity"?"Na jednom místě najdeš svou komunitní aktivitu.":tab==="support"?"Pošli administraci problém nebo nápad. Odpovědi a další komunikaci najdeš bezpečně zde.":"Nastavení tvého osobního prostoru."}</p>}
 {error&&<p className="iu-account-error">{error}</p>}{message&&<p className="iu-account-success">{message}</p>}
 {tab==="messages"&&<PrivateMessagesPanel userId={user.id} initialRecipientId={new URLSearchParams(window.location.search).get("messageTo")}/> }
 {tab==="notifications"&&<NotificationsPanel request={request}/> }
 {tab==="support"&&<UserFeedbackPanel request={request}/> }
 {tab==="support"&&<SecretSymbol eggKey="feedback_envelope" glyph="envelope" alt="Tajný vzkaz v podpoře" className="iu-secret-symbol-envelope" onActivate={()=>setShowSecretMessage(true)}/>}
 {showSecretMessage&&createPortal(<div className="iu-secret-message-overlay" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setShowSecretMessage(false);}}><section className="iu-secret-message" role="dialog" aria-modal="true" aria-labelledby="iu-secret-message-title"><div className="iu-secret-message-stamp">PŘÍSNĚ TAJNÉ</div><button type="button" className="iu-secret-message-close" onClick={()=>setShowSecretMessage(false)} aria-label="Zavřít tajný vzkaz">×</button><p className="iu-secret-message-kicker" id="iu-secret-message-title">DŮVĚRNÉ SDĚLENÍ Z VESMÍRNÉ CENTRÁLY</p><p className="iu-secret-message-level">Úroveň utajení: Zbytečně vysoká</p><p>Milá mozková buňko,</p><p>gratuluji! Právě ses dostal/a k informaci, která měla zůstat utajena před veřejností, mimozemskými civilizacemi a především před lidmi, kteří neumějí ocenit dobrý humor.</p><p>Po důkladném prozkoumání tvé aktivity jsme dospěli k závěru, že:</p><ul><li>máš podezřele dobrý vkus,</li><li>pravděpodobně trávíš na tomto webu víc času, než bys měl/a,</li><li>a někdo by ti měl připomenout, že venku existuje i skutečný vesmír.</li></ul><p>Ale kdo jsme my, abychom soudili? My jsme jen banda hvězdných šmíráků.</p><p className="iu-secret-message-destruction">Tato zpráva se po přečtení sama zničí.</p><p>Nebo taky ne. Jsme totiž technologicky vyspělí, ale administrativně naprosto neschopní.</p><p>S pozdravem,<br/><strong>Vesmírná centrála InEveryUniverse</strong><br/><em>„Víme o tobě. Ale neboj, zatím.“</em> 🛸</p></section></div>,document.body)}
 {tab==="profile"&&<><form className="iu-account-form iu-profile-form" onSubmit={saveProfile}><div className="iu-profile-edit-avatar">{avatarUrl?<img src={avatarUrl} alt="Náhled profilového obrázku"/>:<span>{(displayName||user.username||"U").slice(0,1).toUpperCase()}</span>}</div><label>Profilový obrázek<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>selectAvatar(e.target.files?.[0])} disabled={avatarUploading}/><small>{avatarUploading?"Nahrávám obrázek…":"JPG, PNG nebo WEBP, maximálně 5 MB. Po výběru můžeš obrázek oříznout."}</small></label>{avatarCropSource&&<div className="iu-avatar-crop-panel"><h3>Upravit profilový obrázek</h3><div className="iu-avatar-crop-frame"><img src={avatarCropSource} alt="Náhled ořezu" style={{transform:`translate(${avatarOffsetX}%,${avatarOffsetY}%) scale(${avatarZoom})`}}/></div><label>Přiblížení <input type="range" min="1" max="3" step=".05" value={avatarZoom} onChange={e=>setAvatarZoom(Number(e.target.value))}/></label><label>Vodorovná poloha <input type="range" min="-50" max="50" value={avatarOffsetX} onChange={e=>setAvatarOffsetX(Number(e.target.value))}/></label><label>Svislá poloha <input type="range" min="-50" max="50" value={avatarOffsetY} onChange={e=>setAvatarOffsetY(Number(e.target.value))}/></label><div className="iu-avatar-crop-actions"><button type="button" onClick={()=>setAvatarCropSource("")} disabled={avatarUploading}>Zrušit</button><button type="button" onClick={saveAvatarCrop} disabled={avatarUploading}>{avatarUploading?"Ukládám…":"Uložit ořez"}</button></div></div>}<label>Zobrazované jméno<input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={60}/></label><label>E-mail<input value={user.email} disabled/></label><label>Uživatelské jméno<input value={user.username} disabled/></label><button className="iu-account-primary">Uložit profil</button></form><CommunityProfileEditor request={request}/></>}
 {tab==="badges"&&<div className="iu-badge-categories">{badgeCategories.length?badgeCategories.map((category,categoryIndex)=>{
  const badges=Array.isArray(category.badges)?category.badges:[];
  const total=badges.length;
  const earnedCount=badges.filter(isBadgeEarned).length;
  const progress=total?Math.round(earnedCount/total*100):0;
  const headerImage=BADGE_CATEGORY_IMAGES[categoryIndex]||"fakt-posledni-stranka";
  const isOpen=Boolean(openBadgeCategories[category.category_key]);
  const toggleCategory=()=>setOpenBadgeCategories(current=>({...current,[category.category_key]:!current[category.category_key]}));
  return <section className={`iu-badge-category iu-badge-category-${categoryIndex%7} iu-badge-category-key-${category.category_key} ${isOpen?"is-open":"is-closed"}`} key={category.category_key}>
   <header className="iu-badge-category-header">
    <button type="button" className="iu-badge-category-toggle" onClick={toggleCategory} aria-expanded={isOpen} aria-label={`${isOpen?"Sbalit":"Rozbalit"} kategorii ${category.title}`}>
     <img src={`/odznaky/${headerImage}.webp`} alt={category.title} loading="lazy" onError={e=>{e.currentTarget.style.display="none";if(e.currentTarget.nextSibling)e.currentTarget.nextSibling.style.display="block";}}/>
     <span className="iu-badge-category-fallback">{category.title}</span>
     <span className={`iu-badge-category-chevron ${isOpen?"is-open":""}`} aria-hidden="true">⌄</span>
    </button>
   </header>
   {isOpen&&<>
   <p className="iu-badge-category-description">{([
    "Čti, dočítej a říkej si, že už opravdu jen jednu kapitolu. Všichni víme, jak to dopadne.",
    "Komentuj, piš zprávy a seznamuj se. Sociální život se totiž neodehraje sám.",
    "Prozkoumávej web, hledej skrytá zákoutí a nenech žádný pixel bez povšimnutí.",
    "Zapni soundtrack, poslouchej, objevuj a opakuj. Některé písničky prostě nejdou vypnout.",
    "Videa, trailery a zákulisí. Gauč připraven? Tak můžeš začít.",
    "Tvoje nápady, tvoje teorie, tvoje chvíle zazářit. Mikrofon je tvůj.",
    "Tajné úkoly, podivné náhody a achievementy, které se neodemknou jen tak. Hodně štěstí."
  ])[categoryIndex]||""}</p>
   <div className="iu-badge-progress" role="img" aria-label={`${earnedCount} z ${total} odznaků získáno`}><div className="iu-badge-progress-track"><span className="iu-badge-progress-fill" style={{width:`${progress}%`}}/></div><img className="iu-badge-progress-star" src="/odznaky/star.webp" alt="" aria-hidden="true" style={{left:`${progress}%`}}/></div>
   <div className="iu-badge-category-count">{earnedCount} / {total} odznaků</div>
   {badges.length?<div className="iu-badge-items">{badges.map(b=>{
    const earned=isBadgeEarned(b);
    const secret=Boolean(b.is_hidden)&&!earned;
    const sources=badgeImageSources(b,categoryIndex);
    return <article className={`iu-badge-item ${earned?"is-earned":"is-locked"} ${secret?"is-secret":""}`} key={b.badge_key}>
     <div className="iu-badge-item-art">
      {sources.length>0&&<img key={`${b.badge_key}-${earned?"earned":"locked"}`} src={sources[0]} alt={secret?"Tajný odznak":(b.title||"Odznak")} aria-hidden="true" loading="lazy" data-sources={JSON.stringify(sources)} data-source-index="0" onError={advanceBadgeImage}/>}
      <span className="iu-badge-fallback">{b.icon||"✧"}</span>
     </div>
     {!secret&&<>
      <p className="iu-badge-condition">{b.conditions||"Podmínky získání budou doplněny."}</p>
      <p className={`iu-badge-comment ${!b.description?"is-empty":""}`}>{b.description||"\u00a0"}</p>
      {earned&&b.awarded_at&&<small className="iu-badge-awarded">Získáno {new Date(b.awarded_at).toLocaleDateString("cs-CZ")}</small>}
     </>}
    </article>;
   })}</div>:<p className="iu-badge-empty-category">V této kategorii na tebe čekají další odznaky.</p>}
   </>}
  </section>;
 }):<p className="iu-empty-state">Katalog odznaků se nepodařilo načíst. {error||"Zkus stránku obnovit."}</p>}</div>}
 {tab==="security"&&<form className="iu-account-form iu-profile-form" onSubmit={changePassword}><label>Současné heslo<input type="password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} required autoComplete="current-password"/></label><label>Nové heslo<input type="password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} required minLength={10} autoComplete="new-password"/></label><label>Potvrzení nového hesla<input type="password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required minLength={10} autoComplete="new-password"/></label><small>Nové heslo musí mít alespoň 10 znaků. Po změně budou ostatní přihlášené relace odhlášeny.</small><button className="iu-account-primary">Změnit heslo</button></form>}
 {tab==="activity"&&<div className="iu-empty-state">Komunitní aktivita se zobrazí, až bude propojena s profilem.</div>}{tab==="settings"&&<div className="iu-empty-state">Nastavení soukromí a upozornění budeme postupně rozšiřovat.</div>}
 <div className="iu-account-meta">Členem od {user.created_at?new Date(user.created_at).toLocaleDateString("cs-CZ"):"—"}</div></section></div></main>;
}


function NotificationsPanel({request}) {
 const [items,setItems]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 async function load(){setError("");try{const data=await request("/notifications");setItems(data.notifications||[]);}catch(e){setError(e.message);}finally{setLoading(false);}}
 useEffect(()=>{load();},[]);
 async function markOne(id){try{await request(`/notifications/${id}/read`,{method:"PATCH"});setItems(current=>current.map(item=>item.id===id?{...item,read_at:new Date().toISOString()}:item));window.dispatchEvent(new Event("iu-notifications-changed"));}catch(e){setError(e.message);}}
 async function markAll(){try{await request("/notifications/read-all",{method:"POST"});setItems(current=>current.map(item=>({...item,read_at:item.read_at||new Date().toISOString()})));window.dispatchEvent(new Event("iu-notifications-changed"));}catch(e){setError(e.message);}}
 if(loading)return <DragonflyLoader variant="inline" size={76} />;
 return <div className="iu-notifications-panel">
  <div className="iu-notifications-heading"><h2>Tvoje upozornění</h2><button type="button" onClick={markAll} disabled={!items.some(item=>!item.read_at)}>Označit vše jako přečtené</button></div>
  {error&&<p className="iu-account-error">{error}</p>}
  {!items.length?<div className="iu-empty-state">Zatím tu nemáš žádná upozornění.</div>:items.map(item=><article className={`iu-notification-item${item.read_at?" is-read":" is-unread"}`} key={item.id}><div><span className="iu-notification-kicker">{new Date(item.created_at).toLocaleString("cs-CZ")}</span><h3>{item.title}</h3><p>{item.body}</p></div>{!item.read_at&&<button type="button" onClick={()=>markOne(item.id)}>Označit jako přečtené</button>}</article>)}
 </div>;
}
