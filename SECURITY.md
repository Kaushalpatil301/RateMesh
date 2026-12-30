# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.2.x` | Yes |
| `< 1.2.0` | No |

## Reporting a Vulnerability

Please **do not** open a public GitHub issue for security vulnerabilities.

Instead, report security issues privately using one of:
1. **GitHub Private Vulnerability Reporting** on the repository's **Security** tab.
2. **Email:** [kaushalpatil301@gmail.com](mailto:kaushalpatil301@gmail.com) with the subject `Security Report: RateMesh`.

Include a clear description of the issue, steps to reproduce, and potential impact. You should receive an initial response within 72 hours.

## Security Notes for Self-Hosters
- Never commit `.env` files or API keys (`OXR_APP_ID`, `PREMIUM_API_KEY`, `EXCHANGERATE_API_KEY`).
- Set `CORS_ORIGIN` to explicit allowed origins in production instead of `*`.
- Set `TRUST_PROXY` to the exact hop count of your reverse proxy so IP rate limiting cannot be spoofed or collapsed.
