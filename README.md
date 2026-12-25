# Clinic Management System

Clinic management for patient records, appointments, consultations, prescriptions, billing, and WhatsApp reminders.

## Overview

The application contains clinic workflows only. Legacy gym membership, attendance, payment, automation, and registration modules have been removed.

## Dashboard Access

The clinic dashboard currently has no login or access control. Restrict it to a trusted private network; do not expose it publicly without adding authentication.

## Features

### 1. Dashboard
- Total patients
- Today's appointments
- Upcoming appointments
- Completed consultations
- Cancelled appointments
- Pending payments
- Doctor availability
- Today's appointment schedule
- Recent patient registrations
- Appointment statistics chart

Quick actions:
- Add Patient
- Book Appointment
- Add Doctor
- Create Invoice

### 2. Patient Management
- Add, edit, view, and archive patients
- Search patients by name, phone, or patient ID
- Display patient appointment history
- Display consultation and billing history
- Validate all required fields
- Avoid duplicate patient records

### 3. Doctor Management
- Add and edit doctors
- Manage doctor schedules
- View doctor-specific appointments
- Prevent double-booking of doctors

### 4. Appointment Management
- Calendar view
- Daily and weekly appointment views
- Appointment list view
- Live Socket.IO updates for new patient website requests
- Optional `beep_beep.mp3` alert, enabled in Workspace Settings
- Book, edit, reschedule, and cancel appointments
- Filter by doctor, date, and status
- Prevent overlapping appointments
- Show available appointment slots
- Display appointment status with clear badges

Statuses: Scheduled, Confirmed, Checked In, In Consultation, Completed, Cancelled, No Show

### 5. Medical Records
- Patient consultation history
- Doctor's notes
- Symptoms
- Diagnosis
- Treatment plan
- Follow-up date

### 6. Prescription Management
- Create and edit prescriptions
- Generate printable prescription documents
- Display prescription history

### 7. Billing and Payments
- Generate consultation invoices
- Add consultation fees and additional services
- Add discounts and taxes
- Record cash, UPI, card, and other payment methods
- Track paid, partially paid, and unpaid invoices
- Generate printable receipts
- View patient billing history

### 8. WhatsApp Appointment Reminder Automation
- WhatsApp opt-in consent for each patient
- WhatsApp number validation
- Reminder configuration from clinic settings
- Default reminder timing: 24 hours before appointment
- Optional additional reminder: 2 hours before appointment
- Send reminders only for eligible appointments
- Do not send reminders for cancelled or completed appointments
- Do not send duplicate reminders
- Save WhatsApp message ID and delivery status
- Track sent, delivered, read, and failed messages
- Retry temporary failures safely
- Allow staff to manually resend a failed reminder
- WhatsApp Reminder History page

Configuration requires environment variables:
- WhatsApp access token
- WhatsApp phone number ID
- WhatsApp business account ID
- Webhook verification token
- WhatsApp OAuth App ID and App Secret
- The exact OAuth callback URL

Meta Developer Dashboard setup:

1. Open **Meta Developer Dashboard -> My Apps -> App** and enable **WhatsApp**.
2. Set the app to **Live** for production use. In Development mode, add the clinic user as an Administrator, Developer, or Tester and accept the test invitation.
3. In **Facebook Login -> Settings -> Valid OAuth Redirect URIs**, add the exact `WHATSAPP_OAUTH_REDIRECT_URI` value.
4. Use the exact deployed callback URL, for example `https://ved-software-backend.onrender.com/api/whatsapp/oauth/callback`.
5. Add the `whatsapp_business_management` and `whatsapp_business_messaging` permissions under the app's WhatsApp setup and complete Meta App Review for production users.
6. Configure `WHATSAPP_APP_ID`, `WHATSAPP_APP_SECRET`, and `WHATSAPP_OAUTH_REDIRECT_URI` in the backend environment, then restart/redeploy the backend.

## Architecture

- **Frontend**: React with Vite, using the existing owner layout with sidebar navigation
- **Backend**: Node.js with Express, MongoDB database
- **Database**: MongoDB with clinic, invoice, and WhatsApp models
- **Access control**: No authentication is configured

## Installation

1. Set up the environment variables listed below in `.env`
2. Run `npm install` in both backend and frontend directories
3. Start the development servers:
   - Backend: `npm run dev` in the backend directory
   - Frontend: `npm run dev` in the frontend directory
4. Open `http://localhost:5173`. On the first run, enter the clinic details shown on the dashboard to create the clinic branch; the dashboard loads after setup.

## Render Deployment

Configure the backend service on Render with:

```env
NODE_ENV=production
MONGODB_URI=<your MongoDB connection string>
FRONTEND_ORIGIN=<your deployed frontend origin>
```

Set `FRONTEND_ORIGIN` to the exact frontend URL, for example `https://your-app.vercel.app`, without a trailing slash.
For both local development and a deployed frontend, separate origins with commas:

```env
FRONTEND_ORIGIN=http://localhost:5173,https://ved-software-frontend.onrender.com
```

Configure the frontend deployment with:

```env
VITE_API_URL=https://ved-software-backend.onrender.com
```

Vite environment variables are included at build time, so rebuild the frontend after changing `VITE_API_URL`.

Clinic setup is available only until an active branch exists. If the database contains multiple clinic workspaces but no active branch, have an administrator configure the branch rather than creating another workspace.

To remove retired gym/auth data from an existing database, back it up and stop the backend first. From the backend directory, run `npm run db:drop-retired-feature-data -- --confirm`. This drops only retired feature collections, including `users`, and removes old gym-only fields from tenant documents. Clinic, invoice, and WhatsApp data are preserved.

## Environment Variables

Required variables (in `.env`):

```
# Database
MONGODB_URI=

# Frontend origin (for CORS)
FRONTEND_ORIGIN=http://localhost:5173

# WhatsApp Business
WHATSAPP_ENCRYPTION_KEY=
WHATSAPP_GRAPH_API_VERSION=v22.0
WHATSAPP_WEBHOOK_VERIFY_TOKEN=
WHATSAPP_APP_SECRET=
WHATSAPP_APP_ID=
WHATSAPP_OAUTH_REDIRECT_URI=
WHATSAPP_BUSINESS_ACCOUNT_ID=
WHATSAPP_PHONE_NUMBER_ID=

# Clinic settings
CLINIC_NAME="Clinic Management System"
CLINIC_ADDRESS=
CLINIC_PHONE=
CLINIC_EMAIL=

# Reminder settings
REMINDER_DEFAULT_HOURS=24
REMINDER_ADDITIONAL_HOURS=2

```

## Project Structure

```
D:/My Projects/VED/
├── backend/           # Node.js/Express API
│   ├── src/
│   │   ├── app.js           # Express app and protected API routes
│   │   ├── config/env.js    # Environment configuration
│   │   ├── modules/tenants/ # Clinic module routes/controllers
│   │   │   ├── dashboard.service.js    # Dashboard data logic
│   │   │   ├── dashboard.routes.js     # API routes
│   │   │   ├── patients.controller.js  # Patient CRUD
│   │   │   ├── doctors.controller.js   # Doctor CRUD
│   │   │   ├── appointments.controller.js  # Appointment CRUD
│   │   │   ├── clinicBilling.controller.js   # Invoice/payment workflows
│   │   │   ├── whatsapp.controller.js      # WhatsApp webhooks
│   │   │   └── whatsapp.reminder.controller.js  # Reminder logic
│   │   ├── models/          # MongoDB models
│   │   │   ├── Patient.js         # Patient model
│   │   │   ├── Doctor.js          # Doctor model
│   │   │   ├── Appointment.js     # Appointment model
│   │   │   ├── Consultation.js    # Consultation model
│   │   │   ├── Prescription.js    # Prescription model
│   │   │   ├── Invoice.js         # Invoice model
│   │   │   └── WhatsAppReminderLog.js  # WhatsApp reminder logs
│   │   └── middleware/          # Request validation and clinic context
│   └── package.json
├── frontend/          # React + Vite
│   ├── src/
│   │   ├── App.jsx              # Root component
│   │   ├── routes/AppRouter.jsx   # Clinic routes
│   │   ├── layouts/OwnerLayout.jsx  # Clinic sidebar branding
│   │   ├── pages/owner/Dashboard.jsx   # Dashboard with KPIs
│   │   ├── pages/owner/Doctors.jsx   # Doctor management
│   │   ├── pages/owner/Patients.jsx   # Patient management
│   │   ├── services/            # API services
│   │   └── components/          # Reusable components
│   └── package.json
└── backend/scripts/   # Guarded retired-data cleanup
```