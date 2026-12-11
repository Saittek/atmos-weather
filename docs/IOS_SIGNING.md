# iOS signing for Codemagic

Codemagic signs with one Apple Distribution certificate that is made once and reused.

1. Make a private key and a certificate request (CSR):
   `openssl genrsa -out key.pem 2048`
   `openssl req -new -key key.pem -out request.certSigningRequest -subj "/CN=Solara Distribution/C=CA"`
2. developer.apple.com → Certificates → + → **Apple Distribution** → upload the CSR → download (no need to install).
3. Codemagic → this app → Environment variables: add `CERTIFICATE_PRIVATE_KEY`, paste the whole contents of
   `key.pem` (including the BEGIN/END lines), mark it **Secret**, and add it to the workflow's group
   (or the app's variables).
4. Start a build. The signing step finds the certificate that matches the key and makes the
   App Store profiles for `com.solara.weather` and `com.solara.weather.widget`.

With `CERTIFICATE_PRIVATE_KEY` set, builds never revoke or create certificates.
