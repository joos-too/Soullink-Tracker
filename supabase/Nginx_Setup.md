# Nginx for self-hosted Supabase and staging Mailpit

## Frontend and Supabase API

Use this section for either environment. The examples assume host Nginx on Debian or Ubuntu with `sites-available` and `sites-enabled`. Confirm DNS, certificate paths and loopback upstream ports from the target environment. Replace every angle-bracket placeholder before enabling a site. If both environments share Nginx, use separate site files and upstreams for each.

Create an environment-specific site file (for example, `/etc/nginx/sites-available/supabase-staging`). Use the frontend's published `APP_PORT` and Kong's host HTTP port. Keep the public Auth and REST paths intact when forwarding to Kong. Realtime also requires the WebSocket upgrade headers.

Set `<maintenance-dir>` to the absolute host path mounted at `/maintenance` by the [frontend Compose file](../docker-compose.yml). It defaults to `./maintenance` relative to the Compose file, and `MAINTENANCE_DIR` can override it. The frontend container copies the maintenance page and its fonts there at startup. The host Nginx worker needs read access to those files.

```nginx
server {
    listen 443 ssl;
    server_name <frontend-host>;

    ssl_certificate /<path-to-frontend-fullchain>;
    ssl_certificate_key /<path-to-frontend-private-key>;

    error_page 502 503 504 /maintenance.html;

    location = /maintenance.html {
        root <maintenance-dir>;
        internal;
    }

    location /fonts/ {
        proxy_pass http://127.0.0.1:<app-port>;
        proxy_intercept_errors on;
        error_page 502 503 504 = @maintenance_fonts;
    }

    location @maintenance_fonts {
        root <maintenance-dir>;
        try_files $uri =404;
    }

    location / {
        proxy_pass http://127.0.0.1:<app-port>;
        proxy_intercept_errors on;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

server {
    listen 443 ssl;
    server_name <api-host>;

    ssl_certificate /<path-to-api-fullchain>;
    ssl_certificate_key /<path-to-api-private-key>;
    add_header X-Best-Coder Phillip always;

    location /realtime/v1/ {
        proxy_pass http://127.0.0.1:<kong-http-port>;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # WebSocket specific headers
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    # Studio, Auth, REST, Storage, Functions, GraphQL, and other API routes.
    location / {
        proxy_pass http://127.0.0.1:<kong-http-port>;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}

server {
    listen 80;
    server_name <frontend-host> <api-host>;
    return 301 https://$host$request_uri;
}
```

Enable the site once, using its actual filename. Reload only after validation succeeds.

```bash
site='supabase-staging' # Use the matching production filename for production.
sudo ln -s "/etc/nginx/sites-available/$site" "/etc/nginx/sites-enabled/$site"
sudo nginx -t && sudo systemctl reload nginx
```

After deployment, open the frontend over HTTPS and verify Studio access at the API hostname with the stack's dashboard credentials. Check the font and API routes through the proxy.

```bash
curl -I 'https://<frontend-host>/fonts/Roboto-VariableFont.woff2'
curl -I 'https://<api-host>/auth/v1/'
```

Expect HTTP 200 with `Content-Type: font/woff2` for the font and HTTP 401 from the unauthenticated gateway request. Verify authenticated requests and Realtime with the final checks in the [staging](Supabase_Staging.md) or [production](Supabase_Production.md) runbook.

## Staging Mailpit inbox

For shared operator access, use a dedicated staging DNS name and matching certificate. The [Mailpit override](docker-compose.mailpit.yml) binds the UI to loopback (default port 8025) and keeps SMTP port 1025 internal. Proxy only the UI. A tunnel to the loopback UI is sufficient when a shared inbox hostname is unnecessary.

Install the password utility and create a strong, unique credential for an authorized operator. Use `-c` only when creating a new password file. For an existing file, omit it to preserve other accounts. Adjust the group to your Nginx worker group.

```bash
sudo apt install apache2-utils
sudo htpasswd -c /etc/nginx/.htpasswd-mailpit '<operator-name>'
sudo chown root:www-data /etc/nginx/.htpasswd-mailpit
sudo chmod 640 /etc/nginx/.htpasswd-mailpit
```

Create `/etc/nginx/sites-available/staging-mailpit`. Basic Auth belongs at server scope because the UI, API and live updates can expose working recovery links.

```nginx
server {
    listen 80;
    server_name <staging-mail-host>;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name <staging-mail-host>;

    ssl_certificate /<path-to-mail-fullchain>;
    ssl_certificate_key /<path-to-mail-private-key>;

    # Apply authentication at server scope so it also covers the API and
    # WebSocket endpoint, not only the inbox page.
    auth_basic "Soullink staging mail";
    auth_basic_user_file /etc/nginx/.htpasswd-mailpit;

    add_header X-Robots-Tag "noindex, nofollow, noarchive" always;
    add_header X-Best-Coder Phillip always;

    location / {
        proxy_pass http://127.0.0.1:<mailpit-ui-port>;
        proxy_http_version 1.1;
        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade           $http_upgrade;
        proxy_set_header Connection        "upgrade";
        proxy_read_timeout 3600s;
    }
}
```

Enable the site once and validate it before reloading:

```bash
sudo ln -s /etc/nginx/sites-available/staging-mailpit /etc/nginx/sites-enabled/staging-mailpit
sudo nginx -t && sudo systemctl reload nginx
```

From the staging Supabase Compose directory, check `docker compose ps mailpit` and `ss -ltn`. The published UI port should listen only on `127.0.0.1`; SMTP should have no host mapping. Check access without credentials:

```bash
curl -I 'https://<staging-mail-host>/'
curl -I 'https://<staging-mail-host>/api/v1/messages'
```

Both requests should return HTTP 401 with a Basic authentication challenge. Sign in over HTTPS and complete the recovery-email check in the [staging runbook](Supabase_Staging.md). Production uses its configured SMTP relay.
