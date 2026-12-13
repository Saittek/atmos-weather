# iOS signing for Codemagic

Solara signs with Codemagic's stored signing files (`ios_signing` in `codemagic.yaml`):

- **Certificate:** one Apple Distribution certificate kept in Codemagic with its private key
  (Team settings → codemagic.yaml settings → Code signing identities → iOS certificates).
  It is shared with the other apps on this Apple account (Grader Ledger). A Distribution
  certificate isn't tied to one app.
- **Profiles:** App Store profiles for `com.solara.weather` and `com.solara.weather.widget`,
  made on developer.apple.com with that certificate, then added in Codemagic
  (iOS provisioning profiles → Fetch profiles).

Builds never create or delete certificates. The old signing script made a new key every build
and, once Apple's certificate limit was reached, deleted every Apple Distribution certificate on
the account. That revoked the certificate Grader Ledger signs with and broke its builds.

## Renewing (once a year, or if a certificate is revoked)

1. Codemagic → Code signing identities → iOS certificates → **Generate certificate**
   (Apple Distribution, using an App Store Connect API key). Delete the dead one.
2. developer.apple.com → Profiles: edit each App Store profile (Solara, Solara widget,
   Grader Ledger) → choose the new certificate → Save.
3. Codemagic → iOS provisioning profiles → **Fetch profiles** → add the updated ones and
   delete the old ones for the same bundle IDs.
