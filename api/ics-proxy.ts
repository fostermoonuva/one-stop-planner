import type { VercelRequest, VercelResponse } from "@vercel/node";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const rawUrl = req.query.url;
  const feedUrl = Array.isArray(rawUrl) ? rawUrl[0] : rawUrl;
  if (!feedUrl || typeof feedUrl !== "string") {
    return res.status(400).json({ error: "Missing 'url' query parameter" });
  }

  let parsed: URL;
  try {
    parsed = new URL(feedUrl.replace(/^webcal:\/\//i, "https://"));
  } catch {
    return res.status(400).json({ error: "Invalid URL format" });
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return res.status(400).json({ error: "Only http(s) and webcal URLs are supported" });
  }

  try {
    const upstream = await fetch(parsed.toString(), {
      headers: {
        "User-Agent": "OneStopPlanner/1.0 (ICS Feed Reader)",
        Accept: "text/calendar, text/plain, */*",
      },
    });
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: `Upstream calendar returned HTTP ${upstream.status}`,
      });
    }
    const text = await upstream.text();
    res.setHeader("Content-Type", "text/calendar; charset=utf-8");
    res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=600");
    return res.status(200).send(text);
  } catch (err) {
    return res.status(502).json({
      error: "Failed to fetch external calendar feed",
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}
