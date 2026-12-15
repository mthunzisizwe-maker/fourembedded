# FOUR — EMBEDDED Referral Portal

A GitHub-ready referral portal using Supabase Auth, Postgres and Row Level Security.

## Setup
1. Create a Supabase project at https://supabase.com.
2. Put the project URL and publishable/anon key in `config.js`. Never put the service-role key in browser code or GitHub.
3. Run `supabase/schema.sql` in Supabase SQL Editor.
4. Create your own user in Supabase Authentication → Users. Copy its UUID and run:
   `update public.profiles set role='admin' where id='YOUR-UUID';`
5. Deploy the Edge Function:
   ```
   supabase link --project-ref YOUR_PROJECT_REF
   supabase secrets set SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
   supabase functions deploy create-recruiter
   ```
6. Upload this folder to a GitHub repository and enable GitHub Pages (Settings → Pages). Portal: `/referrals/`.
7. Add referral capture script to the main marketing website before `</body>`:
   ```html
   <script>
   (()=>{const r=new URLSearchParams(location.search).get('ref');
   if(r&&/^[A-Za-z0-9_-]{3,40}$/.test(r))localStorage.setItem('four_referral_code',r)})();
   </script>
   ```

## Features
- Admin and recruiter login.
- Admin creates recruiters and assigns no/fixed/percentage commission.
- Recruiters get unique links and only see their own referred customers.
- Referral attribution is attached at customer sign-up.
- Admin records confirmed sales; commission is calculated automatically.
- Admin can suspend/activate recruiters and export customer CSV.

## Important
PayPal purchases are not automatically verified in this version. Admin must confirm payment and record the sale. For automatic payment confirmation, integrate a verified PayPal webhook before commissions are considered payable. Use HTTPS, configure Supabase Auth redirect URLs and SMTP, and test with separate accounts before launch.
