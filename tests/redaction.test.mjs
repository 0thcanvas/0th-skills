import test from "node:test";
import assert from "node:assert/strict";
import { findSecret } from "../scripts/lib/redaction.mjs";

const join = (...parts) => parts.join("");
const SECRETS = {
  githubClassic: join("ghp", "_", "1234567890abcdefABCDEF1234567890abcdef"),
  githubFineGrained: join("github_pat", "_", "11AAAA0Aa0AaAaaAAaAaAa", "_", "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"),
  gitlab: join("glpat", "-", "1234567890abcdef12345678"),
  slack: join("xoxb", "-", "1234567890", "-", "1234567890123", "-", "AbCdEfGhIjKlMnOpQrStUvWx"),
  awsAccessKey: join("AKIA", "IOSFODNN7EXAMPLE"),
  awsTemporaryKey: join("ASIA", "IOSFODNN7EXAMPLE"),
  jwt: join("eyJhbGciOiJIUzI1NiJ9", ".", "eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIn0", ".", "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"),
  rsaPrivateKeyMarker: join("-----BEGIN ", "RSA PRIVATE KEY-----"),
  openSshPrivateKeyMarker: join("-----BEGIN ", "OPENSSH PRIVATE KEY-----"),
  basicAuthUrl: join("https://user", ":", "pa55w0rd123", "@example.com/x"),
  envApiKey: join("FOO_API_KEY", "=", "mySuperSecretValue123"),
  letterOnlyPassword: join("password", "=", "correcthorsebattery"),
  letterOnlyApiKey: join("API_KEY", "=", "abcdefghijklmnopqrstuv"),
  dopplerToken: join("dp", ".", "pt", ".", "AbCdEfGhIjKlMnOpQrStUvWxYz1234567890"),
  vaultToken: join("hvs", ".", "AbCdEfGhIjKlMnOpQrStUvWxYz1234567890"),
  bearerToken: join("Authorization: Bearer ", "eyJabcdefghijklmnopqrstuvwxyz1234567890ABCDEFGHIJ"),
  xai: join("xai", "-", "AbCdEfGhIjKlMnOpQrStUvWxYz1234"),
  google: join("AI", "za", "AbCdEfGhIjKlMnOpQrStUvWxYz123456789"),
  stripe: join("sk", "_live_", "AbCdEfGhIjKlMnOpQrSt"),
  telegram: join("123456789", ":", "AbCdEfGhIjKlMnOpQrStUvWxYz123456789"),
  walletPhrase: join("MNEMONIC=", "able bird calm dove echo fern gold hill iris jade kite lamp"),
  jsonPassword: join('"pass', 'word": "', 'correcthorse"'),
  passwordAssignment: join("password", "=", "Tr0ub4dor&3xtra")
};

// Every entry must be detected.
const ADVERSARIAL = [
  ["GitHub fine-grained PAT (classic prefix)", SECRETS.githubClassic],
  ["GitHub new-format PAT", SECRETS.githubFineGrained],
  ["GitLab personal access token", SECRETS.gitlab],
  ["Slack bot token", SECRETS.slack],
  ["AWS access key id", SECRETS.awsAccessKey],
  ["AWS temporary access key", SECRETS.awsTemporaryKey],
  ["JWT (base64url with dots)", SECRETS.jwt],
  ["PEM private key marker", SECRETS.rsaPrivateKeyMarker],
  ["OpenSSH private key marker", SECRETS.openSshPrivateKeyMarker],
  ["HTTP basic auth in URL", SECRETS.basicAuthUrl],
  ["Env-style uppercase API key", SECRETS.envApiKey],
  ["Letter-only password assignment", SECRETS.letterOnlyPassword],
  ["Letter-only API key assignment", SECRETS.letterOnlyApiKey],
  ["Doppler token", SECRETS.dopplerToken],
  ["Vault token", SECRETS.vaultToken],
  ["Bearer token in header", SECRETS.bearerToken],
  ["xAI key", SECRETS.xai],
  ["Google API key", SECRETS.google],
  ["Stripe live key", SECRETS.stripe],
  ["Telegram bot token", SECRETS.telegram],
  ["Wallet recovery phrase", SECRETS.walletPhrase],
  ["JSON password", SECRETS.jsonPassword],
  ["password= assignment", SECRETS.passwordAssignment]
];

// Every entry must be accepted.
const INNOCUOUS = [
  ["Published BIP-39 test phrase", `mnemonic = "${"abandon ".repeat(11)}about"`],
  ["40-char git SHA", "commit 0123456789abcdef0123456789abcdef01234567"],
  ["Docker image digest", "image@sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcd"],
  ["1Password reference", "op://Engineering/MyService/api_key"],
  ["Doppler reference (no secret)", "doppler://my-project/dev/MY_KEY"],
  ["Plain English about a secret", "We rotated the database password yesterday during incident response."],
  ["Plain English with 'key' word", "Use the public key for signing the manifest"],
  ["Markdown link to docs", "https://docs.example.com/api/keys#how-to-create-one"],
  ["Schema placeholder — api_key required", "api_key: required"],
  ["Schema placeholder — password optional", "password: optional"],
  ["Doc placeholder — Bearer prompt", "Authorization: Bearer replace-with-your-token"],
  ["Doc placeholder — secret_key string", "secret_key: <your-value-here>"],
  ["Doc placeholder — password: TODO", "password: TODO-on-deploy"]
];

for (const [label, value] of ADVERSARIAL) {
  test(`detects ${label}`, () => assert.ok(findSecret(value)));
}

for (const [label, value] of INNOCUOUS) {
  test(`allows ${label}`, () => assert.equal(findSecret(value), null));
}

test("a reference does not hide a raw secret on the same line", () => {
  assert.ok(findSecret(`op://Vault/Item/field plus ${SECRETS.githubClassic}`));
});

test("source code counts quoted literals but not variables and calls", () => {
  const source = { unquotedValues: false };
  assert.equal(findSecret("const password = process.env.DB_PASSWORD;", source), null);
  assert.equal(findSecret("apiKey: loadKeyFromKeychain(),", source), null);
  assert.equal(findSecret('const secret = "${API_SECRET}"', source), null);
  assert.ok(findSecret(join("const pass", "word = 'correcthorse';"), source));
});
