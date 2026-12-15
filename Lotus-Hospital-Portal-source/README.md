# Lotus Hospital Portal

A responsive healthcare portal MVP for patients, doctors, and hospital administrators. It supports role-based sign-in, appointments, medical records, prescriptions, messaging, vitals, payments, and access management.

## Product capabilities

### Patient portal

- Sign in with a personal email or 10-digit registered mobile number
- Book virtual or in-person appointments
- View, cancel, and reschedule appointments
- Receive earlier-slot notifications and complete pre-visit check-in
- View personal notes, prescriptions, lab reports, and imaging
- Track vitals, message the care team, and preview UPI payment

### Doctor portal

- Sign in with a hospital email or registered mobile number
- Manage availability and appointments
- Review assigned patients and switch between authorized charts
- Add clinical records, notes, and prescriptions
- Review clinical inbox items and respond to messages

### Admin portal

- Sign in with a hospital email or registered mobile number
- Onboard users and review access requests
- Monitor hospital operations and customize the hospital logo
- No access to patient medical records

## Supabase test accounts

Authentication is handled by Supabase. Create patient, doctor, and admin test users in the Supabase Auth dashboard, then follow [`supabase/README.md`](supabase/README.md) to create the profiles, roles, schema, RLS policies, and synthetic seed data. Test passwords are set in Supabase Auth and must not be stored in this repository.

## Technology

- React 19 and TypeScript
- Vinext, Vite, and Tailwind CSS
- Supabase Auth and Postgres with Row Level Security
- Cloudflare Workers-compatible output
- Optional Cloudflare D1 and R2 support for production persistence

## Local development

Node.js 22.13 or newer is required.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. Create a production build with `npm run build`.
Configure the Supabase URL and publishable key in the ignored `.env.local` file before using Supabase features. See [`supabase/README.md`](supabase/README.md) for dashboard setup and SQL execution steps.

## Android APK

The Android app is a Capacitor WebView shell around the deployed portal. It keeps the existing web UI, Cloudflare app runtime, Supabase Auth, and database flow; it does not duplicate the backend or bundle a second frontend. The phone needs an internet connection and a publicly reachable HTTPS deployment URL. The current localhost URL and protected preview URLs cannot be used by a phone.

1. Install Android Studio with its Android SDK and install a supported JDK (JDK 21 for Capacitor 9). Configure `ANDROID_HOME` and accept the Android SDK licenses.
2. Install project dependencies, then generate the Android project once:

	```bash
	npm install
	npx cap add android
	```

3. Build a debug APK using your deployed HTTPS app URL:

	```bash
	CAPACITOR_SERVER_URL=https://your-deployed-portal.example.com npm run android:build
	```

4. Install `android/app/build/outputs/apk/debug/app-debug.apk` on a connected Android phone with Android Studio or `adb install`.

The APK wrapper is configured in `capacitor.config.ts`. Do not put Supabase secret/service-role keys in the APK; only the existing publishable key belongs in the web client. Do not distribute a debug APK as a production release.

## Push to GitHub

Create an empty GitHub repository, then run these commands from this project directory:

```bash
git init
git add .
git commit -m "Initial Lotus Hospital portal"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPOSITORY.git
git push -u origin main
```

Replace `YOUR_USERNAME` and `YOUR_REPOSITORY` with your GitHub values.

## Production requirements

This is a complete interactive MVP, not a production electronic medical record system. Before handling real patient data, add:

- Server-side identity, sessions, password hashing, OTP delivery, recovery, and MFA
- Server-enforced role and patient-assignment authorization
- Persistent relational storage and encrypted medical-document storage
- Audit trails, consent, retention policies, backups, and monitoring
- Calendar, video, notification, and UPI payment providers
- Applicable healthcare privacy, security, and regulatory controls

Never commit production secrets. Use the hosting provider's secret-management system.
