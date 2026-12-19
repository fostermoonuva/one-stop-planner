import type { VercelRequest, VercelResponse } from '@vercel/node';
import webpush from 'web-push';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabaseKey = serviceRoleKey || process.env.VITE_SUPABASE_ANON_KEY || '';
const usingServiceRole = Boolean(serviceRoleKey);

const supabase = createClient(supabaseUrl, supabaseKey);

const vapidPublicKey = process.env.VITE_VAPID_PUBLIC_KEY!;
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY!;

if (vapidPublicKey && vapidPrivateKey) {
  webpush.setVapidDetails(
    'mailto:notifications@one-stop-planner.com',
    vapidPublicKey,
    vapidPrivateKey
  );
}

type EntityType = 'event' | 'task' | 'goal';

const DUE_WINDOW_MS = 5 * 60 * 1000; // 5 minutes
const CLOCK_SKEW_BUFFER_MS = 30 * 1000; // 30 seconds

interface PushSubscriptionRow {
  user_id?: string | null;
  endpoint: string;
  keys?: { p256dh: string; auth: string } | null;
  p256dh?: string | null;
  auth?: string | null;
  enabled?: boolean;
}

interface AlertCandidate {
  entityType: EntityType;
  table: 'events' | 'tasks' | 'goals';
  id: string;
  userId?: string | null;
  title: string;
  alertTimestampIso: string;
  alertTimestampMs: number;
  startTime?: string | null;
  alertOption?: string | null;
}

function leadTextFromOption(option?: string | null): string | null {
  if (!option) return null;
  const norm = option.toLowerCase().trim();
  if (norm === 'at_time' || norm === 'at_due' || norm === '0') return 'now';
  if (norm === '5min' || norm === '5_min_before') return 'in 5 minutes';
  if (norm === '15min' || norm === '15_min_before') return 'in 15 minutes';
  if (norm === '30min' || norm === '30_min_before') return 'in 30 minutes';
  if (norm === '1hour' || norm === '1_hour_before' || norm === '60min') return 'in 1 hour';
  if (norm === '1day' || norm === '1_day_before') return 'tomorrow';
  if (norm === '9am_due_date') return 'today';
  return null;
}

function buildPayload(candidate: AlertCandidate): string {
  const { entityType, title, startTime, alertOption } = candidate;
  const lead = leadTextFromOption(alertOption);

  if (entityType === 'event') {
    let body = 'Event starting soon';
    if (lead === 'now') body = 'Event starting now';
    else if (lead) body = `Event ${lead}`;
    else if (startTime) body = `Starts at ${startTime}`;

    return JSON.stringify({
      title: title || 'Event Reminder',
      body,
      icon: '/vite.svg',
      badge: '/vite.svg',
      tag: `event-${candidate.id}-${candidate.alertTimestampIso}`,
      url: '/',
    });
  }

  if (entityType === 'task') {
    let body = 'Task due soon';
    if (lead === 'now') body = 'Task due now';
    else if (lead) body = `Task due ${lead}`;
    else if (startTime) body = `Due at ${startTime}`;

    return JSON.stringify({
      title: title || 'Task Reminder',
      body,
      icon: '/vite.svg',
      badge: '/vite.svg',
      tag: `task-${candidate.id}-${candidate.alertTimestampIso}`,
      url: '/',
    });
  }

  return JSON.stringify({
    title: title || 'Goal Check-In',
    body: 'Time to check in on your goal',
    icon: '/vite.svg',
    badge: '/vite.svg',
    tag: `goal-${candidate.id}-${candidate.alertTimestampIso}`,
    url: '/',
  });
}

async function fetchDueAlerts(
  table: 'events' | 'tasks' | 'goals',
  entityType: EntityType,
  windowStartIso: string,
  windowEndIso: string,
  warnings: string[]
): Promise<AlertCandidate[]> {
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .not('alert_timestamp', 'is', null)
    .gte('alert_timestamp', windowStartIso)
    .lte('alert_timestamp', windowEndIso);

  if (error) {
    warnings.push(`Query warning on ${table}: ${error.message}`);
    return [];
  }

  if (!data || data.length === 0) return [];

  const candidates: AlertCandidate[] = [];
  for (const row of data as Record<string, any>[]) {
    if (row.alert_sent === true) continue;
    const alertTs = row.alert_timestamp ? String(row.alert_timestamp) : null;
    if (!alertTs) continue;
    const alertTimestampMs = Date.parse(alertTs);
    if (!Number.isFinite(alertTimestampMs)) continue;

    const rawAlertOption =
      row.alert_option ??
      (Array.isArray(row.notification_times) ? row.notification_times[0] : null) ??
      null;

    candidates.push({
      entityType,
      table,
      id: String(row.id),
      userId: row.user_id ?? null,
      title: String(row.title ?? row.name ?? '').trim(),
      alertTimestampIso: new Date(alertTimestampMs).toISOString(),
      alertTimestampMs,
      startTime: row.start_time ?? row.due_time ?? null,
      alertOption: rawAlertOption ? String(rawAlertOption) : null,
    });
  }

  return candidates;
}

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const windowStartIso = new Date(nowMs - DUE_WINDOW_MS).toISOString();
  const windowEndIso = new Date(nowMs + CLOCK_SKEW_BUFFER_MS).toISOString();
  const warnings: string[] = [];

  if (!usingServiceRole) {
    warnings.push(
      'SUPABASE_SERVICE_ROLE_KEY is not set; falling back to VITE_SUPABASE_ANON_KEY. RLS policies may block reading scheduled alerts or writing sent_notifications.'
    );
  }

  try {
    // 1. Gather strictly due alerts purely from UTC alert_timestamp
    //    (now - 5m <= alert_timestamp <= now + 30s)
    const [eventAlerts, taskAlerts, goalAlerts] = await Promise.all([
      fetchDueAlerts('events', 'event', windowStartIso, windowEndIso, warnings),
      fetchDueAlerts('tasks', 'task', windowStartIso, windowEndIso, warnings),
      fetchDueAlerts('goals', 'goal', windowStartIso, windowEndIso, warnings),
    ]);

    const activeCandidates = [...eventAlerts, ...taskAlerts, ...goalAlerts];

    let skippedAlreadySent = 0;
    let sentCount = 0;
    let claimedCount = 0;

    if (activeCandidates.length === 0) {
      return res.status(200).json({
        success: true,
        sent: 0,
        claimed: 0,
        skippedAlreadySent,
        warnings: warnings.length > 0 ? warnings : undefined,
        timestamp: nowIso,
      });
    }

    // 2. Fetch active push subscriptions
    const { data: subscriptions, error: subError } = await supabase
      .from('user_push_subscriptions')
      .select('*')
      .eq('enabled', true);

    if (subError) {
      throw new Error('Database error fetching subscriptions: ' + subError.message);
    }

    const activeSubs = (subscriptions || []) as PushSubscriptionRow[];
    if (activeSubs.length === 0) {
      return res.status(200).json({
        success: true,
        sent: 0,
        claimed: 0,
        skippedAlreadySent,
        message: 'No active subscriptions found',
        warnings: warnings.length > 0 ? warnings : undefined,
        timestamp: nowIso,
      });
    }

    // 3. Atomic claim-before-send via public.sent_notifications
    for (const candidate of activeCandidates) {
      const { error: claimError } = await supabase
        .from('sent_notifications')
        .insert({
          entity_type: candidate.entityType,
          entity_id: candidate.id,
          alert_key: candidate.alertTimestampIso,
        });

      if (claimError) {
        if (claimError.code === '23505') {
          skippedAlreadySent++;
          continue;
        }
        console.error(
          `Failed to claim notification for ${candidate.entityType}:${candidate.id}:`,
          claimError
        );
        warnings.push(
          `Claim error for ${candidate.entityType}:${candidate.id}: ${claimError.message}`
        );
        continue;
      }

      claimedCount++;

      const targetSubs = candidate.userId
        ? activeSubs.filter(s => !s.user_id || s.user_id === candidate.userId)
        : activeSubs;

      const payload = buildPayload(candidate);

      for (const sub of targetSubs) {
        const pushConfig = {
          endpoint: sub.endpoint,
          keys: sub.keys || { p256dh: sub.p256dh || '', auth: sub.auth || '' },
        };

        try {
          await webpush.sendNotification(pushConfig, payload);
          sentCount++;
        } catch (err: any) {
          console.error(`Failed to send to ${sub.endpoint}:`, err);
          if (err.statusCode === 410 || err.statusCode === 404) {
            await supabase
              .from('user_push_subscriptions')
              .delete()
              .eq('endpoint', sub.endpoint);
          }
        }
      }

      // 4. Mark alert_sent = true on source row
      const { error: updateError } = await supabase
        .from(candidate.table)
        .update({ alert_sent: true })
        .eq('id', candidate.id);

      if (updateError) {
        console.error(
          `Failed to mark alert_sent on ${candidate.table}:${candidate.id}:`,
          updateError
        );
        warnings.push(
          `Failed to update alert_sent on ${candidate.table}:${candidate.id}: ${updateError.message}`
        );
      }
    }

    return res.status(200).json({
      success: true,
      sent: sentCount,
      claimed: claimedCount,
      skippedAlreadySent,
      warnings: warnings.length > 0 ? warnings : undefined,
      timestamp: nowIso,
    });
  } catch (error: any) {
    console.error('Scheduled Dispatch Error:', error);
    return res.status(500).json({
      success: false,
      error: error.message,
      warnings: warnings.length > 0 ? warnings : undefined,
    });
  }
}
