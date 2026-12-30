# Contributing to RateMesh

Thank you for contributing to RateMesh! Please read our [Code of Conduct](CODE_OF_CONDUCT.md) before participating.

## Development Workflow
1. Fork the repository and create a feature or fix branch from `master`.
2. Install dependencies:
   ```bash
   npm run install:all
   ```
3. Keep upstream provider schemas validated in `backend/validator.js` before caching or merging responses.
4. Preserve circuit-breaker and timeout isolation per provider in `backend/sources.js`.
5. Run the automated reliability and HTTP integration suite after changes:
   ```bash
   cd backend
   npm test
   ```
6. Verify the frontend builds cleanly when editing `frontend/`:
   ```bash
   cd frontend
   npm run build
   ```
7. Open a pull request using the PR template and describe the problem, fix, and test coverage.

## Reporting Security Issues
Do not open public issues for vulnerabilities. Follow the instructions in [SECURITY.md](SECURITY.md).
