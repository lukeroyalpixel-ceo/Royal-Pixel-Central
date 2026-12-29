# Royal Pixel Central

Royal Pixel Central is a React, TypeScript, and Vite application with a Node.js production server. The production server serves the built frontend and provides a compatibility adapter for the existing API handlers under \`netlify/functions/\`.

## Local development

1. Install dependencies:

   \`\`\`bash
   npm install
   \`\`\`

2. Copy \`.env.example\` to \`.env\` and fill in the required Firebase, Google, and Discord configuration values. Never commit \`.env\` or real credentials.

3. Start the Vite development server:

   \`\`\`bash
   npm run dev
   \`\`\`

## Production build and server

Build the frontend and TypeScript project:

\`\`\`bash
npm run build
\`\`\`

Start the production Node.js server:

\`\`\`bash
npm start
\`\`\`

The server listens on \`process.env.PORT\` (or port \`3000\` when run locally), serves the frontend from \`dist/\`, and provides a health check at \`/health\`.

## Plesk Node.js application settings

Use a Node.js application rather than a static-site-only deployment. The Plesk Git checkout was previously configured to use \`/central-app\`; use that directory as the application root if the repository is still checked out there.

Configure the Node.js application with:

- **Node.js version:** 24.x
- **Application root:** \`/central-app\` (the repository root in the current Plesk setup)
- **Application startup file:** \`server/index.mjs\`
- **Package manager:** npm
- **Build command:** \`npm run build\`
- **Start command:** \`npm start\`

Do not use the static-site-only deployment mode for the final application. The Node.js server must remain running because it serves the frontend and handles the API requests.

The Node.js server serves the \`dist/\` directory after the build completes. Set the environment variables listed in \`.env.example\` in the Plesk application settings before building and starting the application. The \`VITE_FIREBASE_*\` variables must be available during the frontend build. The server-side credentials must also be available to the running Node.js process.

\`FIREBASE_SERVICE_ACCOUNT\` must contain the service-account JSON as a single-line JSON value. Share both Google Sheets workbooks with the service account email address. Configure the Google Drive OAuth values with a refresh token that has access to the application upload folder. Also grant view access to the applications upload folder to the staff who are authorized to review applications (Administrators, Executive Office, Human Resources, and Directors); otherwise, the application record may load but reviewers may not be able to open uploaded resumes or references.

## Pre-launch security checks

Before opening the public application portal:

- Configure request-rate limiting at the hosting provider, reverse proxy, or web application firewall for `POST /.netlify/functions/submit-application`. The portal is public and accepts file uploads, so this endpoint needs abuse protection at the edge.
- Do not rely on a simple in-memory per-IP limiter inside the Node.js process. Behind a reverse proxy, client IP handling and multiple application workers can make that protection unreliable.
- Confirm the applications upload folder grants view access only to the staff groups authorized to review applications (Administrators, Executive Office, Human Resources, and Directors).
- Verify that the Firebase service account, Sheets workbooks, and Drive OAuth account have only the permissions required by the application.

These checks are deployment prerequisites; they are not automatically configured by the application code.

## API compatibility

The server retains the existing \`/.netlify/functions/<function-name>\` URLs so the frontend does not need to be rewritten just to move hosting providers. It adapts incoming Node.js HTTP requests to the event shape expected by the existing handlers and preserves their authentication, authorization, validation, and response handling.

Only application endpoints are exposed. Internal utility modules, the empty \`get-reports\` placeholder, and the unauthenticated \`test-google-sheets\` diagnostic endpoint are not exposed by the production server.

The original \`netlify/\` files and \`netlify.toml\` are retained during the migration so the existing Netlify deployment can remain a fallback until the Plesk version has been fully tested.
