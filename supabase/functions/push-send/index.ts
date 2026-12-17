// Supabase Edge Function: sends queued push notifications with Firebase Cloud Messaging (HTTP v1, free).
// Woken by the database after an order update (no payload); anyone calling it only makes it send what is queued.
// Secret (set in the Supabase dashboard, never in the website): FIREBASE_SERVICE_ACCOUNT (the JSON key file).
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided to functions by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';

type Account = { project_id: string; client_email: string; private_key: string };
const b64url = (b: ArrayBuffer | Uint8Array | string) =>
  btoa(typeof b === 'string' ? b : String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');

async function accessToken(sa: Account): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), (c) => c.charCodeAt(0)), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${claim}`)));
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claim}.${sig}` }),
  });
  const j = await r.json();
  if (!j.access_token) throw new Error('Firebase sign-in failed');
  return j.access_token;
}

Deno.serve(async () => {
  const raw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT');
  if (!raw) return new Response(JSON.stringify({ sent: 0, note: 'not configured' }), { status: 200 });
  const sa = JSON.parse(raw) as Account;
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: rows } = await db.from('push_outbox').select('id, token, title, body, link, attempts').order('id').limit(200);
  if (!rows?.length) return new Response(JSON.stringify({ sent: 0 }));
  const token = await accessToken(sa);
  const site = Deno.env.get('SITE_URL') ?? '';
  let sent = 0;
  for (const m of rows) {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
      method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      // data-only: the website's service worker shows it (title, text, and where a tap opens)
      body: JSON.stringify({ message: { token: m.token, data: { title: m.title, body: m.body, link: site + m.link }, webpush: { headers: { Urgency: 'normal', TTL: '86400' } } } }),
    });
    if (res.ok) {
      sent++;
      await db.from('push_outbox').delete().eq('id', m.id);
    } else {
      const err = await res.json().catch(() => ({}));
      const gone = res.status === 404 || JSON.stringify(err).includes('UNREGISTERED');
      if (gone) await db.from('push_devices').delete().eq('token', m.token);
      if (gone || m.attempts >= 4) await db.from('push_outbox').delete().eq('id', m.id);
      else await db.from('push_outbox').update({ attempts: m.attempts + 1 }).eq('id', m.id);
    }
  }
  return new Response(JSON.stringify({ sent }));
});
