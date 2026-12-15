const cfg=window.FOUR_CONFIG||{}, url=cfg.SUPABASE_URL, key=cfg.SUPABASE_ANON_KEY;
const $=id=>document.getElementById(id), cash=n=>"R"+Number(n||0).toLocaleString("en-ZA",{minimumFractionDigits:2,maximumFractionDigits:2}), day=d=>d?new Date(d).toLocaleDateString("en-ZA"):"—";
let sb,user,profile,customers=[];
const site=location.origin+location.pathname.replace(/referrals\/?$/,"");
const incomingRef=new URLSearchParams(location.search).get("ref");
if(incomingRef && /^[A-Za-z0-9_-]{3,40}$/.test(incomingRef)) localStorage.setItem("four_referral_code",incomingRef);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const msg=(id,t,bad=false)=>{ $(id).textContent=t;$(id).className=bad?"bad":""; };
const stat=(name,val)=>`<div class="stat"><small>${name}</small><b>${val}</b></div>`;
const link=code=>site+"?ref="+encodeURIComponent(code||"");
async function start(){
 $("year").textContent=new Date().getFullYear();
 if(!url||!key||url.includes("YOUR-PROJECT")){msg("loginMsg","Configure config.js with your Supabase project URL and public anon key.",true);return;}
 sb=window.supabase.createClient(url,key);
 const {data:{session}}=await sb.auth.getSession();if(session)await load(session.user);
 sb.auth.onAuthStateChange((_e,s)=>s?load(s.user):showLogin());
}
function showLogin(){$("login").hidden=false;$("app").hidden=true;}
async function load(u){
 user=u;const {data:p,error}=await sb.from("profiles").select("*").eq("id",u.id).single();
 if(error||!p){showLogin();msg("loginMsg","Profile unavailable. Contact administrator.",true);return;}
 profile=p;$("login").hidden=true;$("app").hidden=false;$("welcome").textContent="Welcome, "+(p.full_name||u.email);$("role").textContent=p.role;
 $("admin").hidden=p.role!=="admin";$("recruiter").hidden=p.role!=="recruiter";
 if(p.role==="admin")await adminLoad();if(p.role==="recruiter")await recruiterLoad();
}
async function adminLoad(){
 const [r,c,s]=await Promise.all([sb.from("profiles").select("*").eq("role","recruiter").order("created_at",{ascending:false}),sb.from("profiles").select("*").not("referred_by","is",null),sb.from("purchases").select("*")]);
 if(r.error||c.error||s.error){msg("createMsg",[r.error,c.error,s.error].filter(Boolean).map(x=>x.message).join(" | "),true);return;}
 customers=c.data||[];const sales=s.data||[],total=sales.reduce((a,x)=>a+Number(x.amount_zar),0);
 $("adminStats").innerHTML=stat("Recruiters",r.data.length)+stat("Referred customers",customers.length)+stat("Sales",sales.length)+stat("Sales value",cash(total));
 $("recruiterRows").innerHTML=r.data.map(x=>{let ps=sales.filter(p=>p.recruiter_id===x.id),refs=customers.filter(c=>c.referred_by===x.id).length;
 return `<tr><td>${esc(x.full_name)}<br>${esc(x.email)}</td><td><a href="${link(x.referral_code)}" target="_blank">${esc(x.referral_code)}</a></td><td>${refs}</td><td>${ps.length}</td><td>${cash(ps.reduce((a,p)=>a+Number(p.commission_zar),0))}</td><td class="${x.is_active?'status':'bad'}">${x.is_active?'Active':'Suspended'}</td><td><button class="outline toggle" data-id="${x.id}" data-active="${x.is_active}">${x.is_active?'Suspend':'Activate'}</button></td></tr>`}).join("")||"<tr><td colspan='7'>No recruiters yet.</td></tr>";
 $("customerRows").innerHTML=customers.map(c=>{let rec=r.data.find(x=>x.id===c.referred_by);return `<tr><td>${esc(c.full_name)}</td><td>${esc(c.email)}</td><td>${esc(rec?.full_name||"—")}</td><td>${day(c.created_at)}</td></tr>`}).join("")||"<tr><td colspan='4'>No referred customers yet.</td></tr>";
 $("saleCustomer").innerHTML='<option value="">Select referred customer</option>'+customers.map(c=>`<option value="${c.id}">${esc(c.full_name||c.email)} — ${esc(c.email)}</option>`).join("");
}
async function recruiterLoad(){
 if(!profile.is_active){$("recruiter").innerHTML="<div class='panel'>Your recruiter account is suspended. Contact administration.</div>";return;}
 const {data:c,error}=await sb.from("profiles").select("*").eq("referred_by",user.id).order("created_at",{ascending:false});
 if(error){$("recruiterStats").textContent=error.message;return;}customers=c||[];
 let p=[];if(customers.length){const x=await sb.from("purchases").select("*").in("customer_id",customers.map(v=>v.id));if(x.error){$("recruiterStats").textContent=x.error.message;return;}p=x.data||[];}
 $("recruiterStats").innerHTML=stat("Your recruits",customers.length)+stat("Confirmed sales",p.length)+stat("Sales value",cash(p.reduce((a,x)=>a+Number(x.amount_zar),0)))+stat("Commission accrued",cash(p.reduce((a,x)=>a+Number(x.commission_zar),0)));
 $("myLink").value=link(profile.referral_code);
 $("myRows").innerHTML=customers.map(c=>{let ps=p.filter(x=>x.customer_id===c.id);return `<tr><td>${esc(c.full_name||"Customer")}</td><td>${day(c.created_at)}</td><td>${ps.length}</td><td>${cash(ps.reduce((a,x)=>a+Number(x.commission_zar),0))}</td></tr>`}).join("")||"<tr><td colspan='4'>No referrals yet. Share your link.</td></tr>";
}
$("signupForm").addEventListener("submit",async e=>{
 e.preventDefault();msg("signupMsg","Creating account…");
 const ref=localStorage.getItem("four_referral_code")||null;
 const {data,error}=await sb.auth.signUp({email:$("signupEmail").value.trim(),password:$("signupPassword").value,
 options:{data:{full_name:$("signupName").value.trim(),referral_code:ref},emailRedirectTo:location.origin+location.pathname}});
 if(error){msg("signupMsg",error.message,true);return;}
 msg("signupMsg",data.session?"Account created. You are signed in.":"Account created. Check your email to confirm your address.");
});
$("loginForm").addEventListener("submit",async e=>{e.preventDefault();msg("loginMsg","Signing in…");const {error}=await sb.auth.signInWithPassword({email:$("email").value,password:$("password").value});if(error)msg("loginMsg",error.message,true);});
$("logout").onclick=()=>sb.auth.signOut();
$("createForm").addEventListener("submit",async e=>{
 e.preventDefault();msg("createMsg","Creating recruiter…");const {data:{session}}=await sb.auth.getSession();
 const res=await fetch(url+"/functions/v1/create-recruiter",{method:"POST",headers:{Authorization:"Bearer "+session.access_token,apikey:key,"Content-Type":"application/json"},body:JSON.stringify({name:$("newName").value,email:$("newEmail").value,password:$("newPassword").value,commission_type:$("commissionType").value,commission_value:Number($("commissionValue").value||0)})});
 const out=await res.json().catch(()=>({error:"Unexpected response"}));if(!res.ok){msg("createMsg",out.error||"Could not create recruiter.",true);return;}
 msg("createMsg","Created. Referral code: "+out.referral_code+". Share the login details securely.");$("createForm").reset();$("commissionValue").value="0";await adminLoad();
});
$("recruiterRows").addEventListener("click",async e=>{let b=e.target.closest(".toggle");if(!b)return;const {error}=await sb.from("profiles").update({is_active:b.dataset.active!=="true"}).eq("id",b.dataset.id);if(error)alert(error.message);else adminLoad();});
$("saleForm").addEventListener("submit",async e=>{e.preventDefault();let c=customers.find(x=>x.id===$("saleCustomer").value);if(!c){msg("saleMsg","Choose a referred customer.",true);return;}
 const {error}=await sb.from("purchases").insert({customer_id:c.id,recruiter_id:c.referred_by,product_name:$("product").value,amount_zar:Number($("amount").value),payment_reference:$("reference").value||null});
 if(error)msg("saleMsg",error.message,true);else{msg("saleMsg","Confirmed sale recorded.");$("saleForm").reset();await adminLoad();}
});
$("copy").onclick=async()=>{await navigator.clipboard.writeText($("myLink").value);$("copy").textContent="Copied";setTimeout(()=>$("copy").textContent="Copy link",1500);};
$("csv").onclick=()=>{let rows=[["Customer","Email","Recruiter UUID","Joined"],...customers.map(c=>[c.full_name,c.email,c.referred_by,day(c.created_at)])];let csv=rows.map(r=>r.map(v=>'"'+String(v||"").replace(/"/g,'""')+'"').join(",")).join("\n");let a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"}));a.download="four-referrals.csv";a.click();URL.revokeObjectURL(a.href);};
start();
