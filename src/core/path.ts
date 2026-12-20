export function allowed(path: string) {
  return (
    typeof path === "string" &&
    !!path &&
    !path
      .split("/")
      .some(
        (p) =>
          !p ||
          /^(\.{1,2}|\.git|node_modules|\.DS_Store|\.env(\..*)?|\.ssh|\.npmrc|id_(rsa|dsa|ed25519|ecdsa)|\.aws|\.gnupg|\.netrc|\.git-credentials|credentials\.json|.*\.(pem|key|p12|pfx|jks|keystore))$/i.test(
            p,
          ) ||
          /[\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|[. ]$/.test(p),
      )
  );
}
