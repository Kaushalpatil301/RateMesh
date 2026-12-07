# Contributing to RateMesh

## Development Guidelines
1. Keep upstream provider schemas validated in `backend/validator.js` before caching or merging responses.
2. Preserve circuit-breaker and timeout isolation per provider in `backend/sources.js`.
3. Run the automated reliability suite after modifying consensus, caching, or quota logic:
   ```bash
   cd backend
   npm test
   ```
4. Verify the frontend builds cleanly before opening a pull request:
   ```bash
   cd frontend
   npm run build
   ```
