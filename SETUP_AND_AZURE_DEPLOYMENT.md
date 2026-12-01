# Local setup and Azure deployment

This guide covers local development for the Next.js app and its live WebSocket service, then deployment to Azure. All commands are for Windows PowerShell unless marked otherwise.

## Project locations

- Repository root: `D:\DiskiCentral (prod)\DiskiCentral`
- Next.js app root: `D:\DiskiCentral (prod)\DiskiCentral\diskicentral`
- Put local environment files in the **app root**, beside `diskicentral\package.json`.
- Do not put local environment files in the repository root.

No environment file should be uploaded to Azure or included in a deployment archive. Azure App Service and Azure Container Apps each have environment-variable settings for this purpose. Keep `.env*` files out of source control, build archives, and container images.

## Local environment files

Create `D:\DiskiCentral (prod)\DiskiCentral\diskicentral\.env.local` for Next.js:

```dotenv
NEXT_PUBLIC_API_URL=<your existing application API base URL>
NEXT_PUBLIC_LIVE_WS_URL=ws://localhost:8080
X_APISPORTS_KEY=<your API-Football key>
```

Set `NEXT_PUBLIC_API_URL` to the API base URL your existing app uses. If you do not use that API integration locally, leave the value empty. Keep `X_APISPORTS_KEY` server-side; never prefix it with `NEXT_PUBLIC_`.

Create `D:\DiskiCentral (prod)\DiskiCentral\diskicentral\.env.live` for the live WebSocket process:

```dotenv
LIVE_SERVICE_PORT=8080
LIVE_POLL_INTERVAL_MS=15000
LIVE_API_BUDGET_DAILY=1000
LIVE_INCLUDE_STATISTICS=true
LIVE_INCLUDE_ODDS=false
LIVE_ALLOWED_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
LIVE_MAX_CONNECTIONS=500
LIVE_MAX_FIXTURES_PER_CONNECTION=10
LIVE_MAX_MESSAGE_BYTES=8192
X_APISPORTS_KEY=<the same API-Football key>
```

The daily budget is a limit for the live process only. The app, live service, and any other consumers share the provider account quota, but this process-local counter does not coordinate their use. A live match can require multiple API calls per 15-second cycle. Increase the budget only after checking your API-Football plan and reserving quota for the rest of the app. Keep odds off unless they are needed.

If any previous `.env` file or example contained a real API key, rotate that key with the provider before continuing, then use the replacement in both local files and Azure secrets. Do not copy an old credential into this guide.

## Install and run locally

Open **two PowerShell terminals**. In both, move to the app directory:

```powershell
Set-Location 'D:\DiskiCentral (prod)\DiskiCentral\diskicentral'
```

In Terminal 1, install dependencies once (or after `package-lock.json` changes), then start the WebSocket service:

```powershell
npm ci
npm run live:dev
```

In Terminal 2, start Next.js:

```powershell
Set-Location 'D:\DiskiCentral (prod)\DiskiCentral\diskicentral'
npm run dev
```

Open `http://localhost:3000` and visit a match page. The WebSocket URL locally is `ws://localhost:8080`. Stop each process with `Ctrl+C` in its terminal. Restart the relevant process after changing its environment file.

Optional project checks, run from the app directory:

```powershell
npm test
npm run lint
npm run build
```

To preview a production Next.js build locally, run `npm run build`, then `npm run start` from the same directory. Stop the dev server first if it is still running.

## Azure architecture

Deploy two workloads:

1. **Azure App Service (Linux, Node.js)** serves the Next.js website and its HTTP routes.
2. **Azure Container Apps** runs the live WebSocket service. Container Apps HTTP ingress supports WebSocket upgrades.

The included `azure-pipelines.yml` runs validation/build tasks and builds the live image. It does not currently deploy either workload. The Azure deployment steps below are manual. The app must be deployed from `diskicentral` as its root because that is where `package.json` lives.

### 1. Create Azure resources

Install Azure CLI and sign in. Replace placeholders with your resource names. Choose an Azure region and App Service plan SKU available to your subscription and budget.

```powershell
az login
az account set --subscription '<subscription-id>'
az group create --name '<resource-group>' --location '<azure-region>'
az appservice plan create --name '<app-service-plan>' --resource-group '<resource-group>' --location '<azure-region>' --is-linux --sku '<plan-sku>'
az webapp list-runtimes --os linux
```

Use the supported Node 22 runtime string shown by the last command when creating the web app:

```powershell
az webapp create --name '<unique-web-app-name>' --resource-group '<resource-group>' --plan '<app-service-plan>' --runtime '<Node-22-runtime-from-list>'
az webapp config set --name '<unique-web-app-name>' --resource-group '<resource-group>' --startup-file 'npm run start'
```

Create an Azure Container Registry (ACR) for the live service image:

```powershell
az acr create --name '<unique-acr-name>' --resource-group '<resource-group>' --sku Basic
```

Create a Container Apps environment:

```powershell
az containerapp env create --name '<container-app-environment>' --resource-group '<resource-group>' --location '<azure-region>'
```

### 2. Configure App Service settings

Before deploying/building the Next.js app, open the web app in Azure Portal and go to **Settings > Environment variables** (the portal may label this **Configuration**). Add:

| Setting | Value |
|---|---|
| `X_APISPORTS_KEY` | API-Football key, preferably a Key Vault reference |
| `NEXT_PUBLIC_API_URL` | Existing application API base URL |
| `NEXT_PUBLIC_LIVE_WS_URL` | `wss://<container-app-fqdn>` after the live app has been created |
| `SCM_DO_BUILD_DURING_DEPLOYMENT` | `true` for ZIP deployment with App Service build automation |
| `WEBSITE_NODE_DEFAULT_VERSION` | `~22` if supported by the selected App Service runtime |

Save changes. App Service settings are injected into the app as environment variables and changing them restarts the app. `NEXT_PUBLIC_*` values are embedded into the browser bundle when Next.js builds; set them before a source ZIP build. If your pipeline builds Next.js instead, provide these public values to the build step and rebuild after changing them. The API key must be available to the build/runtime because server modules may read it while building or serving routes.

Use a Key Vault reference or another secret-management mechanism for `X_APISPORTS_KEY`; do not paste the key into a public setting, source file, build argument, or command that will be saved in shell history.

### 3. Package and deploy the Next.js app

From the repository root, create a ZIP whose root contains the **contents** of `diskicentral`, including `package.json`. This command omits environment files, dependencies, and prior build output:

```powershell
$project = (Resolve-Path '.\diskicentral').Path
$zip = Join-Path (Get-Location) 'diskicentral-app.zip'
$items = Get-ChildItem -LiteralPath $project -Force | Where-Object {
  $_.Name -notin @('node_modules', '.next') -and $_.Name -notlike '.env*'
}
Compress-Archive -LiteralPath $items.FullName -DestinationPath $zip -Force
```

Deploy the archive:

```powershell
az webapp deploy --resource-group '<resource-group>' --name '<unique-web-app-name>' --src-path $zip --type zip
```

Check deployment and app logs in Azure Portal. Browse to `https://<unique-web-app-name>.azurewebsites.net`. The App Service startup command is `npm run start`.

### 4. Build and publish the live service image

The live Dockerfile is `diskicentral\Dockerfile.live`. From the repository root, build and push it through ACR:

```powershell
az acr build --registry '<unique-acr-name>' --image 'diskicentral-live:latest' --file 'diskicentral/Dockerfile.live' 'diskicentral'
```

Retrieve the registry login server:

```powershell
az acr show --name '<unique-acr-name>' --query loginServer --output tsv
```

In Azure Portal, open **Container Apps > Create** and configure the live service:

- Select the subscription, resource group, and Container Apps environment created above.
- Use the image `<login-server>/diskicentral-live:latest` from ACR and authorize registry access.
- Enable **External** ingress, set target port `8080`, and use HTTP transport. HTTP ingress supports WebSocket upgrades and provides TLS for browser connections.
- Set minimum and maximum replicas to `1`. Connection and subscription state is held in process memory, so multiple replicas do not share it.
- Add a startup command override: command `node`; arguments `--import`, `tsx`, `live-service/server.ts`. This is needed with the current image because its default `npm run live:start` script expects a `.env.live` file, and Azure should receive configuration through environment variables instead of an env file in the image.
- Add a readiness/liveness probe for `/health` if configuring probes.

Create an Azure Container Apps secret (for example `apisports-key`) containing the API-Football key. Then add the following container environment variables; set `X_APISPORTS_KEY` to reference the secret rather than entering the secret as plain text:

| Variable | Value |
|---|---|
| `LIVE_SERVICE_PORT` | `8080` |
| `LIVE_POLL_INTERVAL_MS` | `15000` |
| `LIVE_API_BUDGET_DAILY` | `1000` initially, subject to the provider account's remaining quota |
| `LIVE_INCLUDE_STATISTICS` | `true` |
| `LIVE_INCLUDE_ODDS` | `false` |
| `LIVE_ALLOWED_ORIGINS` | Exact production website origin, e.g. `https://<unique-web-app-name>.azurewebsites.net` (comma-separated if using multiple origins) |
| `LIVE_MAX_CONNECTIONS` | `500` |
| `LIVE_MAX_FIXTURES_PER_CONNECTION` | `10` |
| `LIVE_MAX_MESSAGE_BYTES` | `8192` |
| `X_APISPORTS_KEY` | Reference the Container Apps secret `apisports-key` |

After creation, get the public Container App domain:

```powershell
az containerapp show --name '<live-container-app>' --resource-group '<resource-group>' --query properties.configuration.ingress.fqdn --output tsv
```

Set App Service's `NEXT_PUBLIC_LIVE_WS_URL` to `wss://<that-fqdn>`, save the setting, and redeploy/rebuild Next.js so the browser bundle contains the production WebSocket URL. The Container App's `/health` endpoint should return service status over HTTPS.

### 5. Verify and troubleshoot

- Open a match page and check that the browser connects to `wss://<container-app-fqdn>`.
- If the live service rejects the browser, check that `LIVE_ALLOWED_ORIGINS` exactly matches the website origin, including `https://` and any custom domain.
- Inspect Container Apps logs for startup errors, origin rejection, upstream API errors, and budget status.
- Inspect App Service logs for Next.js startup, server rendering, and API-Football errors.
- If the budget reports `stoppedForBudget`, the live process has paused upstream polling until its UTC-day reset. Revisit the budget only after checking actual plan quota and total API usage.
- A missing live connection should not prevent the match page from rendering its regular fixture data.

The App Service and live service consume the same API-Football account quota, while the live budget is process-local. The initial one-replica setup is deliberate; scaling the WebSocket service horizontally requires shared connection/subscription coordination.

## References

- [Next.js environment variables](https://nextjs.org/docs/app/guides/environment-variables)
- [Configure Node.js in Azure App Service](https://learn.microsoft.com/en-us/azure/app-service/configure-language-nodejs)
- [App Service app settings](https://learn.microsoft.com/en-us/azure/app-service/configure-common?view=migrate)
- [Azure App Service Node.js quickstart and ZIP deployment](https://learn.microsoft.com/en-us/azure/app-service/quickstart-nodejs)
- [Azure Container Apps ingress overview](https://learn.microsoft.com/en-us/azure/container-apps/ingress-overview)
- [Azure Container Apps ingress configuration](https://learn.microsoft.com/en-us/azure/container-apps/ingress-how-to)
- [Container Apps environment variables](https://learn.microsoft.com/en-us/azure/container-apps/environment-variables)
- [Container Apps secrets](https://learn.microsoft.com/en-us/azure/container-apps/manage-secrets)
