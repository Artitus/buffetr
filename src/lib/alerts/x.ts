import { createHmac, randomBytes } from "node:crypto";

const TWEETS_URL = "https://api.x.com/2/tweets";

interface XKeys {
  apiKey: string;
  apiSecret: string;
  accessToken: string;
  accessSecret: string;
}

function xKeys(): XKeys | null {
  const apiKey = process.env.X_API_KEY;
  const apiSecret = process.env.X_API_SECRET;
  const accessToken = process.env.X_ACCESS_TOKEN;
  const accessSecret = process.env.X_ACCESS_TOKEN_SECRET;
  if (!apiKey || !apiSecret || !accessToken || !accessSecret) return null;
  return { apiKey, apiSecret, accessToken, accessSecret };
}

/** Off unless X_POSTING_ENABLED is exactly "true" and all four keys are set. */
export function xPostingEnabled(): boolean {
  return process.env.X_POSTING_ENABLED === "true" && xKeys() !== null;
}

function encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** OAuth 1.0a user-context header. JSON bodies are not part of the signature. */
function oauthHeader(method: string, url: string, keys: XKeys): string {
  const params: Record<string, string> = {
    oauth_consumer_key: keys.apiKey,
    oauth_nonce: randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: Math.floor(Date.now() / 1000).toString(),
    oauth_token: keys.accessToken,
    oauth_version: "1.0",
  };
  const paramString = Object.keys(params)
    .sort()
    .map((key) => `${encode(key)}=${encode(params[key])}`)
    .join("&");
  const base = [method.toUpperCase(), encode(url), encode(paramString)].join("&");
  const signingKey = `${encode(keys.apiSecret)}&${encode(keys.accessSecret)}`;
  params.oauth_signature = createHmac("sha1", signingKey).update(base).digest("base64");
  return (
    "OAuth " +
    Object.keys(params)
      .sort()
      .map((key) => `${encode(key)}="${encode(params[key])}"`)
      .join(", ")
  );
}

export async function postToX(
  text: string
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const keys = xKeys();
  if (process.env.X_POSTING_ENABLED !== "true" || !keys) {
    return { ok: false, error: "X posting disabled" };
  }
  try {
    const response = await fetch(TWEETS_URL, {
      method: "POST",
      headers: {
        Authorization: oauthHeader("POST", TWEETS_URL, keys),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ text }),
    });
    const body = (await response.json().catch(() => null)) as {
      data?: { id?: string };
    } | null;
    if (!response.ok || !body?.data?.id) {
      return { ok: false, error: `X ${response.status}` };
    }
    return { ok: true, id: body.data.id };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "X post failed" };
  }
}
