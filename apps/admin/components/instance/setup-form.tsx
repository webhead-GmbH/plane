/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
// icons
import { HideOutline, ShowOutline } from "@makeplane/propel/icons";
// plane internal packages
import { API_BASE_URL, BRAND_NAME, E_PASSWORD_STRENGTH } from "@plane/constants";
import { Button } from "@makeplane/propel/components/button";
import { Checkbox } from "@makeplane/propel/components/checkbox";
import { InputField } from "@makeplane/propel/components/input-field";
import { Icon } from "@makeplane/propel/components/icon";
import { IconButton } from "@makeplane/propel/components/icon-button";
import { PasswordStrengthIndicator } from "@plane/blocks/auth";
import { getPasswordStrength, validatePersonName, validateCompanyName } from "@plane/utils";
// components
import { AuthHeader } from "@/app/(all)/(home)/auth-header";
import { FormHeader } from "./form-header";
// hooks
import { useCsrfToken } from "@/hooks/use-csrf-token";

// form data
type TFormData = {
  first_name: string;
  last_name: string;
  email: string;
  company_name: string;
  password: string;
  confirm_password?: string;
  is_telemetry_enabled: boolean;
};

const defaultFromData: TFormData = {
  first_name: "",
  last_name: "",
  email: "",
  company_name: "",
  password: "",
  is_telemetry_enabled: true,
};

function useInstanceSetupSearchParams() {
  const searchParams = useSearchParams();
  // only set when the API redirects back after a failed setup; otherwise the default (enabled) applies
  const telemetryParam = searchParams?.get("is_telemetry_enabled");

  return {
    firstNameParam: searchParams?.get("first_name") || undefined,
    lastNameParam: searchParams?.get("last_name") || undefined,
    companyParam: searchParams?.get("company") || undefined,
    emailParam: searchParams?.get("email") || undefined,
    isTelemetryEnabledParam: telemetryParam ? telemetryParam === "True" : undefined,
  };
}

type TPasswordFieldProps = {
  value: string;
  onChange: (value: string) => void;
};

function InstanceSetupPasswordField(props: TPasswordFieldProps) {
  const { value, onChange } = props;
  // states
  const [showPassword, setShowPassword] = useState(false);
  const [isPasswordInputFocused, setIsPasswordInputFocused] = useState(false);

  return (
    <div className="w-full space-y-1">
      <InputField
        size="xl"
        id="password"
        name="password"
        type={showPassword ? "text" : "password"}
        placeholder="New password"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setIsPasswordInputFocused(true)}
        onBlur={() => setIsPasswordInputFocused(false)}
        autoComplete="new-password"
        orientation="vertical"
        label="Set a password"
        required
        endIcon={
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            icon={<Icon icon={showPassword ? HideOutline : ShowOutline} />}
            onClick={() => setShowPassword((prev) => !prev)}
          />
        }
      />
      <PasswordStrengthIndicator password={value} isFocused={isPasswordInputFocused} />
    </div>
  );
}

type TConfirmPasswordFieldProps = {
  password: string;
  value: string | undefined;
  onChange: (value: string) => void;
};

function InstanceSetupConfirmPasswordField(props: TConfirmPasswordFieldProps) {
  const { password, value, onChange } = props;
  // states
  const [showPassword, setShowPassword] = useState(false);
  const [isRetryPasswordInputFocused, setIsRetryPasswordInputFocused] = useState(false);
  // derived values
  const confirmPassword = value ?? "";
  const renderPasswordMatchError = !isRetryPasswordInputFocused || confirmPassword.length >= password.length;

  return (
    <div className="w-full space-y-1">
      <InputField
        size="xl"
        type={showPassword ? "text" : "password"}
        id="confirm_password"
        name="confirm_password"
        value={confirmPassword}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Confirm password"
        onFocus={() => setIsRetryPasswordInputFocused(true)}
        onBlur={() => setIsRetryPasswordInputFocused(false)}
        autoComplete="new-password"
        orientation="vertical"
        label="Confirm password"
        required
        endIcon={
          <IconButton
            type="button"
            variant="ghost"
            size="sm"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            icon={<Icon icon={showPassword ? HideOutline : ShowOutline} />}
            onClick={() => setShowPassword((prev) => !prev)}
          />
        }
      />
      {!!value && password !== value && renderPasswordMatchError && (
        <span className="text-body-xs-regular text-danger-primary">Passwords don{"'"}t match</span>
      )}
    </div>
  );
}

export function InstanceSetupForm() {
  // search params
  const { firstNameParam, lastNameParam, companyParam, emailParam, isTelemetryEnabledParam } =
    useInstanceSetupSearchParams();
  // state
  const csrfToken = useCsrfToken();
  const [formData, setFormData] = useState<TFormData>(defaultFromData);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleFormChange = (key: keyof TFormData, value: string | boolean) =>
    setFormData((prev) => ({ ...prev, [key]: value }));

  useEffect(() => {
    if (firstNameParam) setFormData((prev) => ({ ...prev, first_name: firstNameParam }));
    if (lastNameParam) setFormData((prev) => ({ ...prev, last_name: lastNameParam }));
    if (companyParam) setFormData((prev) => ({ ...prev, company_name: companyParam }));
    if (emailParam) setFormData((prev) => ({ ...prev, email: emailParam }));
    if (isTelemetryEnabledParam !== undefined)
      setFormData((prev) => ({ ...prev, is_telemetry_enabled: isTelemetryEnabledParam }));
  }, [firstNameParam, lastNameParam, companyParam, emailParam, isTelemetryEnabledParam]);

  const isButtonDisabled = useMemo(
    () =>
      isSubmitting ||
      !csrfToken ||
      !formData.first_name ||
      !formData.email ||
      !formData.password ||
      getPasswordStrength(formData.password) !== E_PASSWORD_STRENGTH.STRENGTH_VALID ||
      formData.password !== formData.confirm_password,
    [csrfToken, formData.confirm_password, formData.email, formData.first_name, formData.password, isSubmitting]
  );

  return (
    <>
      <AuthHeader />
      <div className="mt-10 flex w-full flex-grow flex-col items-center justify-center py-6">
        <div className="relative flex w-full max-w-[22.5rem] flex-col gap-6">
          <FormHeader
            heading={`Setup your ${BRAND_NAME} instance`}
            subHeading={`Post setup you will be able to manage this ${BRAND_NAME} instance.`}
          />
          <form
            className="space-y-4"
            method="POST"
            action={`${API_BASE_URL}/api/instances/admins/sign-up/`}
            onSubmit={() => setIsSubmitting(true)}
            onError={() => setIsSubmitting(false)}
          >
            <input type="hidden" name="csrfmiddlewaretoken" value={csrfToken} />
            <input type="hidden" name="is_telemetry_enabled" value={formData.is_telemetry_enabled ? "True" : "False"} />

            <div className="flex flex-col items-center gap-4 sm:flex-row">
              <div className="w-full">
                <InputField
                  size="xl"
                  id="first_name"
                  name="first_name"
                  type="text"
                  placeholder="Wilber"
                  value={formData.first_name}
                  onChange={(e) => {
                    const validation = validatePersonName(e.target.value);
                    if (validation === true || e.target.value === "") {
                      handleFormChange("first_name", e.target.value);
                    }
                  }}
                  autoComplete="off"
                  // oxlint-disable-next-line jsx-a11y/no-autofocus -- first field of the one-time instance setup page
                  autoFocus
                  maxLength={50}
                  orientation="vertical"
                  label="First name"
                  required
                />
              </div>
              <div className="w-full">
                <InputField
                  size="xl"
                  id="last_name"
                  name="last_name"
                  type="text"
                  placeholder="Wright"
                  value={formData.last_name}
                  onChange={(e) => {
                    const validation = validatePersonName(e.target.value);
                    if (validation === true || e.target.value === "") {
                      handleFormChange("last_name", e.target.value);
                    }
                  }}
                  autoComplete="off"
                  maxLength={50}
                  orientation="vertical"
                  label="Last name"
                  required
                />
              </div>
            </div>

            <InputField
              size="xl"
              id="email"
              name="email"
              type="email"
              placeholder="name@company.com"
              value={formData.email}
              onChange={(e) => handleFormChange("email", e.target.value)}
              autoComplete="off"
              orientation="vertical"
              label="Email"
              required
            />

            <InputField
              size="xl"
              id="company_name"
              name="company_name"
              type="text"
              placeholder="Company name"
              value={formData.company_name}
              onChange={(e) => {
                const validation = validateCompanyName(e.target.value, false);
                if (validation === true || e.target.value === "") {
                  handleFormChange("company_name", e.target.value);
                }
              }}
              maxLength={80}
              orientation="vertical"
              label="Company name"
              required
            />

            <InstanceSetupPasswordField
              value={formData.password}
              onChange={(value) => handleFormChange("password", value)}
            />

            <InstanceSetupConfirmPasswordField
              password={formData.password}
              value={formData.confirm_password}
              onChange={(value) => handleFormChange("confirm_password", value)}
            />

            <div className="relative flex gap-2">
              <div>
                <Checkbox
                  id="is_telemetry_enabled"
                  aria-label="Allow Plane to anonymously collect usage events"
                  onCheckedChange={(checked) => handleFormChange("is_telemetry_enabled", checked)}
                  checked={formData.is_telemetry_enabled}
                />
              </div>
              <label className="cursor-pointer text-body-xs-medium text-tertiary" htmlFor="is_telemetry_enabled">
                Allow Plane to anonymously collect usage events.{" "}
                <a
                  href="https://developers.plane.so/self-hosting/telemetry"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="shrink-0 text-body-xs-medium text-accent-primary hover:underline"
                >
                  See More
                </a>
              </label>
            </div>

            <div className="py-2">
              <Button
                type="submit"
                variant="primary"
                size="lg"
                stretch="full"
                disabled={isButtonDisabled}
                loading={isSubmitting}
                label="Continue"
              />
            </div>
          </form>
        </div>
      </div>
    </>
  );
}
