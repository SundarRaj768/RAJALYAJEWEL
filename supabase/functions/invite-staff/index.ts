// Supabase Edge Function: an owner invites a staff member.
// Public sign-up stays disabled; this is the only way to create admin users.
// Deploy: supabase functions deploy invite-staff
// Uses SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY, which Supabase provides to functions.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ROLES = ['owner', 'product_manager', 'inventory_manager', 'viewer'];
const cors = {
  'Access-Control-Allow-Origin': Deno.env.get('ALLOWED_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(405, { error: 'Method not allowed' });

  const url = Deno.env.get('SUPABASE_URL')!;
  // 1. who is calling? (their own JWT, so RLS and has_role apply)
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: role, error: roleError } = await caller.rpc('current_app_role');
  if (roleError || role !== 'owner') return reply(403, { error: 'Only an owner can invite staff' });

  // 2. validate input
  let body: { email?: string; full_name?: string; role?: string };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: 'Invalid request' });
  }
  const email = String(body.email ?? '').trim().toLowerCase();
  const fullName = String(body.full_name ?? '').trim().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400, { error: 'Enter a valid email' });
  if (!ROLES.includes(String(body.role))) return reply(400, { error: 'Choose a role' });

  // 3. create the user with the service role (never exposed to the browser)
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: invited, error } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName } });
  if (error || !invited.user) return reply(400, { error: error?.message ?? 'Could not invite this person' });
  await admin.from('profiles').upsert({ id: invited.user.id, email, full_name: fullName, kind: 'staff' });
  const { error: roleInsert } = await admin.from('user_roles').upsert({ user_id: invited.user.id, role: body.role });
  if (roleInsert) return reply(500, { error: 'User invited but the role could not be saved' });
  // the service role bypasses the audit triggers' actor, so record who did it
  await admin.rpc('write_audit_as', { p_actor: (await caller.auth.getUser()).data.user?.id, p_action: 'user.invite', p_entity: 'profiles', p_entity_id: invited.user.id, p_new: { email, role: body.role } });
  return reply(200, { ok: true });
});
