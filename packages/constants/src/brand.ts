/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

/**
 * Who runs this instance, and where people go for help.
 *
 * This fork is run by webhead (https://webhead.at/), so its name, its legal pages and its support
 * address replace the ones the upstream project points at. They live in one place on purpose: the
 * upstream sync can then change the screens around them without bringing the old addresses back.
 *
 * The software underneath is Plane, licensed under the GNU AGPL v3. A modified version that people use over
 * a network has to offer them its source (section 13), and the copyright notices have to stay, so both the
 * source and the project it is built on are linked from the app (see `SOURCE_CODE_URL`).
 */
export const BRAND_NAME = "webhead";
export const BRAND_WEBSITE_URL = "https://webhead.at/";
export const BRAND_SUPPORT_EMAIL = "hello@webhead.at";
export const BRAND_PRIVACY_URL = "https://webhead.at/datenschutz/";
export const BRAND_IMPRINT_URL = "https://webhead.at/impressum/";
export const BRAND_TERMS_URL = "https://webhead.at/agb.pdf";

/** The modified source this instance runs, offered to its users as the AGPL asks. */
export const SOURCE_CODE_URL = "https://github.com/webhead-GmbH/plane";
/** The project this is built on. */
export const UPSTREAM_PROJECT_URL = "https://github.com/makeplane/plane";
export const UPSTREAM_DOCS_URL = "https://docs.plane.so/";
