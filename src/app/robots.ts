import type { MetadataRoute } from "next";
import { isStaging, site } from "@/lib/site";

/**
 * Search engines and AI assistants may read every public page (tips, match pages, help, legal); members' and admin pages and the
 * site's data routes stay private. The AI crawlers are named so it's explicit that they are welcome: OpenAI (ChatGPT search and
 * browsing), Anthropic (Claude), Perplexity, Google (Gemini), Apple, Microsoft (Bing, Copilot) and Common Crawl.
 */
const PRIVATE = ["/dashboard", "/admin", "/agent", "/api/"];
const AI_BOTS = [
  "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-User", "Claude-SearchBot", "anthropic-ai", "PerplexityBot", "Perplexity-User",
  "Google-Extended", "Applebot", "Applebot-Extended", "Bingbot", "CCBot", "DuckAssistBot", "Meta-ExternalAgent", "MistralAI-User",
];

export default function robots(): MetadataRoute.Robots {
  // The staging copy must never appear in search results.
  if (isStaging) return { rules: [{ userAgent: "*", disallow: "/" }] };
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_BOTS, allow: ["/", "/llms.txt"], disallow: PRIVATE },
    ],
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
