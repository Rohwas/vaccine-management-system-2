# Vaccine Management System — setup

## Current deployment

- Website: https://vaccine-management-system-2.vercel.app
- GitHub source: https://github.com/Rohwas/vaccine-management-system-2
- Supabase project: General administration

## One-time Supabase setup (required before the first login)

Open **Supabase Dashboard → Edge Functions → Secrets** for this project:

https://supabase.com/dashboard/project/ivbxspfsffwppjvffsqk/functions/secrets

Add these two production secrets:

1. `VMS_AUTH_PEPPER` — generate a long random secret (at least 32 random characters). Keep it private and do not rotate it after accounts are created, or existing PINs will stop working.
2. `VMS_BOOTSTRAP_SECRET` — generate a separate long random one-time setup secret. Keep it private. Do not put either value in GitHub, the website, or a chat message.

Supabase supplies the function's project URL and service-role key to the Edge Function. Never put a service-role key in the HTML or GitHub.

## Create the first administrator

1. Open the deployed website.
2. Choose **Admin**.
3. Select **First-time Admin Setup**.
4. Enter the exact `VMS_BOOTSTRAP_SECRET` you saved in Supabase.
5. Create a private four-digit PIN and confirm it.
6. Sign in as username **Rohan** with that PIN.

The first-admin setup can only succeed while the profiles table has no accounts. It cannot be used to create another administrator later.

## Create staff accounts

After signing in as Rohan:

1. Open **Settings**.
2. Enter a unique username, display name, staff name, assigned CVD and four-digit PIN.
3. Select **Create Staff Account**.
4. Give the username and PIN directly to that staff member.

Staff cannot register themselves. The administrator can reset staff PINs and activate/deactivate accounts from the same page. Staff accounts are restricted to their assigned CVD and their own submitted records.

## Important notes

- No real email address is requested from staff or the administrator. The app uses an internal, hidden Supabase Auth identity for each username.
- Five incorrect PIN attempts from the same detected IP and username trigger a 15-minute lockout.
- Staff sessions automatically log out after 30 minutes without activity.
- Records are stored in the shared Supabase database. If the administrator's browser contains older local-only records, the app asks whether to import them after the first admin login.
- A four-digit PIN is convenient but has limited strength. Keep the website private to your staff and use unique PINs.
