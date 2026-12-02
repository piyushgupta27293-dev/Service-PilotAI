# ServicePilot AI

A responsive home-service website with a Java Spring Boot backend and a shared database. It uses a local H2 database by default and can use PostgreSQL for a hosted deployment.

## Run frontend

Open `index.html` with Live Server (for example VS Code port `5500`) or run:

```powershell
python -m http.server 5500
```

Then open `http://localhost:5500`. The frontend calls the API on the same host at port `8080`. To use a separately hosted API, define `window.SERVICEPILOT_API_URL` before loading `app.js`, including `/api` in the URL.

## Run backend

On Windows, double-click `start-servicepilot.bat` and keep its window open while using the website. User signup and booking APIs work without admin credentials; admin sign-in stays disabled until configured. Admin access is not created with a public default password. Set both variables before starting the backend to enable the admin:

```powershell
$env:SERVICEPILOT_ADMIN_EMAIL = "admin@servicepilot.com"
$securePassword = Read-Host "Enter the admin password (12+ characters)" -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $env:SERVICEPILOT_ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
    .\start-servicepilot.bat
}
finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
    Remove-Item Env:SERVICEPILOT_ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
```

The configured admin account is created or its password is synchronized at startup. Keep both variables set every time the backend starts—admin sign-in is disabled when the configured email is missing or does not match. Keep these values in a secret manager in production; do not put real passwords in source files or commit them.

From PowerShell, use `.\start-servicepilot.bat` or `java -jar .\target\servicepilot-1.0.0.jar`. Do not prefix the Java command with `debugjava`; that is a PowerShell script from the debugger extension and may be blocked by execution policy.

To run from source instead:

```powershell
mvn spring-boot:run
```

The API runs at `http://localhost:8080/api`. H2 database files are stored in `data/servicepilot`; the H2 console is disabled by default.

### Use from other devices

Run the frontend and backend on a machine reachable by the other devices, and bind the frontend server to all network interfaces:

```powershell
python -m http.server 5500 --bind 0.0.0.0
```

Set `SERVICEPILOT_CORS_ALLOWED_ORIGINS` on the backend to the exact frontend origin, such as `http://192.168.1.20:5500`, then open that URL on client devices. The app stores bookings in the backend database and refreshes the open dashboard every 5 seconds, so admin and customer views converge across devices. Allow ports 5500 and 8080 through the host firewall only on the trusted network.

For PostgreSQL, set `DATABASE_URL` to a JDBC URL (for example `jdbc:postgresql://db-host:5432/servicepilot`) and set `DATABASE_USERNAME` and `DATABASE_PASSWORD`. For a public HTTPS deployment, set `SESSION_COOKIE_SECURE=true`; if the frontend and API are on different sites, use HTTPS and `SESSION_COOKIE_SAME_SITE=None`. Configure the exact frontend origin in `SERVICEPILOT_CORS_ALLOWED_ORIGINS`.

## Booking edits and location sharing

- Customers can update their contact number, service, date/time, address, problem details and map pin while a booking is **Pending**.
- Admins can correct booking details and manage booking status from the Admin panel.
- Admins can start a pending booking. The customer can mark an in-progress service complete; this creates a completion request visible to the admin, who confirms it to close the booking. Open dashboards refresh every five seconds.
- Admins can explicitly start GPS sharing for an active booking. The browser asks for location permission and must remain open to keep sending updates. Customers can see the professional's last shared location and open a route to their saved service address.
- Use **Stop location sharing** to clear the shared coordinates. Sharing also stops when a booking is completed or cancelled. GPS requires localhost or HTTPS.
- Login sessions protect customer-owned bookings and admin-only management/location controls.

Use the dashboard's Admin panel to edit bookings, start service, confirm customer completion, change permitted statuses, and start or stop location sharing.
