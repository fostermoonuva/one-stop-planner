import type { VercelRequest, VercelResponse } from '@vercel/node';

interface EstimateMealBody {
  description?: string;
  context?: 'home' | 'restaurant';
  portion?: 'light' | 'normal' | 'hearty';
}

export interface EstimatedMealItem {
  name: string;
  servingLabel: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  isAlcohol?: boolean;
  standardDrinks?: number;
}

export interface EstimateMealResponse {
  mealTitle: string;
  assumptions: string;
  items: EstimatedMealItem[];
}

function safeNonNeg(n: unknown, fallback = 0): number {
  const num = Number(n);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : fallback;
}

function stripCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
}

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
  const body = (req.body ?? {}) as EstimateMealBody;
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const context = body.context === 'restaurant' ? 'restaurant' : 'home';
  const portion =
    body.portion === 'light' || body.portion === 'hearty' ? body.portion : 'normal';

  if (description.length < 2) {
    return res.status(400).json({ error: 'Please describe the meal you ate.' });
  }

  const systemPrompt = `You are a USDA-grounded nutrition estimator. Break the user's meal description into realistic individual food items with accurate calories, protein (g), carbs (g), and fat (g).

Rules:
- Context: "${context}". If "restaurant", include realistic hidden cooking oils, butter, dressings, and sauces as appropriate. If "home", use standard home-cooked amounts.
- Portion size: "${portion}". Scale serving sizes appropriately ("light" ~0.75x, "normal" ~1x, "hearty" ~1.35x).
- If any item is an alcoholic beverage (beer, wine, cocktail, seltzer, spirits, etc.), set "isAlcohol": true and "standardDrinks" (e.g., 1, 1.5, 2). Otherwise omit or set false/0.
- Return STRICT JSON matching this exact schema:
{
  "mealTitle": "short 2-5 word meal title",
  "assumptions": "concise 1-sentence summary of assumed portions/oils",
  "items": [
    {
      "name": "Food item name",
      "servingLabel": "e.g. 6 oz cooked or 1 cup",
      "calories": 280,
      "protein": 34,
      "carbs": 0,
      "fat": 15,
      "isAlcohol": false,
      "standardDrinks": 0
    }
  ]
}`;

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
        contents: [
          {
            role: 'user',
            parts: [{ text: `Estimate macros for: ${description}` }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
          maxOutputTokens: 1024,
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
      console.error('Gemini estimate-meal error:', response.status, errMsg);
      return res.status(response.status).json({ error: errMsg });
    }

    const data = (await response.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ text?: string }>;
        };
      }>;
    };

    const rawText =
      data.candidates?.[0]?.content?.parts?.map(p => p.text ?? '').join('') || '';
    const cleaned = stripCodeFences(rawText);

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(cleaned) as Record<string, unknown>;
    } catch {
      console.error('Failed to parse Gemini JSON:', cleaned);
      return res.status(502).json({ error: 'Could not parse AI meal estimate. Try simplifying your description.' });
    }

    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const items: EstimatedMealItem[] = rawItems
      .map((it): EstimatedMealItem | null => {
        if (!it || typeof it !== 'object') return null;
        const row = it as Record<string, unknown>;
        const name = typeof row.name === 'string' ? row.name.trim() : '';
        if (!name) return null;
        const drinksNum = Number(row.standardDrinks);
        const isAlc = Boolean(row.isAlcohol) || (Number.isFinite(drinksNum) && drinksNum > 0);
        return {
          name,
          servingLabel: typeof row.servingLabel === 'string' ? row.servingLabel.trim() : '1 serving',
          calories: safeNonNeg(row.calories),
          protein: safeNonNeg(row.protein),
          carbs: safeNonNeg(row.carbs),
          fat: safeNonNeg(row.fat),
          ...(isAlc
            ? {
                isAlcohol: true,
                standardDrinks:
                  Number.isFinite(drinksNum) && drinksNum > 0
                    ? Math.round(drinksNum * 2) / 2
                    : 1,
              }
            : {}),
        };
      })
      .filter((x): x is EstimatedMealItem => x !== null);

    if (items.length === 0) {
      return res.status(502).json({ error: 'No food items detected. Try describing the ingredients more clearly.' });
    }

    const result: EstimateMealResponse = {
      mealTitle: typeof parsed.mealTitle === 'string' && parsed.mealTitle.trim() ? parsed.mealTitle.trim() : description.slice(0, 48),
      assumptions: typeof parsed.assumptions === 'string' ? parsed.assumptions.trim() : '',
      items,
    };

    return res.status(200).json(result);
  } catch (err: unknown) {
    console.error('Estimate meal handler error:', err);
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Unexpected error estimating meal.',
    });
  }
}
