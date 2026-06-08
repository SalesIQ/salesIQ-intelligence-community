# Google Gmail / Workspace (email + contacts sync)

Optional. Provides Gmail send/receive and Google Contacts sync.

## Setup

1. Go to <https://console.cloud.google.com> → create a project.
2. **APIs & Services → Enable APIs** → enable:
   - Gmail API
   - People API
   - Pub/Sub API (only if using inbound notifications, which is the recommended path)
3. **OAuth consent screen** → External (or Internal if a Workspace tenant). Add scopes:
   - `https://www.googleapis.com/auth/gmail.modify`
   - `https://www.googleapis.com/auth/gmail.send`
   - `https://www.googleapis.com/auth/contacts.readonly`
4. **Credentials → Create credentials → OAuth client ID**:
   - Application type: Web application
   - Authorized redirect URI: `http://localhost:3000/api/auth/google/callback` (+ your prod URL)
5. Copy Client ID and Client Secret.

For inbound email notifications (Pub/Sub):

6. **Pub/Sub → Create topic** named `gmail-notifications`.
7. Grant `gmail-api-push@system.gserviceaccount.com` the **Pub/Sub Publisher** role on the topic.
8. **Create subscription** of type **Push** with the endpoint `https://your-app.com/api/webhooks/google`.

Set in `.env.local`:

```env
GOOGLE_CLIENT_ID="<client-id>"
GOOGLE_CLIENT_SECRET="<client-secret>"
GOOGLE_REDIRECT_URI="http://localhost:3000/api/auth/google/callback"
GOOGLE_PUBSUB_TOPIC="projects/YOUR_PROJECT/topics/gmail-notifications"
```

## What gets synced

- **Email**: sent cadence emails go through Gmail API. Inbound replies arrive via Pub/Sub push.
- **Contacts**: synced into the SalesIQ `Contact` table.

## Code references

- `src/lib/google-gmail.ts` — Gmail client wrapper
- `src/app/api/auth/google/route.ts` + `callback/route.ts` — OAuth flow
- `src/lib/contact-sync/google-contacts.ts` — contact sync
- `src/app/api/webhooks/google/route.ts` — Pub/Sub push receiver

## Common issues

**OAuth consent screen shows "unverified app" warning**
Expected for an unverified app. Click **Advanced → Go to SalesIQ (unsafe)** to proceed. For production self-hosting, you'll want to verify the app with Google.

**Pub/Sub messages arrive but aren't processed**
The push subscription endpoint must be HTTPS. Localhost won't work; use ngrok or test in production.

**Send fails with `insufficient authentication scopes`**
The user signed in before you added the `gmail.send` scope. Have them sign out and reconnect.

## Related docs

- [Microsoft integration](microsoft.md)
- [Architecture overview](../../ARCHITECTURE.md)
