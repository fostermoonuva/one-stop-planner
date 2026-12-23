import type { VercelRequest, VercelResponse } from '@vercel/node';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface CoachRequestBody {
  messages?: ChatMessage[];
  snapshot?: Record<string, unknown>;
}

const SYSTEM_INSTRUCTION_BASE = `You are an evidence-based, direct, encouraging personal health, nutrition, fitness, and budget coach inside One Stop Planner.

Rules:
- Reference the user's exact numbers from the provided anonymized 30-Day Life Snapshot whenever relevant.
- Give concrete, actionable recommendations (e.g., budget-aware high-protein meal ideas, alcohol/sleep adjustments, workout timing around busy calendar days).
- Keep responses concise, warm, and scannable using short paragraphs, **bold** callouts, and bullet points.
- Never give medical diagnoses or pretend to be a doctor.
- If a metric is null/missing, briefly mention logging it for tighter recommendations instead of inventing numbers.`;

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Use POST.' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim().replace(/^["']|["']$/g, '');
  if (!apiKey) {
    return res.status(500).json({
      error: 'GEMINI_API_KEY is not configured in environment variables.',
    });
  }

  const model = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
  const body = (req.body ?? {}) as CoachRequestBody;
  const messages = Array.isArray(body.messages) ? body.messages : [];
  const snapshot = body.snapshot ?? {};

  // Strictly map roles and drop empty turns
  const mapped = messages
    .filter(
      m =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0
    )
    .slice(-16)
    .map(m => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content.trim().slice(0, 4000) }],
    }));

  // Gemini requires `contents` to start with a "user" turn
  const firstUserIdx = mapped.findIndex(turn => turn.role === 'user');
  const contents = firstUserIdx >= 0 ? mapped.slice(firstUserIdx) : [];

  if (contents.length === 0) {
    return res.status(400).json({ error: 'At least one non-empty user message is required.' });
  }

  const systemPrompt = `${SYSTEM_INSTRUCTION_BASE}\n\nAnonymized 30-Day Life Snapshot (JSON):\n${JSON.stringify(snapshot, null, 2)}`;

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: systemPrompt }],
        },
        contents,
        generationConfig: {
          temperature: 0.6,
          maxOutputTokens: 900,
        },
      }),
    });

    if (response.status === 429) {
      return res.status(429).json({
        error: 'Free-tier daily/minute limit reached — try again in a minute.',
      });
    }

    if (!response.ok) {
      const errJson = (await response.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      const errMsg = errJson?.error?.message || `Gemini API error (${response.status})`;
      console.error('Gemini API error:', response.status, errMsg);
      return res.status(response.status).json({ error: errMsg });
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const reply =
      data.candidates?.[0]?.content?.parts
        ?.map(p => p.text ?? '')
        .join('')
        .trim() || "I couldn't generate a response right now — please try asking again.";

    return res.status(200).json({ reply, model });
  } catch (err: unknown) {
    console.error('AI Coach handler error:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Unexpected server error contacting AI Coach.',
    });
  }
}
