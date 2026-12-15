FOUR — EMBEDDED Referral Portal V2

CONTENTS
- index.html: full referral portal UI
- style.css: responsive charcoal/gold styling
- app.js: login, customer dashboard, recruiter dashboard, referral link,
  invitation sharing, 40% commission display, admin management and sales ledger
- FOUR_40_PERCENT_COMMISSION_MIGRATION.sql: sets all existing recruiters
  to 40% and updates the commission calculation trigger

INSTALL
1. Back up your current referral portal folder.
2. Replace its index.html, style.css and app.js with the files in this package.
3. Keep your existing ../config.js in place. Do not paste service-role keys into it.
4. In the Supabase project used by the site, run
   FOUR_40_PERCENT_COMMISSION_MIGRATION.sql in SQL Editor.
5. Deploy the updated referral folder and test with one admin, one recruiter,
   and one customer test account.

IMPORTANT
- Recruiters earn 40% of confirmed sales recorded against customers attributed
  to them. The portal does not itself collect payments or verify payments.
- Admin must independently confirm payment before recording a sale.
- Existing recruiter profiles are updated to 40% by the migration.
- New recruiters created by the existing create-recruiter Edge Function are
  requested with commission_type='percent' and commission_value=40.
  Ensure that function accepts these fields and inserts them into profiles.
- Promotion of a customer to recruiter uses the existing admin profile UPDATE
  RLS policy. The admin account must already have role='admin'.
- The page shows a customer dashboard after login instead of a blank page.
- Test in a staging copy first. The migration recalculates existing purchases
  for recruiters to 40%, so back up commission data before running if historical
  commissions must remain unchanged.
