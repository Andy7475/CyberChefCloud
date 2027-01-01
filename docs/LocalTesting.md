# Local Testing Guide for CyberChef

If you are developing new Cloud API capabilities (like the Google Translate operation) and you want to test them locally on your machine, follow these steps to spin up the local CyberChef development server.

## Prerequisites

1. **Node.js**: Ensure you have Node.js installed. CyberChef requires Node 16 or later.
   ```bash
   node -v
   ```
2. **NPM**: Ensure you have npm installed.
   ```bash
   npm -v
   ```

## Setup and Running

1. **Install Dependencies:**
   Open a terminal, navigate to the `CyberChefCloud` directory, and run:
   ```bash
   npm install
   ```
   *This might take a minute as it downloads everything required to build CyberChef.*

2. **Start the Development Server:**
   Run the following command to start the local instance:
   ```bash
   npm run start
   ```
   *This will run a Grunt task that compiles the web interface, resolves operations, and provisions a local HTTP server using Webpack Dev Server.*

3. **Access CyberChef:**
   By default, the server will host CyberChef on port 8080.
   - Open your web browser.
   - Go to `http://localhost:8080`.

## Testing the Translate Operation

1. With the local CyberChef instance open, type "Translate" into the **Operations** search bar in the top left and drag `Translate` into the **Recipe** column.
2. In the **Input** column, type some text (e.g., "Hello world").
3. Set **Target Language** (e.g., `es`).
4. For `Run On` = **Local**, use desktop Chrome 138 or later and click **Bake!**. The first bake for a pair of languages downloads a language pack. If you are asked to click Bake again, do so: Chrome only starts a download just after a click, and detecting the language needs its own download first.
5. For `Run On` = **GCloud**, add `Authenticate Google Cloud` above it and sign in with OAuth or an access token. Without it, the output says that you are not signed in.

See `Translate.md` for how it works.

## Advanced Testing (Command Line)

To ensure the CyberChef engine builds cleanly and passes its internal checks without UI verification, you can run the automated tests:
```bash
npm run test
```

## What GitHub runs

- **Pull requests** (`pull_requests.yml`): lint, unit and operation tests, a test build (`npx grunt prodtest`) and the browser tests (`npm run testui`). The Docker image is built in a separate job at the same time.
- **Merges to master** (`master.yml`): the same tests on the full production build (`npx grunt prod`). If they pass, the build is kept for 30 days as the `tested-site` artifact. This does not publish the site.
- **Publishing** (`deploy-pages.yml`): started by hand. On master it waits for the tests of that commit, then publishes the build they passed on, or stops if they failed. You can start it straight after merging. On any other branch it builds and publishes that branch without running tests.

`npm run testui` runs two test files at once (`--workers=2` in `Gruntfile.js`), so a browser test must not depend on another file, or use a port that another file uses. Four at once made `13_phone_share_target.js` fail.

After a test opens a file, wait until its details show `100%` before clicking Bake (`browserUtils.uploadFile` does this). Bake skips inputs that are still loading.

## End-to-End Browser Testing (Nightwatch)

CyberChef is equipped with Nightwatch for end-to-end testing of features running in a real Chromium browser. This is extremely useful for Cloud Operations that cannot be easily tested within the headless NodeJS environment.

**Important Note on Authentication:** Google Identity Services (GIS), the library used for the secure **OAuth 2.0 (Web Application: PKCE)** flow, contains strict anti-automation reCAPTCHA logic. Because of this, it is nearly impossible to automate the Google Login popup using standard E2E frameworks like Nightwatch. Therefore, all automated Nightwatch tests utilize either **API Keys** or **access tokens** to authenticate. Manual testing is still required to verify the PKCE Popup flow works as expected for human users.

### Setting up Credentials

To prevent live API keys from being leaked in CI/CD, the Cloud API browser tests rely on local environment variables:
1. Copy the `.env.template` file to `.env`:
   ```bash
   cp .env.template .env
   ```
2. Open `.env` and replace `YOUR_API_KEY_HERE` with your actual Google Cloud API key for the `CYBERCHEF_GCP_TEST_API_KEY` variable. Ensure the API Key restrictions at console.cloud.google.com are set up to accept requests from `http://localhost:8080/*`.
3. For tests that use an access token, either set `CYBERCHEF_GCP_TEST_TOKEN` to a fresh token from `gcloud auth print-access-token`, or leave it unset and the tests will call `gcloud` themselves.

### Running Nightwatch Tests

Once the `.env` file is prepared, you can trigger the entire browser suite:
```bash
npm run testuidev
```

Or a single operation's tests:
```bash
npx nightwatch tests/browser/GoogleTranslate.js
```
*Note: Make sure your local CyberChef dev server (`npm run start`) is currently running on `localhost:8080`, as Nightwatch tests require a live application target!*

#### Troubleshooting (WSL/Linux Environments)
If your `nightwatch` tests immediately crash with ChromeDriver status `127` or `1`, your system may be missing Chromium's required graphical libraries. You can view exactly what is missing in `tests/browser/output/*_chromedriver.log`. You will typically need to install these packages on Ubuntu/Debian:
```bash
sudo apt update && sudo apt install -y libnss3 libatk1.0-0 libatk-bridge2.0-0 libcups2 libxkbcommon0 libxcomposite1 libxdamage1 libxrandr2 libgbm1 libpangocairo-1.0-0 libasound2
```
