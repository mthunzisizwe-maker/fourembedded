import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const out=(v:unknown,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{...cors,"Content-Type":"application/json"}});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return out({error:"Method not allowed"},405);
 const url=Deno.env.get("SUPABASE_URL")!,secret=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,h=req.headers.get("Authorization")||"";
 if(!h.startsWith("Bearer "))return out({error:"Sign in required"},401);
 const admin=createClient(url,secret),{data:{user},error}=await admin.auth.getUser(h.slice(7));
 if(error||!user)return out({error:"Invalid session"},401);
 const {data:caller}=await admin.from("profiles").select("role").eq("id",user.id).single();
 if(caller?.role!=="admin")return out({error:"Administrator access required"},403);
 const b=await req.json().catch(()=>null),name=String(b?.name||"").trim(),email=String(b?.email||"").trim().toLowerCase(),password=String(b?.password||"");
 const type=["none","fixed","percent"].includes(b?.commission_type)?b.commission_type:"none",value=Number(b?.commission_value||0);
 if(!name||!email||password.length<10||!Number.isFinite(value)||value<0||(type==="percent"&&value>100))return out({error:"Check name, email, password (10+ characters) and commission value."},400);
 const {data:created,error:ce}=await admin.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{full_name:name}});
 if(ce||!created.user)return out({error:ce?.message||"Could not create account"},400);
 const code="FOUR"+crypto.randomUUID().replaceAll("-","").slice(0,8).toUpperCase();
 const {error:pe}=await admin.from("profiles").upsert({id:created.user.id,full_name:name,email,role:"recruiter",referral_code:code,commission_type:type,commission_value:value,is_active:true});
 if(pe){await admin.auth.admin.deleteUser(created.user.id);return out({error:pe.message},500);}
 return out({ok:true,referral_code:code});
});
