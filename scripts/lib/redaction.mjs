// Shapes that identify a secret by value. Detection reports a label, never the matched text.
// tests/redaction.test.mjs pins both what must be caught and what must be allowed.

const BEARER = "bearer token";
const HARD_CODED = "hard-coded credential";

// These match by context, not by a token's own format, so fake test data triggers them.
export const CONTEXT_LABELS = new Set([BEARER, HARD_CODED]);

const SECRET_RULES = [
  // GitHub fine-grained PAT and the legacy `ghp_`/`gho_`/`ghu_`/`ghs_`/`ghr_`
  // family.
  { label: "GitHub token", pattern: /\b(?:gh[pousr])_[A-Za-z0-9]{16,}\b/ },
  { label: "GitHub token", pattern: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },

  // GitLab and Slack — both use the `prefix-` separator. Anchored on `\b` to
  // avoid catching innocuous `glpat-help` or `xoxb-info` mentions in prose
  // (length floor of 20 weeds those out).
  { label: "GitLab token", pattern: /\bglpat-[A-Za-z0-9_-]{20,}\b/ },
  { label: "Slack token", pattern: /\bxox[baprs]-[A-Za-z0-9-]{10,}-[A-Za-z0-9-]{10,}\b/ },

  // OpenAI / Anthropic / generic `sk-`/`rk-` API keys.
  { label: "API key (sk-/rk-)", pattern: /\b(?:sk|rk)-[A-Za-z0-9_-]{20,}\b/ },

  { label: "API key (xAI)", pattern: /\bxai-[A-Za-z0-9]{20,}\b/ },
  { label: "Google API key", pattern: /\bAIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/ },
  { label: "Stripe live key", pattern: /\b[sr]k_live_[A-Za-z0-9]{16,}\b/ },
  { label: "Telegram bot token", pattern: /(?<![A-Za-z0-9])\d{8,10}:[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/ },

  // AWS access key id family (full enumeration of documented prefixes).
  { label: "AWS access key", pattern: /\b(?:AKIA|ASIA|AGPA|AIDA|AROA|ANPA|ANVA|APKA)[A-Z0-9]{16}\b/ },

  // JWT — three base64url segments separated by dots, leading segment must
  // begin `eyJ` (the literal `{"` base64url-encoded). Length floors prevent
  // matching `eyJ.A.B` toy strings.
  { label: "JWT", pattern: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/ },

  // PEM private-key markers. Whether RSA, EC, DSA, OPENSSH, or unprefixed,
  // the literal `BEGIN ... PRIVATE KEY` is the unambiguous signal.
  { label: "private key", pattern: /-----BEGIN (?:[A-Z0-9]+ )?PRIVATE KEY-----/ },

  // HTTP basic auth in a URL — `https://user:password@host`. We require both
  // a user and a non-empty password segment with at least one non-letter so
  // that markdown anchors like `https://docs.example.com/api/keys#how-to:get`
  // are not mistaken for credentials. The `(?!op:)` lookahead skips
  // 1Password references that happen to embed `:` (none in URL form, but
  // future-proofing).
  { label: "password in URL", pattern: /\bhttps?:\/\/(?!op:)[A-Za-z0-9._~-]+:[^@\s/]*[^A-Za-z\s][^@\s/]*@/ },

  // Doppler and Vault runtime tokens (the *values* shipped to client apps,
  // not the project-references that look like `doppler://…`). Both use a
  // distinctive prefix-then-payload shape with high entropy.
  { label: "Doppler token", pattern: /\bdp\.(?:pt|st|ct|sa|sv)\.[A-Za-z0-9_-]{20,}\b/ },
  { label: "Vault token", pattern: /\bhvs\.[A-Za-z0-9_-]{20,}\b/ },

  // Authorization headers carrying long opaque tokens. Restricting to
  // `Bearer ` + at least 20 chars AND an entropy floor (digit + letter)
  // keeps doc placeholders like `Bearer replace-with-your-token` from
  // tripping the guard while still matching every realistic opaque token
  // (JWTs, GitHub PATs, generic 20+ char alphanumeric bearer tokens).
  { label: BEARER, pattern: /\bBearer\s+(?!op:\/\/|doppler:\/\/)(?=[A-Za-z0-9._~+/=-]*[A-Za-z])(?=[A-Za-z0-9._~+/=-]*\d)[A-Za-z0-9._~+/=-]{20,}\b/i }
];

// FOO_API_KEY=value, "password": "value", secretKey: 'value'
const ASSIGNMENT =
  /(?:^|[^A-Za-z0-9])(?:[A-Za-z0-9]+_)*(?:API[_-]?KEY|ACCESS[_-]?TOKEN|AUTH[_-]?TOKEN|BOT[_-]?TOKEN|SECRET[_-]?KEY|CLIENT[_-]?SECRET|SECRET|PASSWORD|PASSWD|PRIVATE[_-]?KEY)["']?\s*[:=]\s*(?:(["'`])([^"'`]{8,})\1|([^\s"'`<>]{8,}))/gi;

// Twelve or more plain words assigned to a wallet recovery variable.
const WALLET_PHRASE =
  /(?:mnemonic|seed[_ -]?phrase|recovery[_ -]?phrase)["']?\s*[:=]\s*["'`]?((?:[a-z]{3,8}\s+){11,23}[a-z]{3,8})\b/i;

// Published BIP-39 test phrases: one word repeated, or the "legal winner" vector.
function isTestPhrase(phrase) {
  const words = phrase.trim().split(/\s+/);
  return new Set(words).size <= 3 || words.slice(0, 3).join(" ") === "legal winner thank";
}

const PLACEHOLDER =
  /^(?:required|optional|redacted|example|placeholder|changeme|undefined|todo\b.*|x{4,}|\*{4,}|\.{3,}|(?:your|my|replace|insert|enter)[-_ ].*|<.*>)$/i;

// A pointer to a value kept elsewhere, not the value itself.
const REFERENCE = /^(?:\{\{\s*)?(?:op|doppler):\/\/|^\$|^%[A-Z_]+%$|\$\{/;

/**
 * Returns the label of the first secret found in one line of text, or null.
 *
 * Source code assigns secrets from variables and calls all the time, so an unquoted value counts
 * only when `unquotedValues` is set (env, YAML, and similar files, where bare values are literals).
 */
export function findSecret(text, { unquotedValues = true } = {}) {
  const scannable = text.replace(/(?:op|doppler):\/\/[^\s"'`}]+/g, "op://reference");
  for (const { label, pattern } of SECRET_RULES) {
    if (pattern.test(scannable)) return label;
  }
  const phrase = WALLET_PHRASE.exec(scannable)?.[1];
  if (phrase && !isTestPhrase(phrase)) return "wallet recovery phrase";
  for (const match of scannable.matchAll(ASSIGNMENT)) {
    const value = match[2] ?? (unquotedValues ? match[3] : undefined);
    if (value && !PLACEHOLDER.test(value.trim()) && !REFERENCE.test(value.trim())) {
      return HARD_CODED;
    }
  }
  return null;
}
