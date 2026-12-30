import {initializeApp} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {getAuth,GoogleAuthProvider,signInWithPopup,signOut,onAuthStateChanged,setPersistence,inMemoryPersistence} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {getFirestore,collection,doc,getDocFromServer,getDocsFromServer,query,orderBy,limit,startAfter,writeBatch,documentId} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import {firebaseConfig} from "./config.js";
const $=id=>document.getElementById(id);
const status=(s,error=false)=>{$("status").textContent=s;$("status").className=error?"error":"";};
let auth,db,admin=null,loaded=[],cursor=null,selected=null,epoch=0,loadingEpoch=-1;
const time=t=>Number.isFinite(t)&&t>0?new Date(t).toLocaleString():"—";
const premium=(g,now=Date.now())=>g?.enabled===true&&(g.untilMs===0||g.untilMs>now);
const paidPremium=(g,now=Date.now())=>premium(g,now)&&g.validThroughMs>now;
function clear(){epoch++;admin=null;$("filter").value="";$("who").textContent="";loaded=[];cursor=null;selected=null;$("rows").replaceChildren();$("audit").replaceChildren();$("deletions").replaceChildren();$("workspace").hidden=true;$("login").hidden=false;$("signout").hidden=true;if($("access").open)$("access").close("cancel");}
function td(tr,text){const el=document.createElement("td");el.textContent=text;tr.append(el);return el;}
function render(){
 const term=$("filter").value.toLowerCase();$("rows").replaceChildren();
 $("count").textContent=loaded.length;$("complimentary").textContent=loaded.filter(x=>premium(x.grant)).length;$("paid").textContent=loaded.filter(x=>paidPremium(x.paid)).length;
 for(const c of loaded.filter(c=>[c.name,c.email,c.uid].join(" ").toLowerCase().includes(term))){
  const tr=document.createElement("tr"),who=td(tr,c.name||"Guest"),detail=document.createElement("small");detail.textContent=[c.email,c.uid].filter(Boolean).join(" • ");who.append(detail);td(tr,time(c.firstSeenMs));td(tr,time(c.lastSeenMs)+(c.appVersion?"":" (sign-in)"));td(tr,[paidPremium(c.paid)?"Paid premium":null,premium(c.grant)?"Complimentary"+(c.grant.untilMs?" until "+time(c.grant.untilMs):" lifetime"):null].filter(Boolean).join(" • ")||"Free");const a=td(tr,""),b=document.createElement("button");b.textContent="Manage";b.onclick=()=>{selected=c;$("selected").textContent=c.name+" • "+c.uid;$("access").showModal();};a.append(b);$("rows").append(tr);
 }
}
async function ensure(){
 const who=admin?.uid,e=epoch;
 if(!who||auth.currentUser?.uid!==who)throw Error("Administrator sign-in required.");
 const r=await getDocFromServer(doc(db,"resumeproAdminRoles",who));
 if(e!==epoch||auth.currentUser?.uid!==who)throw Error("Administrator session changed.");
 if(!r.exists()||r.data().active!==true){clear();await signOut(auth);throw Error("Administrator access denied.");}
}
async function load(reset=false){
 const e=epoch;if(loadingEpoch===e)return;loadingEpoch=e;$("refresh").disabled=true;$("more").disabled=true;
 try{await ensure();if(reset){loaded=[];cursor=null;}
 const q=query(collection(db,"resumeproCustomers"),orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(50));const snapshot=await getDocsFromServer(q);if(e!==epoch)return;
 const entries=await Promise.all(snapshot.docs.map(async d=>{const c=d.data();const [g,p]=await Promise.all([getDocFromServer(doc(db,"resumeproComplimentary",d.id)),getDocFromServer(doc(db,"resumeproPaidEntitlements",d.id))]);return {...c,uid:d.id,grant:g.data(),paid:p.data()};}));
 if(e!==epoch)return;loaded.push(...entries);cursor=snapshot.docs.at(-1)||cursor;$("more").disabled=snapshot.size<50;render();status("Customer records refreshed.");
 }finally{if(loadingEpoch===e)loadingEpoch=-1;if(e===epoch){$("refresh").disabled=false;if(!cursor)$("more").disabled=true;}}
}
async function audit(){const e=epoch;await ensure();const s=await getDocsFromServer(query(collection(db,"resumeproAdminAudit"),orderBy("atMs","desc"),limit(50)));if(e!==epoch)return;$("audit").replaceChildren();for(const d of s.docs){const a=d.data(),tr=document.createElement("tr");td(tr,time(a.atMs));td(tr,a.uid);td(tr,a.enabled?"Granted":"Revoked");td(tr,a.actor);$("audit").append(tr);}}
async function deletionRequests(){
 const e=epoch;await ensure();
 const rows=await getDocsFromServer(query(collection(db,"resumeproDeletionRequests"),orderBy("requestedAt","desc"),limit(50)));
 if(e!==epoch)return;
 $("deletions").replaceChildren();
 for(const d of rows.docs){const r=d.data(),tr=document.createElement("tr");td(tr,time(r.requestedAt?.toMillis?.()));td(tr,r.email||"—");td(tr,d.id);$("deletions").append(tr);}
 status("Deletion requests refreshed.");
}
async function change(c,grant){
 await ensure();const e=epoch,actor=admin.uid,atMs=Date.now(),days=Number($("duration").value),untilMs=grant&&days?atMs+days*86400000:0;
 const ref=doc(collection(db,"resumeproAdminAudit")),data={enabled:grant,untilMs,actor,atMs,auditId:ref.id};const batch=writeBatch(db);batch.set(doc(db,"resumeproComplimentary",c.uid),data);batch.set(ref,{uid:c.uid,...data});await batch.commit();if(e!==epoch)return;await load(true);await audit();status(grant?"Complimentary access granted.":"Complimentary access revoked.");
}
function csv(s){s=String(s??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';}
function fail(e){status(e.message||"Request failed.",true);}
if(!firebaseConfig.apiKey||!firebaseConfig.appId){$("signin").disabled=true;status("Setup required: register the authorized Firebase Web app and configure its public SDK settings.",true);}
else {
 const app=initializeApp(firebaseConfig);auth=getAuth(app);db=getFirestore(app);
 $("signin").onclick=async()=>{try{await setPersistence(auth,inMemoryPersistence);await signInWithPopup(auth,new GoogleAuthProvider());}catch(e){fail(e);}};
 $("signout").onclick=()=>signOut(auth).catch(fail);
 onAuthStateChanged(auth,async user=>{clear();if(!user)return;const e=epoch;try{admin=user;await ensure();if(e!==epoch)return;$("who").textContent=user.email||user.uid;$("login").hidden=true;$("workspace").hidden=false;$("signout").hidden=false;await load(true);if(e===epoch){await audit();await deletionRequests();}}catch(err){if(e!==epoch)return;clear();await signOut(auth);fail(err);}});
 window.addEventListener("focus",()=>{if(admin)ensure().catch(fail);});
 $("refresh").onclick=()=>load(true).catch(fail);$("more").onclick=()=>load().catch(fail);$("audit-refresh").onclick=()=>audit().catch(fail);$("deletion-refresh").onclick=()=>deletionRequests().catch(fail);$("filter").oninput=render;
 $("access").addEventListener("close",()=>{const c=selected;selected=null;if(c&&["grant","revoke"].includes($("access").returnValue))change(c,$("access").returnValue==="grant").catch(fail);});
 $("export").onclick=async()=>{try{await ensure();const lines=[["UID","Name","Email","First seen","Last seen","Complimentary","Paid"],...loaded.map(c=>[c.uid,c.name,c.email,time(c.firstSeenMs),time(c.lastSeenMs),premium(c.grant),paidPremium(c.paid)])].map(r=>r.map(csv).join(",")).join("\n");const u=URL.createObjectURL(new Blob([lines],{type:"text/csv"}));const a=document.createElement("a");a.href=u;a.download="resumepro-customers.csv";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}catch(e){fail(e);}};
}
