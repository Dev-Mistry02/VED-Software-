# WhatsApp appointment reminders with n8n

This workflow fetches due appointment reminders from the clinic backend every 15 minutes and sends them through the existing WhatsApp Cloud API integration.

## Prerequisites

- Clinic backend running and reachable by n8n
- WhatsApp Business account connected in the clinic app
- Approved utility templates configured in **Settings**
- A long random value set as `N8N_WEBHOOK_SECRET` in the backend
- MongoDB and the backend restored with real environment values

Rotate both MongoDB and N8N secrets if `.env` values were previously shared or committed. Never place the secret in a public node or in a workflow screenshot.

## Required backend environment variables

```env
WHATSAPP_APP_ID=
WHATSAPP_APP_SECRET=
WHATSAPP_OAUTH_REDIRECT_URI=https://your-api.example.com/api/whatsapp/oauth/callback
WHATSAPP_WEBHOOK_VERIFY_TOKEN=
WHATSAPP_ENCRYPTION_KEY=
WHATSAPP_GRAPH_API_VERSION=v22.0
N8N_WEBHOOK_SECRET=replace-with-a-long-random-secret
```

For local testing, use an HTTPS-capable tunnel or n8n cloud as a public callback route. WhatsApp OAuth production callbacks must use HTTPS.

## Import the workflow

1. Open n8n.
2. Choose **Workflows > Import from File**.
3. Import `n8n/whatsapp-reminder-workflow.json`.
4. Set `N8N_WEBHOOK_SECRET` as an n8n environment variable to the exact backend `N8N_WEBHOOK_SECRET` value.
5. Configure **N8N_APPOINTMENT_WEBHOOK_URL** in the backend environment with the production appointment webhook URL, for example `https://primary-production-6ceded47.up.railway.app/webhook/appointment-form-submitted`.
6. Activate the workflow after confirming the greeting and reminder nodes.

The workflow runs every 15 minutes. The backend sends the due 24-hour and 2-hour reminders only when:

- The patient opted in to WhatsApp and transactional notifications
- The appointment is scheduled or confirmed
- The appointment is in the correct reminder window
- The matching reminder has not already been sent
- Automations are not paused

## Test safely

1. Start n8n using **Listen for test event** or manual execution.
2. Create a future appointment with WhatsApp consent enabled.
3. Set an appointment approximately 24 hours or 2 hours away.
4. Configure the matching approved template in clinic settings.
5. Execute the workflow manually.
6. Check **WhatsApp > Appointment Reminders** for status and errors.

## Live Meta delivery statuses

Configure the Meta webhook in the WhatsApp app setup:

- Callback URL: `https://ved-software-backend.onrender.com/api/whatsapp/webhook`
- Verify token: the value of `WHATSAPP_WEBHOOK_VERIFY_TOKEN`
- Subscribe to `messages`

Meta updates message and reminder status records automatically using `WHATSAPP_APP_SECRET` signature verification.
