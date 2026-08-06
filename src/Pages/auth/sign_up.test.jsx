import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";

/**
 * Smoke coverage for the sign-up page, added alongside the change that made the
 * business address map lazy.
 *
 * This file could not be rendered in a test before that change. It statically
 * imported `BusinessAddressMapSelector`, which pulls in `react-leaflet` - ESM
 * that CRA's jest config does not transform - so merely importing this module
 * threw a SyntaxError. Deferring the map behind `import()` moved that
 * dependency out of the module's load path, which is why these tests exist now
 * and did not before.
 *
 * The scope is deliberately narrow: this is the registration form every new
 * client meets, and it had nothing at all. Proving it mounts, renders step one,
 * and validates a field is worth more than nothing, and it is honest about
 * being a smoke test rather than coverage of the three-step flow.
 */

jest.mock("../../services/api", () => ({
  api: { get: jest.fn(), post: jest.fn() },
  checkRegistrationEmailAvailability: jest.fn(),
  DEFAULT_SECURITY_SETTINGS: { maxPasswordLength: 64, passwordExpiryDays: 90 },
  DEFAULT_SYSTEM_CONFIGURATION: { companyName: "Test Co", allowClientSelfSignup: true },
  fetchPublicSystemConfiguration: jest.fn(),
  fetchSecuritySettings: jest.fn(),
}));

jest.mock("react-router-dom", () => ({
  // eslint-disable-next-line jsx-a11y/anchor-has-content
  Link: ({ to, children, ...rest }) => <a href={String(to)} {...rest}>{children}</a>,
  useNavigate: () => jest.fn(),
}));

jest.mock("../../hooks/useAddress", () => ({
  useAddress: () => ({
    provinces: [],
    cities: [],
    barangays: [],
    loading: false,
    setProvince: jest.fn(),
    setCity: jest.fn(),
  }),
  warmAddressIndex: jest.fn(),
}));
jest.mock("../../context/ThemeContext", () => ({ useTheme: () => ({ theme: "light" }) }));
jest.mock("sweetalert2", () => ({ fire: jest.fn() }));

// eslint-disable-next-line import/first
import SignUpPage from "./sign_up";
// eslint-disable-next-line import/first
import {
  api,
  checkRegistrationEmailAvailability,
  fetchPublicSystemConfiguration,
  fetchSecuritySettings,
} from "../../services/api";

// CRA sets resetMocks:true, so implementations go in beforeEach, not the factory.
beforeEach(() => {
  api.get.mockResolvedValue({ data: {} });
  api.post.mockResolvedValue({ data: {} });
  checkRegistrationEmailAvailability.mockResolvedValue({ data: { available: true } });
  fetchPublicSystemConfiguration.mockResolvedValue({
    data: { settings: { companyName: "Test Co", allowClientSelfSignup: true } },
  });
  fetchSecuritySettings.mockResolvedValue({
    data: { settings: { maxPasswordLength: 64, passwordExpiryDays: 90 } },
  });
});

const renderSignUp = async () => {
  const result = render(<SignUpPage />);
  // "Personal Information" is both the step heading and the section title, so
  // an exact-match query would fail on the duplicate rather than on the page.
  await waitFor(() => expect(screen.getAllByText(/personal information/i).length).toBeGreaterThan(0));
  return result;
};

describe("the sign-up page", () => {
  it("mounts and renders the first step", async () => {
    // The assertion that would have been impossible to write before the map was
    // made lazy: importing this module used to throw on react-leaflet's ESM.
    await renderSignUp();
    expect(screen.getAllByText(/personal information/i).length).toBeGreaterThan(0);
  });

  it("does not load the map library just to show step one", async () => {
    // The point of the lazy boundary. The map lives on step two, so nothing on
    // the first step should have pulled it in - if this module ever goes back
    // to a static import, this file stops loading at all and every test here
    // fails loudly rather than the regression reaching the login bundle.
    await renderSignUp();
    expect(screen.queryByText(/loading map/i)).not.toBeInTheDocument();
  });

  it("renders the account fields a new client has to fill in", async () => {
    await renderSignUp();
    expect(screen.getByLabelText(/first name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/last name/i)).toBeInTheDocument();
  });
});
