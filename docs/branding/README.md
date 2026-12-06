# webhead branding

This instance is run by webhead (<https://webhead.at/>) and carries its identity instead of the upstream project's. This page says what that identity is, where each part lives, and what to look at when the upstream project is merged in again.

## The identity

| What               | Value                                                                                                                                                                                                                                                                                   |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name               | webhead (lower case)                                                                                                                                                                                                                                                                    |
| Mark               | Webbie, the robot: light grey body, black visor, green eyes (artwork from webhead.at), drawn on a `#101010` tile                                                                                                                                                                        |
| Favicon, app icons | Webbie as a stopwatch, drawn like the team avatars on webhead.at: the antenna is the crown, a green ring is a running timer. No background in a browser tab, `#101010` behind it on a home screen. webhead.at's own tab shows Webbie on a black disc, so the two need to look different |
| Wordmark           | "webhead" (the logo from webhead.at)                                                                                                                                                                                                                                                    |
| Green              | `#319B80`, from Webbie's eyes and webhead.at's buttons                                                                                                                                                                                                                                  |
| Dark               | `#101010`, webhead.at's background and theme colour                                                                                                                                                                                                                                     |
| Font               | Not used here. webhead.at sets "Just Sans" from a font file bought for that site; its licence does not cover shipping it in an open repository, so the app keeps Inter                                                                                                                  |
| Operator, contact  | webhead GmbH, Kärntner Ring 10/13, 1010 Wien, hello@webhead.at                                                                                                                                                                                                                          |

## Where it lives

| What                                      | Where                                                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Name, contact, legal and source addresses | `packages/constants/src/brand.ts` (and `metadata.ts`, which builds the page titles from it)                                                   |
| Mark, lockup and the loading indicator    | `packages/blocks/src/icons/brand/webhead-logo.tsx` (`WebheadLogo`, `WebheadLockup`, `WebheadSpinner`)                                         |
| Accent colour                             | `packages/tailwind-config/index.css`: the `--brand-*` scale, light and dark                                                                   |
| Favicons, app icons, link preview         | `apps/*/app/assets/favicon`, `apps/*/public/favicon`, `apps/web/public/icons`, `apps/web/app/assets/og-image.png`, the manifests next to them |
| Email logos, name, colour and sender line | `apps/web/public/brand/` (the logos), `apps/api/templates/emails/`, `apps/api/plane/utils/brand_tags.py`                                      |
| Help links, legal links, sign-in footer   | the help menus, `components/account/terms-and-conditions.tsx` (web and space), `components/auth-screens/footer.tsx`                           |

The icons and logos are generated: `make-assets.mjs` in this folder draws every one of them from the artwork, so a change to the mark is one edit and one run.

## What stays Plane's, on purpose

- **The licence and the copyright headers.** The software is Plane, licensed under the GNU AGPL v3 (`LICENSE.txt`). The notices in the files stay as they are.
- **The source offer.** A modified version that people use over a network has to offer them its source (AGPL section 13), so the help menu of the signed-in app and the admin help menu link to this repository (`SOURCE_CODE_URL`) and say what it is built on. Pages that need no sign-in (the sign-in page, the published boards, the setup page) show no Plane name or logo and link no GitHub repository.
- **Documentation links** go to the upstream documentation: it documents the software.
- **Names of the upstream's own features** in the interface text (Plane AI, Plane Pro, Pages and so on) are left as the upstream writes them. That text is about 125 strings in 22 languages and the upstream edits those files constantly, so renaming it would turn every sync into a hand merge. Where the sentence names the product itself, in places the instance's own operator is speaking (page titles, sign-in, emails, errors, the activity feed's automatic actor), it says webhead.

## After merging the upstream again

Expect conflicts, or silent regressions, in:

- the `PlaneLogo` and `PlaneLockup` call sites (headers of the sign-in, onboarding, not-ready, published-board and admin pages, `workspace-wrapper`, `create-workspace`, `invitations`, the agent consent page): they use `WebheadLogo` and `WebheadLockup`;
- `apps/*/app/root.tsx` (titles, descriptions, link preview tags), `components/common/logo-spinner.tsx` in each app, the manifests and the favicon files;
- `packages/constants/src/metadata.ts`;
- the email templates (a new upstream template brings its own logo and footer: use `{% brand_logo 'on_dark' %}` or `'on_light'`, and `{% brand_legal_line %}`);
- the help menus and the product-updates footer.

`grep -rn "plane\.so\|planepowers\|makeplane" apps packages --include=*.ts --include=*.tsx --include=*.html` lists what points at the upstream's services. The links to its documentation and changelog are expected; anything else is worth a look.
