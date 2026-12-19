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
const PAST_CUTOFF_MS = 2 * 60 * 1000; // 2 minutes past event start / task due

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
  targetTimeMs: number | null;
}

function parseDateTimeMs(dateStr?: string | null, timeStr?: string | null): number | null {
  if (!dateStr) return null;
  const trimmedDate = String(dateStr).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) return null;
  const timePart = timeStr && /^\d{1,2}:\d{2}/.test(String(timeStr))
    ? String(timeStr).slice(0, 5)
    : '09:00';
  const parsed = Date.parse(`${trimmedDate}T${timePart}:00`);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatLeadTime(minutesUntilStart: number): string {
  if (minutesUntilStart <= 0) return 'now';
  if (minutesUntilStart === 1) return 'in 1 minute';
  if (minutesUntilStart < 60) return `in ${minutesUntilStart} minutes`;
  if (minutesUntilStart === 60) return 'in 1 hour';
  if (minutesUntilStart < 1440) {
    const hours = Math.round(minutesUntilStart / 60);
    return hours === 1 ? 'in 1 hour' : `in ${hours} hours`;
  }
  const days = Math.round(minutesUntilStart / 1440);
  return days === 1 ? 'in 1 day' : `in ${days} days`;
}

function buildPayload(candidate: AlertCandidate, nowMs: number): string {
  const { entityType, title, alertTimestampMs, targetTimeMs } = candidate;
  const rawMinutes =
    targetTimeMs !== null
      ? Math.round((targetTimeMs - alertTimestampMs) / 60000)
      : 0;
  const minutesFromNow =
    targetTimeMs !== null ? Math.round((targetTimeMs - nowMs) / 60000) : rawMinutes;
  const minutesUntilStart = Math.max(0, rawMinutes > 0 ? rawMinutes : minutesFromNow);
  const leadTimeText = formatLeadTime(minutesUntilStart);

  if (entityType === 'event') {
    return JSON.stringify({
      title: title || 'Event Reminder',
      body:
        minutesUntilStart <= 0
          ? 'Event starting now'
          : `Event ${leadTimeText}`,
      icon: '/vite.svg',
      badge: '/vite.svg',
      tag: `event-${candidate.id}-${candidate.alertTimestampIso}`,
      url: '/',
    });
  }

  if (entityType === 'task') {
    return JSON.stringify({
      title: title || 'Task Reminder',
      body:
        minutesUntilStart <= 0
          ? 'Task due now'
          : `Task due ${leadTimeText}`,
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
  nowIso: string,
  warnings: string[]
): Promise<AlertCandidate[]> {
  const { data, error } = await supabase
    .from(table)
    .select('*')
    .not('alert_timestamp', 'is', null)
    .gte('alert_timestamp', windowStartIso)
    .lte('alert_timestamp', nowIso);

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

    let targetTimeMs: number | null = null;
    if (entityType === 'event') {
      targetTimeMs = parseDateTimeMs(
        row.start_date ?? row.startDate ?? row.date,
        row.start_time ?? row.startTime
      );
    } else if (entityType === 'task') {
      targetTimeMs = parseDateTimeMs(
        row.due_date ?? row.dueDate ?? row.date,
        row.due_time ?? row.dueTime
      );
    }

    candidates.push({
      entityType,
      table,
      id: String(row.id),
      userId: row.user_id ?? null,
      title: String(row.title ?? row.name ?? '').trim(),
      alertTimestampIso: new Date(alertTimestampMs).toISOString(),
      alertTimestampMs,
      targetTimeMs,
    });
  }

  return candidates;
}

export default async function handler(_req: VercelRequest, res: VercelResponse) {
  const now = new Date();
  const nowMs = now.getTime();
  const nowIso = now.toISOString();
  const windowStartIso = new Date(nowMs - DUE_WINDOW_MS).toISOString();
  const warnings: string[] = [];

  if (!usingServiceRole) {
    warnings.push(
      'SUPABASE_SERVICE_ROLE_KEY is not set; falling back to VITE_SUPABASE_ANON_KEY. RLS policies may block reading scheduled alerts or writing sent_notifications.'
    );
  }

  try {
    // 1. Gather strictly due alerts (now - 5m <= alert_timestamp <= now)
    const [eventAlerts, taskAlerts, goalAlerts] = await Promise.all([
      fetchDueAlerts('events', 'event', windowStartIso, nowIso, warnings),
      fetchDueAlerts('tasks', 'task', windowStartIso, nowIso, warnings),
      fetchDueAlerts('goals', 'goal', windowStartIso, nowIso, warnings),
    ]);

    const allCandidates = [...eventAlerts, ...taskAlerts, ...goalAlerts];

    let skippedPast = 0;
    let skippedAlreadySent = 0;
    let sentCount = 0;
    let claimedCount = 0;

    // 2. Filter out past events/tasks (> 2 minutes past start/due time)
    const activeCandidates: AlertCandidate[] = [];
    for (const candidate of allCandidates) {
      if (
        (candidate.entityType === 'event' || candidate.entityType === 'task') &&
        candidate.targetTimeMs !== null &&
        nowMs > candidate.targetTimeMs + PAST_CUTOFF_MS
      ) {
        skippedPast++;
        continue;
      }
      activeCandidates.push(candidate);
    }

    if (activeCandidates.length === 0) {
      return res.status(200).json({
        success: true,
        sent: 0,
        claimed: 0,
        skippedAlreadySent,
        skippedPast,
        warnings: warnings.length > 0 ? warnings : undefined,
        timestamp: nowIso,
      });
    }

    // 3. Fetch active push subscriptions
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
        skippedPast,
        message: 'No active subscriptions found',
        warnings: warnings.length > 0 ? warnings : undefined,
        timestamp: nowIso,
      });
    }

    // 4. Atomic claim-before-send via public.sent_notifications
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
          // Already sent on an earlier cron ping
          skippedAlreadySent++;
          continue;
        }
        // Any other error: log and do NOT send to prevent infinite retry spam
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

      // Target only subscriptions belonging to this user (if user_id is present on item & sub)
      const targetSubs = candidate.userId
        ? activeSubs.filter(s => !s.user_id || s.user_id === candidate.userId)
        : activeSubs;

      const payload = buildPayload(candidate, nowMs);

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

      // 5. Mark alert_sent = true on source row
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
      skippedPast,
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
